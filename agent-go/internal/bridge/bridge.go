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
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"sync/atomic"
	"time"
)

type PendingJob struct {
	ID      string `json:"id"`
	Command string `json:"command"`
	Args    string `json:"args"`
	Label   string `json:"label"`
}

type Config struct {
	PortalURL        string
	CaseID           string
	IsScreenEnabled  func() bool
	IsControlEnabled func() bool
	OnLog            func(msg, kind string)
}

var blockedSupportPatterns = []*regexp.Regexp{
	regexp.MustCompile(`(?i)\bformat\s+[a-z]:`),
	regexp.MustCompile(`(?i)\bdiskpart\b`),
	regexp.MustCompile(`(?i)\bcipher\s+/w`),
	regexp.MustCompile(`(?i)\bbcdedit\b`),
	regexp.MustCompile(`(?i)\bvssadmin\s+delete\s+shadows`),
	regexp.MustCompile(`(?i)\brm\s+-rf\s+/`),
}

// RunLoop keeps a transparent outbound HTTP bridge open with the Vindor Rescue portal,
// streaming continuous JPEG video frames when requested by /operador, applying user-consented
// mouse/keyboard inputs, and executing visible support/maintenance commands.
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
	var streaming atomic.Bool

	// Immediate initial heartbeat + initial preview frame
	sendAndProcess(ctx, client, base, cfg, host, username, &streaming)
	if cfg.IsScreenEnabled == nil || cfg.IsScreenEnabled() {
		uploadScreenFrame(client, base, cfg.CaseID, "", 62, cfg.OnLog)
	}

	// Dedicated continuous JPEG frame streamer (~6 FPS) when operator activates Live Video / Fullscreen
	go func() {
		streamClient := &http.Client{Timeout: 3 * time.Second}
		ticker := time.NewTicker(160 * time.Millisecond)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				if streaming.Load() && (cfg.IsScreenEnabled == nil || cfg.IsScreenEnabled()) {
					uploadScreenFrame(streamClient, base, cfg.CaseID, "", 52, nil)
				}
			}
		}
	}()

	// Fast heartbeat + input poll loop (95ms when streaming/controlling, 1000ms when idle)
	for {
		delay := 1000 * time.Millisecond
		if streaming.Load() {
			delay = 95 * time.Millisecond
		}
		select {
		case <-ctx.Done():
			notifyDisconnect(base, cfg.CaseID)
			return
		case <-time.After(delay):
			sendAndProcess(ctx, client, base, cfg, host, username, &streaming)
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
	streaming *atomic.Bool,
) {
	screenOn := true
	if cfg.IsScreenEnabled != nil {
		screenOn = cfg.IsScreenEnabled()
	}
	controlOn := true
	if cfg.IsControlEnabled != nil {
		controlOn = cfg.IsControlEnabled()
	}

	payload, _ := json.Marshal(map[string]any{
		"hostname":       host,
		"username":       username,
		"osVersion":      runtime.GOOS + "/" + runtime.GOARCH,
		"screenEnabled":  screenOn,
		"controlEnabled": controlOn,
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
		Ok           bool         `json:"ok"`
		Jobs         []PendingJob `json:"jobs"`
		Inputs       []InputEvent `json:"inputs"`
		StreamActive bool         `json:"streamActive"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&parsed); err != nil || !parsed.Ok {
		return
	}

	wasStreaming := streaming.Swap(parsed.StreamActive)
	if parsed.StreamActive && !wasStreaming && cfg.OnLog != nil {
		cfg.OnLog("Especialista activó video en vivo de pantalla.", "info")
	}

	// Execute remote mouse/keyboard events immediately if user allows control
	if len(parsed.Inputs) > 0 && controlOn {
		for _, ev := range parsed.Inputs {
			_ = ExecuteInputEvent(ev)
		}
		if screenOn {
			go uploadScreenFrame(&http.Client{Timeout: 4 * time.Second}, base, cfg.CaseID, "", 56, nil)
		}
	}

	// Run queued diagnostic / maintenance / transparent support jobs in parallel goroutines
	for _, job := range parsed.Jobs {
		if ctx.Err() != nil {
			return
		}
		j := job
		go handleJob(ctx, &http.Client{Timeout: 12 * time.Second}, base, cfg, j)
	}
}

func handleJob(ctx context.Context, client *http.Client, base string, cfg Config, job PendingJob) {
	if job.Command == "capture_screen" {
		if cfg.IsScreenEnabled != nil && !cfg.IsScreenEnabled() {
			postJobResult(client, base, cfg.CaseID, job.ID, false, "El usuario pausó la vista de pantalla.")
			return
		}
		if cfg.OnLog != nil {
			cfg.OnLog("Especialista actualizó la vista de pantalla.", "info")
		}
		uploadScreenFrame(client, base, cfg.CaseID, job.ID, 64, cfg.OnLog)
		return
	}

	if job.Command == "support_cmd" {
		if cfg.IsControlEnabled != nil && !cfg.IsControlEnabled() {
			postJobResult(client, base, cfg.CaseID, job.ID, false, "Bloqueado: el cliente desactivó el control remoto.")
			if cfg.OnLog != nil {
				cfg.OnLog("Comando bloqueado porque pausaste el control remoto.", "warn")
			}
			return
		}
		if cfg.OnLog != nil {
			cfg.OnLog(fmt.Sprintf("Consola transparente: %s", job.Args), "info")
		}
		ok, out := ExecuteSupportCommand(ctx, job.Args)
		postJobResult(client, base, cfg.CaseID, job.ID, ok, out)
		if cfg.OnLog != nil {
			cfg.OnLog(fmt.Sprintf("Consola finalizada (%v): %s", ok, job.Args), "ok")
		}
		return
	}

	if job.Command == "disable_startup_entry" {
		if cfg.IsControlEnabled != nil && !cfg.IsControlEnabled() {
			postJobResult(client, base, cfg.CaseID, job.ID, false, "Bloqueado: el cliente desactivó el control remoto.")
			return
		}
		if cfg.OnLog != nil {
			cfg.OnLog(fmt.Sprintf("Optimizador quitó del inicio lento: %s", job.Args), "info")
		}
		ok, out := DisableStartupEntry(ctx, job.Args)
		postJobResult(client, base, cfg.CaseID, job.ID, ok, out)
		if cfg.OnLog != nil {
			cfg.OnLog(fmt.Sprintf("Inicio actualizado (%v): %s", ok, job.Args), "ok")
		}
		return
	}

	if cfg.OnLog != nil {
		cfg.OnLog(fmt.Sprintf("Especialista ejecutó: %s", job.Label), "info")
	}

	ok, out := ExecuteSafeCommand(ctx, job.Command)
	postJobResult(client, base, cfg.CaseID, job.ID, ok, out)

	if cfg.OnLog != nil {
		if ok {
			cfg.OnLog(fmt.Sprintf("Completado: %s", job.Label), "ok")
		} else {
			cfg.OnLog(fmt.Sprintf("Completado con aviso: %s", job.Label), "warn")
		}
	}
}

func uploadScreenFrame(client *http.Client, base, caseID, jobID string, quality int, onLog func(string, string)) {
	raw, w, h, err := CaptureScreenJPEGBytes(quality)
	if err != nil {
		if jobID != "" {
			postJobResult(client, base, caseID, jobID, false, "No se pudo capturar pantalla: "+err.Error())
		}
		if onLog != nil {
			onLog("Error capturando pantalla: "+err.Error(), "warn")
		}
		return
	}

	url := fmt.Sprintf("%s/api/cases/%s/bridge/screen", base, caseID)
	req, err := http.NewRequest(http.MethodPost, url, bytes.NewReader(raw))
	if err != nil {
		return
	}
	req.Header.Set("Content-Type", "image/jpeg")
	req.Header.Set("X-Frame-Width", strconv.Itoa(w))
	req.Header.Set("X-Frame-Height", strconv.Itoa(h))
	if jobID != "" {
		req.Header.Set("X-Job-Id", jobID)
	}
	resp, err := client.Do(req)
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

// ExecuteSupportCommand runs a transparent PowerShell support command logged visibly to the client,
// while still enforcing destructive-command safety rails.
func ExecuteSupportCommand(ctx context.Context, raw string) (bool, string) {
	cmd := strings.TrimSpace(raw)
	if cmd == "" {
		return false, "Comando vacío."
	}
	for _, re := range blockedSupportPatterns {
		if re.MatchString(cmd) {
			return false, "Bloqueado por protección defensiva: comando destructivo no permitido."
		}
	}
	return runPS(ctx, cmd, 90*time.Second)
}

// ExecuteSafeCommand runs built-in diagnostic and safe maintenance playbooks on the client machine.
func ExecuteSafeCommand(ctx context.Context, command string) (bool, string) {
	switch command {
	case "list_desktop_folders":
		return true, inspectUserFolders()
	case "clean_temp_files":
		return true, cleanUserTempFiles()
	case "pc_health_audit":
		return RunPCHealthAudit(ctx)
	case "clean_deep_safe":
		return true, RunDeepSafeCleanup()
	case "optimize_network_dns":
		return OptimizeNetworkDNS(ctx)
	case "winget_upgrade_check":
		return WingetUpgradeCheck(ctx)
	case "winget_upgrade_all":
		return WingetUpgradeAll(ctx)
	case "repair_windows_system":
		return RepairWindowsSystem(ctx)
	case "optimize_power_performance":
		return OptimizePowerPerformance(ctx)
	case "check_defender":
		return runPS(ctx, "Get-MpComputerStatus | Select-Object AntivirusEnabled,RealTimeProtectionEnabled,AntispywareEnabled,QuickScanAge | Format-List | Out-String", 15*time.Second)
	case "defender_quick_scan":
		return runPS(ctx, "Update-MpSignature -ErrorAction SilentlyContinue; Start-MpScan -ScanType QuickScan; Write-Output '[OK] Escaneo rapido de Microsoft Defender completado.'", 180*time.Second)
	case "check_dism_health":
		return runPS(ctx, "DISM /Online /Cleanup-Image /CheckHealth 2>&1 | Out-String", 30*time.Second)
	case "list_installed_apps":
		return runPS(ctx, `$paths=@('HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*','HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*','HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*'); Get-ItemProperty $paths -ErrorAction SilentlyContinue | Where-Object {$_.DisplayName} | Sort-Object DisplayName -Unique | Select-Object -First 45 DisplayName,DisplayVersion,Publisher | Format-Table -AutoSize | Out-String`, 15*time.Second)
	case "check_onedrive_paths":
		return runPS(ctx, `Get-ItemProperty "HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders" | Select-Object Desktop,Personal,'My Pictures' | Format-List | Out-String`, 12*time.Second)
	case "check_disk_health":
		return runPS(ctx, `Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'" | Select-Object DeviceID,@{N='LibreGB';E={[math]::Round($_.FreeSpace/1GB,2)}},@{N='TotalGB';E={[math]::Round($_.Size/1GB,2)}} | Format-List | Out-String`, 12*time.Second)
	case "check_vss_status":
		return runPS(ctx, "vssadmin list shadows 2>&1 | Out-String", 15*time.Second)
	case "list_startup_apps":
		return runPS(ctx, `Get-ItemProperty "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run" -ErrorAction SilentlyContinue | Format-List | Out-String`, 12*time.Second)
	case "check_network_tcp":
		return runPS(ctx, `Get-NetTCPConnection -State Established -ErrorAction SilentlyContinue | Select-Object -First 25 LocalPort,RemoteAddress,RemotePort,OwningProcess | Format-Table -AutoSize | Out-String`, 12*time.Second)
	default:
		return false, "Comando no permitido por la lista blanca defensiva."
	}
}

func cleanUserTempFiles() string {
	tempDir := os.TempDir()
	entries, err := os.ReadDir(tempDir)
	if err != nil {
		return "No se pudo leer la carpeta temporal: " + err.Error()
	}
	removed := 0
	skipped := 0
	var freedBytes int64
	for _, entry := range entries {
		name := entry.Name()
		// Preserve our own active Vindor Rescue session folders!
		if strings.HasPrefix(strings.ToLower(name), "vindor-") {
			skipped++
			continue
		}
		full := filepath.Join(tempDir, name)
		info, err := entry.Info()
		size := int64(0)
		if err == nil && !entry.IsDir() {
			size = info.Size()
		}
		if err := os.RemoveAll(full); err == nil {
			removed++
			freedBytes += size
		} else {
			skipped++
		}
	}
	freedMB := float64(freedBytes) / (1024 * 1024)
	return fmt.Sprintf("LIMPIEZA SEGURA %%TEMP%% COMPLETADA (%s):\n- Elementos eliminados: %d\n- En uso / omitidos: %d\n- Espacio liberado estimado: %.2f MB\n- Documentos del usuario intactos (0 archivos personales tocados).", tempDir, removed, skipped, freedMB)
}

func inspectUserFolders() string {
	home, err := os.UserHomeDir()
	if err != nil {
		return "No se pudo obtener carpeta de usuario."
	}
	candidates := []string{
		filepath.Join(home, "Desktop"),
		filepath.Join(home, "Documents"),
		filepath.Join(home, "Downloads"),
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

func runPS(ctx context.Context, script string, timeout time.Duration) (bool, string) {
	tctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	cmd := exec.CommandContext(tctx, "powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", script)
	out, err := cmd.CombinedOutput()
	text := strings.TrimSpace(string(out))
	if text == "" {
		text = "(comando ejecutado sin salida en texto)"
	}
	if len(text) > 7500 {
		text = text[:7500] + "\n... [truncado]"
	}
	if err != nil && !strings.Contains(strings.ToLower(text), "acceso") && !strings.Contains(strings.ToLower(text), "denied") {
		return false, text
	}
	return true, text
}
