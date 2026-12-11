package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"github.com/NICOLASDRAWN/vindor-rescue/agent-go/internal/cleanup"
	"github.com/NICOLASDRAWN/vindor-rescue/agent-go/internal/triage"
	"github.com/NICOLASDRAWN/vindor-rescue/agent-go/internal/tunnel"
)

func main() {
	caseID := flag.String("case", "VR-2026-LOCAL", "Código del caso Vindor Rescue (ej. VR-2026-2574)")
	authKey := flag.String("authkey", os.Getenv("VINDOR_TS_AUTHKEY"), "Tailscale authkey efímero de un solo uso")
	pubKey := flag.String("pubkey", os.Getenv("VINDOR_OPERATOR_PUBKEY"), "Llave pública SSH Ed25519 del operador autorizado")
	portalURL := flag.String("portal", os.Getenv("VINDOR_PORTAL_URL"), "URL opcional del portal Vindor Rescue (ej. http://100.x.y.z:3010) para subir triaje automáticamente")
	triageOnly := flag.Bool("triage-only", false, "Ejecuta únicamente el triaje paralelo solo-lectura sin abrir túnel remoto")
	ttlMin := flag.Int("ttl", 60, "Duración máxima de la sesión en minutos antes del auto-cierre Cero Huella")
	flag.Parse()

	logger := log.New(os.Stdout, "", log.Ltime)
	reader := bufio.NewReader(os.Stdin)

	// Si el usuario dio doble clic directo al .exe sin argumentos, pedir código de caso interactivamente
	launchedInteractive := len(os.Args) == 1
	if launchedInteractive {
		fmt.Print("Ingresa tu código de caso Vindor Rescue (Enter para VR-2026-LOCAL): ")
		if inCase, _ := reader.ReadString('\n'); strings.TrimSpace(inCase) != "" {
			*caseID = strings.TrimSpace(strings.ToUpper(inCase))
		}
		if strings.TrimSpace(*portalURL) == "" {
			*portalURL = "http://localhost:3010"
		}
	}

	printConsentBanner(*caseID, *triageOnly || (strings.TrimSpace(*authKey) == ""), *ttlMin)

	// Mandatory explicit owner consent before executing diagnostics or opening any tunnel
	fmt.Print("\nPara confirmar que eres propietario/autorizado de este equipo, escribe AUTORIZO y presiona Enter: ")
	line, _ := reader.ReadString('\n')
	if strings.TrimSpace(strings.ToUpper(line)) != "AUTORIZO" {
		fmt.Println("\n[CANCELADO] No se ejecutó ninguna acción ni se abrió conexión.")
		if launchedInteractive {
			fmt.Print("\nPresiona Enter para cerrar...")
			_, _ = reader.ReadString('\n')
		}
		os.Exit(0)
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	// Create ephemeral working directory (removed completely on exit)
	sessionDir, err := os.MkdirTemp("", fmt.Sprintf("vindor-rescue-%s-", sanitize(*caseID)))
	if err != nil {
		log.Fatalf("Error creando carpeta efímera: %v", err)
	}

	// Step 1: Run parallel read-only defensive triage immediately
	logger.Println("[FASE 1] Ejecutando triaje defensivo paralelo solo-lectura (Defender, VSS, Tareas, TCP, Disk Guard)...")
	report := triage.RunParallel(ctx, *caseID)
	plainReport := report.FormatPlainText()

	desktopPath := filepath.Join(userHome(), "Desktop", fmt.Sprintf("VINDOR_TRIAJE_%s.txt", sanitize(*caseID)))
	if err := os.WriteFile(desktopPath, []byte(plainReport), 0o600); err == nil {
		logger.Printf("[OK] Triaje completado en %d ms — guardado en: %s", report.DurationMs, desktopPath)
	}

	if strings.TrimSpace(*portalURL) != "" {
		if err := uploadTriageToPortal(*portalURL, *caseID, plainReport); err != nil {
			logger.Printf("[AVISO] No se pudo enviar el triaje al portal (%v). Puedes cargarlo manualmente desde el Escritorio.", err)
		} else {
			logger.Printf("[OK] Triaje sincronizado en vivo con el portal del caso %s.", *caseID)
		}
	}

	// Step 2: Optional ephemeral tsnet + SSH session (only if not triage-only)
	if !*triageOnly {
		if strings.TrimSpace(*authKey) == "" || strings.TrimSpace(*pubKey) == "" {
			logger.Println("\n[INFO] No se pasó --authkey / --pubkey: el modo túnel efímero no se inició.")
			logger.Println("       El reporte de triaje ya está listo en tu Escritorio.")
		} else {
			tsDir := filepath.Join(sessionDir, "tsnet-state")
			logger.Println("[FASE 2] Conectando túnel efímero cifrado (Tailscale tsnet en memoria, sin instalar MSI ni OpenSSH)...")
			sessCtx, cancelTTL := context.WithTimeout(ctx, time.Duration(*ttlMin)*time.Minute)
			defer cancelTTL()

			sess, err := tunnel.Start(sessCtx, tunnel.Config{
				CaseID:            *caseID,
				Hostname:          fmt.Sprintf("vindor-%s", *caseID),
				AuthKey:           *authKey,
				StateDir:          tsDir,
				OperatorPublicKey: *pubKey,
				Logger:            logger,
			})
			if err != nil {
				logger.Printf("[ERROR] No se pudo abrir el túnel efímero: %v", err)
			} else {
				logger.Printf("\n============================================================")
				logger.Printf("  SESIÓN ACTIVA — IP PRIVADA EFÍMERA: %s", sess.TailIP())
				logger.Printf("  Comando operador: ssh rescue@%s", sess.TailIP())
				logger.Printf("  Auto-cierre máximo: %d min | Pulsa Ctrl+C para cortar YA.", *ttlMin)
				logger.Printf("============================================================\n")

				<-sessCtx.Done()
				logger.Println("\n[CIERRE] Cortando túnel efímero en memoria...")
				_ = sess.Close()
			}
		}
	}

	// Step 3: Atomic Zero-Trace Offboarding
	cert, err := cleanup.WipeSessionDir(*caseID, sessionDir)
	if err != nil {
		logger.Printf("[AVISO] Error limpiando temporales: %v", err)
	} else {
		fmt.Println("\n============================================================")
		fmt.Println("  CERTIFICADO DE CIERRE CERO HUELLA — VINDOR RESCUE")
		fmt.Printf("  Caso:                %s\n", cert.CaseID)
		fmt.Printf("  Archivos efímeros:   %d eliminados\n", cert.RemovedFiles)
		fmt.Printf("  Sello SHA-256:       %s\n", cert.ZeroTraceHash)
		fmt.Println("  Servicios instalados: 0 (ni MSI, ni OpenSSH, ni persistencia)")
		fmt.Println("============================================================")
	}
	if launchedInteractive {
		fmt.Print("\nListo. Presiona Enter para cerrar esta ventana...")
		_, _ = reader.ReadString('\n')
	}
}

func printConsentBanner(caseID string, triageOnly bool, ttlMin int) {
	mode := "TRIAJE SOLO-LECTURA + TÚNEL EFÍMERO AUTORIZADO (TSNET)"
	if triageOnly {
		mode = "TRIAJE DEFENSIVO SOLO-LECTURA (SIN CONEXIÓN REMOTA)"
	}
	fmt.Println("╔══════════════════════════════════════════════════════════════╗")
	fmt.Println("║  VINDOR RESCUE // AGENTE TRANSPARENTE DE SOPORTE AUTORIZADO  ║")
	fmt.Println("╚══════════════════════════════════════════════════════════════╝")
	fmt.Printf("  Caso:        %s\n", caseID)
	fmt.Printf("  Modo:        %s\n", mode)
	fmt.Printf("  Duración:    Máximo %d minutos (auto-cierre automático)\n", ttlMin)
	fmt.Println("  Garantía:    NO instala servicios, NO deja acceso al cerrarse.")
	fmt.Println("               Puedes presionar Ctrl+C en cualquier segundo.")
}

func uploadTriageToPortal(baseURL, caseID, triageText string) error {
	endpoint := fmt.Sprintf("%s/api/cases/%s", strings.TrimRight(baseURL, "/"), caseID)
	body, _ := json.Marshal(map[string]string{
		"action":     "import_triage",
		"triageText": triageText,
	})
	req, err := http.NewRequest(http.MethodPatch, endpoint, bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	client := &http.Client{Timeout: 8 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		return fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	return nil
}

func userHome() string {
	h, err := os.UserHomeDir()
	if err != nil {
		return "."
	}
	return h
}

func sanitize(s string) string {
	var b strings.Builder
	for _, r := range s {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '-' || r == '_' {
			b.WriteRune(r)
		}
	}
	if b.Len() == 0 {
		return "LOCAL"
	}
	return b.String()
}
