package bridge

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"os/exec"
	"os/user"
	"path/filepath"
	"runtime"
	"strings"
	"time"
)

type PendingJob struct {
	ID      string `json:"id"`
	Command string `json:"command"`
	Label   string `json:"label"`
}

type Config struct {
	PortalURL       string
	CaseID          string
	IsScreenEnabled func() bool
	OnLog           func(msg, kind string)
}

// RunLoop keeps a transparent outbound HTTP bridge open with the Vindor Rescue portal,
// sending heartbeats every 2 seconds, uploading screen captures on demand (if allowed by user),
// and executing strictly allowlisted read-only diagnostic commands.
func RunLoop(ctx context.Context, cfg Config) {
	base := strings.TrimRight(strings.TrimSpace(cfg.PortalURL), "/")
	if base == "" || cfg.CaseID == "" {
		return
	}

	host, _ := os.Hostname()
	username := "Usuario"
	if u, err := user.Current(); err == nil && u.Username != "" {
		parts := strings.Split(u.Username, `\`)
		username = parts[len(parts)-1]
	}

	client := &http.Client{Timeout: 8 * time.Second}

	// Send immediate first heartbeat + initial screen preview if enabled
	sendAndProcess(ctx, client, base, cfg, host, username)
	if cfg.IsScreenEnabled != nil && cfg.IsScreenEnabled() {
		uploadScreenFrame(client, base, cfg.CaseID, "", cfg.OnLog)
	}

	ticker := time.NewTicker(2 * time.Second)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			notifyDisconnect(base, cfg.CaseID)
			return
		case <-ticker.C:
			sendAndProcess(ctx, client, base, cfg, host, username)
		}
	}
}

func sendAndProcess(
	ctx context.Context,
	client *http.Client,
	base string,
	cfg Config,
	host string,
	username string,
) {
	screenOn := true
	if cfg.IsScreenEnabled != nil {
		screenOn = cfg.IsScreenEnabled()
	}

	payload, _ := json.Marshal(map[string]any{
		"hostname":      host,
		"username":      username,
		"osVersion":     runtime.GOOS + "/" + runtime.GOARCH,
		"screenEnabled": screenOn,
	})

	url := fmt.Sprintf("%s/api/cases/%s/bridge/heartbeat", base, cfg.CaseID)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(payload))
	if err != nil {
		return
	}
	req.Header.Set("Content-Type", "application/json")

	resp, err := client.Do(req)
	if err != nil {
		return
	}
	defer resp.Body.Close()

	var parsed struct {
		Ok   bool         `json:"ok"`
		Jobs []PendingJob `json:"jobs"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&parsed); err != nil || !parsed.Ok {
		return
	}

	for _, job := range parsed.Jobs {
		if ctx.Err() != nil {
			return
		}
		handleJob(ctx, client, base, cfg, job)
	}
}

func handleJob(ctx context.Context, client *http.Client, base string, cfg Config, job PendingJob) {
	if job.Command == "capture_screen" {
		if cfg.IsScreenEnabled != nil && !cfg.IsScreenEnabled() {
			postJobResult(client, base, cfg.CaseID, job.ID, false, "El usuario pausó temporalmente la vista de pantalla.")
			if cfg.OnLog != nil {
				cfg.OnLog("Solicitud de vista de pantalla bloqueada (pausada por ti).", "warn")
			}
			return
		}
		if cfg.OnLog != nil {
			cfg.OnLog("Especialista solicitó vista actualizada de pantalla.", "info")
		}
		uploadScreenFrame(client, base, cfg.CaseID, job.ID, cfg.OnLog)
		return
	}

	if cfg.OnLog != nil {
		cfg.OnLog(fmt.Sprintf("Especialista ejecutó diagnóstico solo-lectura: %s", job.Label), "info")
	}

	ok, out := ExecuteSafeCommand(ctx, job.Command)
	postJobResult(client, base, cfg.CaseID, job.ID, ok, out)

	if cfg.OnLog != nil {
		if ok {
			cfg.OnLog(fmt.Sprintf("Resultado enviado al panel: %s", job.Label), "ok")
		} else {
			cfg.OnLog(fmt.Sprintf("Diagnóstico con observación: %s", job.Label), "warn")
		}
	}
}

func uploadScreenFrame(client *http.Client, base, caseID, jobID string, onLog func(string, string)) {
	dataURL, w, h, err := CaptureScreenJPEG()
	if err != nil {
		if jobID != "" {
			postJobResult(client, base, caseID, jobID, false, "No se pudo capturar pantalla: "+err.Error())
		}
		if onLog != nil {
			onLog("Error capturando pantalla: "+err.Error(), "warn")
		}
		return
	}

	body, _ := json.Marshal(map[string]any{
		"dataUrl": dataURL,
		"width":   w,
		"height":  h,
		"jobId":   jobID,
	})
	url := fmt.Sprintf("%s/api/cases/%s/bridge/screen", base, caseID)
	resp, err := client.Post(url, "application/json", bytes.NewReader(body))
	if err == nil {
		_ = resp.Body.Close()
	}
}

func postJobResult(client *http.Client, base, caseID, jobID string, ok bool, output string) {
	body, _ := json.Marshal(map[string]any{
		"jobId":  jobID,
		"ok":     ok,
		"output": output,
	})
	url := fmt.Sprintf("%s/api/cases/%s/bridge/result", base, caseID)
	resp, err := client.Post(url, "application/json", bytes.NewReader(body))
	if err == nil {
		_ = resp.Body.Close()
	}
}

func notifyDisconnect(base, caseID string) {
	client := &http.Client{Timeout: 3 * time.Second}
	body, _ := json.Marshal(map[string]string{"action": "disconnect"})
	url := fmt.Sprintf("%s/api/cases/%s/bridge", base, caseID)
	resp, err := client.Post(url, "application/json", bytes.NewReader(body))
	if err == nil {
		_ = resp.Body.Close()
	}
}

// ExecuteSafeCommand runs strictly allowlisted read-only defensive diagnostics on the client machine.
func ExecuteSafeCommand(ctx context.Context, command string) (bool, string) {
	switch command {
	case "list_desktop_folders":
		return true, inspectUserFolders()
	case "check_defender":
		return runReadOnlyPS(ctx, "Get-MpComputerStatus | Select-Object AntivirusEnabled,RealTimeProtectionEnabled,AntispywareEnabled,QuickScanAge | Format-List | Out-String")
	case "check_onedrive_paths":
		return runReadOnlyPS(ctx, `Get-ItemProperty "HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders" | Select-Object Desktop,Personal,'My Pictures' | Format-List | Out-String`)
	case "check_disk_health":
		return runReadOnlyPS(ctx, `Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'" | Select-Object DeviceID,@{N='LibreGB';E={[math]::Round($_.FreeSpace/1GB,2)}},@{N='TotalGB';E={[math]::Round($_.Size/1GB,2)}} | Format-List | Out-String`)
	case "check_vss_status":
		return runReadOnlyPS(ctx, "vssadmin list shadows 2>&1 | Out-String")
	case "list_startup_apps":
		return runReadOnlyPS(ctx, `Get-ItemProperty "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run" -ErrorAction SilentlyContinue | Format-List | Out-String`)
	case "check_network_tcp":
		return runReadOnlyPS(ctx, `Get-NetTCPConnection -State Established -ErrorAction SilentlyContinue | Select-Object -First 25 LocalPort,RemoteAddress,RemotePort,OwningProcess | Format-Table -AutoSize | Out-String`)
	default:
		return false, "Comando no permitido por la lista blanca defensiva."
	}
}

func inspectUserFolders() string {
	home, err := os.UserHomeDir()
	if err != nil {
		return "No se pudo obtener carpeta de usuario."
	}
	candidates := []string{
		filepath.Join(home, "Desktop"),
		filepath.Join(home, "Documents"),
		filepath.Join(home, "OneDrive", "Desktop"),
		filepath.Join(home, "OneDrive", "Escritorio"),
		filepath.Join(home, "OneDrive", "Documents"),
		filepath.Join(home, "OneDrive", "Documentos"),
	}
	var b strings.Builder
	b.WriteString("EXPLORACIÓN SOLO-LECTURA DE CARPETAS:\n")
	foundAny := false
	for _, dir := range candidates {
		entries, err := os.ReadDir(dir)
		if err != nil {
			continue
		}
		foundAny = true
		dirs, files := 0, 0
		var sample []string
		for _, e := range entries {
			if e.IsDir() {
				dirs++
			} else {
				files++
			}
			if len(sample) < 8 {
				name := e.Name()
				if e.IsDir() {
					name += "/"
				}
				sample = append(sample, name)
			}
		}
		fmt.Fprintf(&b, "\n[%s]\n  Carpetas: %d | Archivos: %d\n", dir, dirs, files)
		if len(sample) > 0 {
			fmt.Fprintf(&b, "  Muestra: %s\n", strings.Join(sample, ", "))
		}
	}
	if !foundAny {
		b.WriteString("No se encontraron rutas estándar accesibles.")
	}
	return strings.TrimSpace(b.String())
}

func runReadOnlyPS(ctx context.Context, script string) (bool, string) {
	tctx, cancel := context.WithTimeout(ctx, 12*time.Second)
	defer cancel()
	cmd := exec.CommandContext(tctx, "powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", script)
	out, err := cmd.CombinedOutput()
	text := strings.TrimSpace(string(out))
	if text == "" {
		text = "(sin resultados)"
	}
	if len(text) > 5500 {
		text = text[:5500] + "\n... [truncado]"
	}
	if err != nil && !strings.Contains(strings.ToLower(text), "acceso") && !strings.Contains(strings.ToLower(text), "denied") {
		return false, text
	}
	return true, text
}
