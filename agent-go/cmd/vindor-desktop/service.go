package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/NICOLASDRAWN/vindor-rescue/agent-go/internal/bridge"
	"github.com/NICOLASDRAWN/vindor-rescue/agent-go/internal/cleanup"
	"github.com/NICOLASDRAWN/vindor-rescue/agent-go/internal/triage"
	"github.com/NICOLASDRAWN/vindor-rescue/agent-go/internal/tunnel"
)

type LogEntry struct {
	Time    string `json:"time"`
	Message string `json:"message"`
	Kind    string `json:"kind"` // "info" | "ok" | "warn"
}

type RescueStatus struct {
	CaseID          string     `json:"caseId"`
	PortalURL       string     `json:"portalUrl"`
	State           string     `json:"state"` // "ready" | "running" | "connected" | "done" | "closed"
	Message         string     `json:"message"`
	Progress        int        `json:"progress"`
	TailIP          string     `json:"tailIp,omitempty"`
	ReportPath      string     `json:"reportPath,omitempty"`
	ZeroHash        string     `json:"zeroHash,omitempty"`
	RemovedFiles    int        `json:"removedFiles"`
	BridgeConnected bool       `json:"bridgeConnected"`
	ScreenEnabled   bool       `json:"screenEnabled"`
	ControlEnabled  bool       `json:"controlEnabled"`
	Logs            []LogEntry `json:"logs"`
}

type RescueService struct {
	mu         sync.Mutex
	status     RescueStatus
	sessionDir string
	cancel     context.CancelFunc
	activeSess *tunnel.Session
	onShutdown func()
}

func NewRescueService(portalURL string, onShutdown func()) *RescueService {
	host, _ := os.Hostname()
	dir, _ := os.MkdirTemp("", "vindor-rescue-desktop-")

	svc := &RescueService{
		sessionDir: dir,
		onShutdown: onShutdown,
		status: RescueStatus{
			CaseID:    generateFallbackCode(),
			PortalURL: strings.TrimRight(portalURL, "/"),
			State:         "ready",
			Message:       "Listo. Pulsa el botón naranja para diagnosticar y abrir el puente con tu especialista.",
			Progress:      10,
			ScreenEnabled:  true,
			ControlEnabled: true,
			Logs: []LogEntry{
				{
					Time:    time.Now().Format("15:04:05"),
					Message: fmt.Sprintf("Aplicación lista en %s (0 servicios instalados).", host),
					Kind:    "info",
				},
			},
		},
	}

	// Auto-register case on portal in background so it appears immediately in /operador
	go svc.bootstrapCase(host)
	return svc
}

func generateFallbackCode() string {
	b := make([]byte, 2)
	_, _ = rand.Read(b)
	return fmt.Sprintf("VR-2026-%s", strings.ToUpper(hex.EncodeToString(b)))
}

func (s *RescueService) addLog(msg, kind string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.status.Logs = append([]LogEntry{{
		Time:    time.Now().Format("15:04:05"),
		Message: msg,
		Kind:    kind,
	}}, s.status.Logs...)
	if len(s.status.Logs) > 30 {
		s.status.Logs = s.status.Logs[:30]
	}
}

func (s *RescueService) bootstrapCase(hostname string) {
	s.mu.Lock()
	portal := s.status.PortalURL
	s.mu.Unlock()
	if portal == "" {
		return
	}

	body, _ := json.Marshal(map[string]string{"hostname": hostname, "os": "windows_11_10"})
	client := &http.Client{Timeout: 5 * time.Second}
	resp, err := client.Post(portal+"/api/sessions/bootstrap", "application/json", bytes.NewReader(body))
	if err != nil {
		s.addLog("Modo local sin portal conectado (puedes subir el .txt luego).", "warn")
		return
	}
	defer resp.Body.Close()

	var parsed struct {
		Ok     bool   `json:"ok"`
		CaseID string `json:"caseId"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&parsed); err == nil && parsed.Ok && parsed.CaseID != "" {
		s.mu.Lock()
		s.status.CaseID = parsed.CaseID
		s.mu.Unlock()
		s.addLog(fmt.Sprintf("Caso %s registrado automáticamente en el portal Vindor Rescue.", parsed.CaseID), "ok")
	}
}

func (s *RescueService) GetStatus() RescueStatus {
	s.mu.Lock()
	defer s.mu.Unlock()
	cp := s.status
	cp.Logs = append([]LogEntry(nil), s.status.Logs...)
	return cp
}

func (s *RescueService) SetScreenEnabled(enabled bool) RescueStatus {
	s.mu.Lock()
	s.status.ScreenEnabled = enabled
	s.mu.Unlock()
	if enabled {
		s.addLog("Vista de pantalla en vivo ACTIVADA (solo lectura).", "ok")
	} else {
		s.addLog("Vista de pantalla en vivo PAUSADA por el usuario.", "warn")
	}
	return s.GetStatus()
}

func (s *RescueService) IsScreenEnabled() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.status.ScreenEnabled
}

func (s *RescueService) SetControlEnabled(enabled bool) RescueStatus {
	s.mu.Lock()
	s.status.ControlEnabled = enabled
	s.mu.Unlock()
	if enabled {
		s.addLog("Control remoto (mouse, teclado y limpieza) ACTIVADO por ti.", "ok")
	} else {
		s.addLog("Control remoto BLOQUEADO por ti (solo lectura).", "warn")
	}
	return s.GetStatus()
}

func (s *RescueService) IsControlEnabled() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.status.ControlEnabled
}

// StartOneClickRescue runs the 4-worker parallel read-only triage and opens the live transparent bridge (screen + safe commands).
func (s *RescueService) StartOneClickRescue(authKey, pubKey, portalOverride string) RescueStatus {
	s.mu.Lock()
	if s.status.State == "running" || s.status.State == "connected" {
		cp := s.status
		s.mu.Unlock()
		return cp
	}
	if strings.TrimSpace(portalOverride) != "" {
		s.status.PortalURL = strings.TrimRight(strings.TrimSpace(portalOverride), "/")
	}
	caseID := s.status.CaseID
	portal := s.status.PortalURL
	ctx, cancel := context.WithCancel(context.Background())
	s.cancel = cancel
	s.status.State = "running"
	s.status.Progress = 25
	s.status.Message = "Ejecutando diagnóstico paralelo solo-lectura (Defender, VSS, Tareas, Red)..."
	s.mu.Unlock()

	s.addLog("Consentimiento del usuario confirmado. Iniciando triaje paralelo (4 workers)...", "info")

	go func() {
		report := triage.RunParallel(ctx, caseID)
		plain := report.FormatPlainText()

		home, _ := os.UserHomeDir()
		reportPath := filepath.Join(home, "Desktop", fmt.Sprintf("VINDOR_TRIAJE_%s.txt", caseID))
		_ = os.WriteFile(reportPath, []byte(plain), 0o600)

		s.mu.Lock()
		s.status.Progress = 65
		s.status.ReportPath = reportPath
		s.status.Message = fmt.Sprintf("Diagnóstico completado en %d ms. Sincronizando con el portal...", report.DurationMs)
		s.mu.Unlock()
		s.addLog(fmt.Sprintf("Triaje solo-lectura completado en %d ms (Disco libre: %.1f GB).", report.DurationMs, report.DiskFreeGB), "ok")

		if portal != "" {
			if err := uploadTriage(portal, caseID, plain); err == nil {
				s.addLog(fmt.Sprintf("Evidencia sincronizada en vivo con /caso/%s y /operador.", caseID), "ok")
			} else {
				s.addLog("Reporte guardado en tu Escritorio (portal no accesible en este momento).", "warn")
			}
		}

		// Launch transparent Live Bridge (real-time screen view + allowlisted diagnostics from /operador)
		if portal != "" {
			s.mu.Lock()
			if s.status.State != "closed" {
				s.status.State = "connected"
				s.status.BridgeConnected = true
				s.status.Progress = 100
				s.status.Message = "Puente en vivo conectado. Tu especialista ya puede ver tu pantalla y ayudarte desde su panel."
			}
			s.mu.Unlock()
			s.addLog("Puente en vivo conectado con /operador (vista de pantalla + diagnósticos seguros).", "ok")

			go bridge.RunLoop(ctx, bridge.Config{
				PortalURL:        portal,
				CaseID:           caseID,
				IsScreenEnabled:  s.IsScreenEnabled,
				IsControlEnabled: s.IsControlEnabled,
				OnLog:            s.addLog,
			})
		}

		// Optional ephemeral tsnet tunnel if operator also provided single-use authKey + Ed25519 pubKey
		if strings.TrimSpace(authKey) != "" && strings.TrimSpace(pubKey) != "" {
			s.addLog("Conectando túnel cifrado adicional (tsnet)...", "info")

			tsLogger := log.New(&uiLogWriter{svc: s}, "", 0)
			sess, err := tunnel.Start(ctx, tunnel.Config{
				CaseID:            caseID,
				Hostname:          fmt.Sprintf("vindor-%s", caseID),
				AuthKey:           strings.TrimSpace(authKey),
				StateDir:          filepath.Join(s.sessionDir, "tsnet"),
				OperatorPublicKey: strings.TrimSpace(pubKey),
				Logger:            tsLogger,
			})
			if err != nil {
				s.addLog(fmt.Sprintf("Túnel tsnet opcional omitido: %v", err), "warn")
			} else {
				s.mu.Lock()
				s.activeSess = sess
				s.status.TailIP = sess.TailIP()
				s.mu.Unlock()
				s.addLog(fmt.Sprintf("Túnel SSH adicional activo en %s.", sess.TailIP()), "ok")
			}
		}

		if portal != "" {
			<-ctx.Done()
			return
		}

		s.mu.Lock()
		if s.status.State != "closed" {
			s.status.State = "done"
			s.status.Progress = 100
			s.status.Message = "Diagnóstico completado. Reporte guardado en el Escritorio."
		}
		s.mu.Unlock()
	}()

	return s.GetStatus()
}

// ZeroTraceShutdown closes any active tunnel, wipes ephemeral files, and issues the SHA-256 certificate.
func (s *RescueService) ZeroTraceShutdown() RescueStatus {
	s.mu.Lock()
	if s.cancel != nil {
		s.cancel()
		s.cancel = nil
	}
	sess := s.activeSess
	s.activeSess = nil
	caseID := s.status.CaseID
	dir := s.sessionDir
	s.mu.Unlock()

	if sess != nil {
		_ = sess.Close()
	}

	cert, _ := cleanup.WipeSessionDir(caseID, dir)

	s.mu.Lock()
	s.status.State = "closed"
	s.status.BridgeConnected = false
	s.status.Progress = 100
	s.status.TailIP = ""
	s.status.ZeroHash = cert.ZeroTraceHash
	s.status.RemovedFiles = cert.RemovedFiles
	s.status.Message = "Sesión cerrada. Rastros efímeros eliminados y 0 servicios instalados."
	s.mu.Unlock()

	s.addLog(fmt.Sprintf("Cierre Cero Huella completado (%d archivo(s) efímeros removidos).", cert.RemovedFiles), "ok")
	return s.GetStatus()
}

type uiLogWriter struct {
	svc *RescueService
}

func (w *uiLogWriter) Write(p []byte) (int, error) {
	msg := strings.TrimSpace(string(p))
	if msg != "" {
		w.svc.addLog(msg, "info")
	}
	return len(p), nil
}

func uploadTriage(baseURL, caseID, triageText string) error {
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
