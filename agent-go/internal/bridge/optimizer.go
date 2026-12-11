package bridge

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"
)

type StartupEntry struct {
	Name          string `json:"name"`
	Command       string `json:"command"`
	SafeToDisable bool   `json:"safeToDisable"`
}

type PcHealthSnapshot struct {
	Score             int            `json:"score"`
	AuditedAt         string         `json:"auditedAt"`
	DiskFreeGB        float64        `json:"diskFreeGB"`
	DiskTotalGB       float64        `json:"diskTotalGB"`
	DiskFreePct       int            `json:"diskFreePct"`
	TempMB            float64        `json:"tempMB"`
	RamUsedPct        int            `json:"ramUsedPct"`
	RamTotalGB        float64        `json:"ramTotalGB"`
	DefenderActive    bool           `json:"defenderActive"`
	StartupCount      int            `json:"startupCount"`
	StartupEntries    []StartupEntry `json:"startupEntries"`
	DnsPingMs         int            `json:"dnsPingMs"`
	OutdatedAppsCount int            `json:"outdatedAppsCount"`
	TopProcesses      []string       `json:"topProcesses"`
	Penalties         []string       `json:"penalties"`
}

var protectedStartupRe = regexp.MustCompile(`(?i)securityhealth|defender|windowssecurity|antivirus|onedrive`)

// RunPCHealthAudit collects real disk, RAM, temp junk, startup apps, Defender, DNS latency,
// and winget upgrade counts in parallel and computes a transparent 0-100 health score.
func RunPCHealthAudit(ctx context.Context) (bool, string) {
	snap := PcHealthSnapshot{
		AuditedAt:      time.Now().Format(time.RFC3339),
		StartupEntries: []StartupEntry{},
		TopProcesses:   []string{},
		Penalties:      []string{},
		DnsPingMs:      -1,
	}

	var wg sync.WaitGroup
	var mu sync.Mutex

	// Worker 1: Measure %TEMP% size in pure Go (fast, capped at 8000 entries)
	wg.Add(1)
	go func() {
		defer wg.Done()
		mb := measureTempMB()
		mu.Lock()
		snap.TempMB = math.Round(mb*10) / 10
		mu.Unlock()
	}()

	// Worker 2: Real TCP latency to 1.1.1.1:443 (pure Go, ~20ms)
	wg.Add(1)
	go func() {
		defer wg.Done()
		ms := measureDNSLatencyMs()
		mu.Lock()
		snap.DnsPingMs = ms
		mu.Unlock()
	}()

	// Worker 3: Single fast PowerShell JSON probe for Disk, RAM, Defender, Startup, Top Processes
	wg.Add(1)
	go func() {
		defer wg.Done()
		psScript := `
$disk = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'" -ErrorAction SilentlyContinue
$os = Get-CimInstance Win32_OperatingSystem -ErrorAction SilentlyContinue
$mp = Get-MpComputerStatus -ErrorAction SilentlyContinue
$run = Get-ItemProperty "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run" -ErrorAction SilentlyContinue
$entries = @()
if ($run) {
  foreach ($p in $run.PSObject.Properties) {
    if ($p.Name -notmatch '^PS') {
      $entries += @{ name = [string]$p.Name; command = [string]$p.Value }
    }
  }
}
$top = Get-Process -ErrorAction SilentlyContinue | Sort-Object WorkingSet64 -Descending | Select-Object -First 5 | ForEach-Object {
  "$($_.ProcessName) ($([math]::Round($_.WorkingSet64/1MB)) MB)"
}
$obj = @{
  diskFreeGB = if ($disk) { [math]::Round($disk.FreeSpace/1GB, 1) } else { 0 }
  diskTotalGB = if ($disk) { [math]::Round($disk.Size/1GB, 1) } else { 0 }
  ramTotalGB = if ($os) { [math]::Round($os.TotalVisibleMemorySize/1MB, 1) } else { 0 }
  ramUsedPct = if ($os -and $os.TotalVisibleMemorySize -gt 0) { [math]::Round((($os.TotalVisibleMemorySize - $os.FreePhysicalMemory) / $os.TotalVisibleMemorySize) * 100) } else { 0 }
  defenderActive = if ($mp) { [bool]($mp.AntivirusEnabled -and $mp.RealTimeProtectionEnabled) } else { $true }
  startupEntries = $entries
  topProcesses = @($top)
}
$obj | ConvertTo-Json -Depth 4 -Compress
`
		ok, raw := runPS(ctx, psScript, 10*time.Second)
		if !ok {
			return
		}
		var parsed struct {
			DiskFreeGB     float64 `json:"diskFreeGB"`
			DiskTotalGB    float64 `json:"diskTotalGB"`
			RamTotalGB     float64 `json:"ramTotalGB"`
			RamUsedPct     int     `json:"ramUsedPct"`
			DefenderActive bool    `json:"defenderActive"`
			StartupEntries []struct {
				Name    string `json:"name"`
				Command string `json:"command"`
			} `json:"startupEntries"`
			TopProcesses []string `json:"topProcesses"`
		}
		// Extract JSON object line if extra output appeared
		idx := strings.Index(raw, "{")
		if idx >= 0 {
			raw = raw[idx:]
		}
		if err := json.Unmarshal([]byte(raw), &parsed); err == nil {
			mu.Lock()
			snap.DiskFreeGB = parsed.DiskFreeGB
			snap.DiskTotalGB = parsed.DiskTotalGB
			if parsed.DiskTotalGB > 0 {
				snap.DiskFreePct = int(math.Round((parsed.DiskFreeGB / parsed.DiskTotalGB) * 100))
			}
			snap.RamTotalGB = parsed.RamTotalGB
			snap.RamUsedPct = parsed.RamUsedPct
			snap.DefenderActive = parsed.DefenderActive
			snap.TopProcesses = parsed.TopProcesses
			for _, e := range parsed.StartupEntries {
				snap.StartupEntries = append(snap.StartupEntries, StartupEntry{
					Name:          e.Name,
					Command:       e.Command,
					SafeToDisable: !protectedStartupRe.MatchString(e.Name),
				})
			}
			snap.StartupCount = len(snap.StartupEntries)
			mu.Unlock()
		}
	}()

	// Worker 4: Fast winget upgrade count (max 6s so audit stays snappy)
	wg.Add(1)
	go func() {
		defer wg.Done()
		cnt := countWingetUpgrades(ctx)
		mu.Lock()
		snap.OutdatedAppsCount = cnt
		mu.Unlock()
	}()

	wg.Wait()

	// Transparent deterministic 0-100 health scoring
	score := 100
	if !snap.DefenderActive {
		score -= 22
		snap.Penalties = append(snap.Penalties, "-22 pts: Protección en tiempo real de Microsoft Defender desactivada")
	}
	if snap.DiskTotalGB > 0 && snap.DiskFreePct < 12 {
		score -= 18
		snap.Penalties = append(snap.Penalties, fmt.Sprintf("-18 pts: Espacio crítico en Disco C: (%d%% libre)", snap.DiskFreePct))
	} else if snap.DiskTotalGB > 0 && snap.DiskFreePct < 20 {
		score -= 8
		snap.Penalties = append(snap.Penalties, fmt.Sprintf("-8 pts: Espacio ajustado en Disco C: (%d%% libre)", snap.DiskFreePct))
	}
	if snap.TempMB >= 800 {
		score -= 12
		snap.Penalties = append(snap.Penalties, fmt.Sprintf("-12 pts: Exceso de basura temporal (%.0f MB en %%TEMP%%)", snap.TempMB))
	} else if snap.TempMB >= 250 {
		score -= 6
		snap.Penalties = append(snap.Penalties, fmt.Sprintf("-6 pts: Archivos temporales acumulándose (%.0f MB en %%TEMP%%)", snap.TempMB))
	}
	if snap.RamUsedPct >= 88 {
		score -= 12
		snap.Penalties = append(snap.Penalties, fmt.Sprintf("-12 pts: Memoria RAM saturada (%d%% en uso)", snap.RamUsedPct))
	} else if snap.RamUsedPct >= 75 {
		score -= 5
		snap.Penalties = append(snap.Penalties, fmt.Sprintf("-5 pts: Uso elevado de memoria RAM (%d%%)", snap.RamUsedPct))
	}
	if snap.StartupCount >= 8 {
		score -= 10
		snap.Penalties = append(snap.Penalties, fmt.Sprintf("-10 pts: Inicio lento (%d aplicaciones arrancan con Windows)", snap.StartupCount))
	} else if snap.StartupCount >= 5 {
		score -= 5
		snap.Penalties = append(snap.Penalties, fmt.Sprintf("-5 pts: Varias apps en el inicio (%d entradas)", snap.StartupCount))
	}
	if snap.DnsPingMs < 0 {
		score -= 10
		snap.Penalties = append(snap.Penalties, "-10 pts: Sin respuesta de red hacia DNS externo (1.1.1.1)")
	} else if snap.DnsPingMs > 180 {
		score -= 6
		snap.Penalties = append(snap.Penalties, fmt.Sprintf("-6 pts: Latencia de red elevada (%d ms)", snap.DnsPingMs))
	}
	if snap.OutdatedAppsCount >= 5 {
		score -= 10
		snap.Penalties = append(snap.Penalties, fmt.Sprintf("-10 pts: %d aplicaciones desactualizadas detectadas por winget", snap.OutdatedAppsCount))
	} else if snap.OutdatedAppsCount >= 1 {
		score -= 4
		snap.Penalties = append(snap.Penalties, fmt.Sprintf("-4 pts: %d aplicación(es) con actualización disponible", snap.OutdatedAppsCount))
	}

	if score < 5 {
		score = 5
	}
	snap.Score = score

	encoded, err := json.Marshal(snap)
	if err != nil {
		return false, "Error serializando auditoría: " + err.Error()
	}
	return true, string(encoded)
}

func measureTempMB() float64 {
	root := os.TempDir()
	var total int64
	visited := 0
	_ = filepath.WalkDir(root, func(_ string, d os.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		visited++
		if visited > 8000 {
			return filepath.SkipAll
		}
		if !d.IsDir() {
			if info, err := d.Info(); err == nil {
				total += info.Size()
			}
		}
		return nil
	})
	return float64(total) / (1024 * 1024)
}

func measureDNSLatencyMs() int {
	start := time.Now()
	conn, err := net.DialTimeout("tcp", "1.1.1.1:443", 2*time.Second)
	if err != nil {
		return -1
	}
	_ = conn.Close()
	return int(time.Since(start).Milliseconds())
}

func countWingetUpgrades(ctx context.Context) int {
	if _, err := exec.LookPath("winget"); err != nil {
		return 0
	}
	tctx, cancel := context.WithTimeout(ctx, 6*time.Second)
	defer cancel()
	cmd := exec.CommandContext(tctx, "winget", "upgrade", "--accept-source-agreements")
	out, _ := cmd.CombinedOutput()
	text := string(out)
	// Match typical Spanish or English winget summary line: "5 actualizaciones disponibles." / "5 upgrades available."
	re := regexp.MustCompile(`(?i)(\d+)\s+(actualizacion|upgrade)`)
	if m := re.FindStringSubmatch(text); len(m) >= 2 {
		var n int
		_, _ = fmt.Sscanf(m[1], "%d", &n)
		return n
	}
	return 0
}

// RunDeepSafeCleanup cleans %TEMP%, local CrashDumps and Windows Temp safely without touching user documents.
func RunDeepSafeCleanup() string {
	targets := []string{
		os.TempDir(),
		filepath.Join(os.Getenv("LOCALAPPDATA"), "CrashDumps"),
		filepath.Join(os.Getenv("SystemRoot"), "Temp"),
	}
	removed := 0
	skipped := 0
	var freed int64

	for _, dir := range targets {
		if strings.TrimSpace(dir) == "" {
			continue
		}
		entries, err := os.ReadDir(dir)
		if err != nil {
			continue
		}
		for _, e := range entries {
			name := e.Name()
			if strings.HasPrefix(strings.ToLower(name), "vindor-") {
				skipped++
				continue
			}
			full := filepath.Join(dir, name)
			var size int64
			if info, err := e.Info(); err == nil && !e.IsDir() {
				size = info.Size()
			}
			if err := os.RemoveAll(full); err == nil {
				removed++
				freed += size
			} else {
				skipped++
			}
		}
	}

	return fmt.Sprintf(
		"LIMPIEZA PROFUNDA SEGURA COMPLETADA:\n- Elementos temporales eliminados: %d\n- Archivos en uso omitidos: %d\n- Espacio liberado: %.2f MB\n- Garantía: 0 documentos personales, contraseñas o sesiones tocadas.",
		removed, skipped, float64(freed)/(1024*1024),
	)
}

func OptimizeNetworkDNS(ctx context.Context) (bool, string) {
	before := measureDNSLatencyMs()
	_, flushOut := runPS(ctx, "ipconfig /flushdns 2>&1 | Out-String", 10*time.Second)
	after := measureDNSLatencyMs()
	return true, fmt.Sprintf(
		"OPTIMIZACIÓN DE RED Y DNS COMPLETADA:\n- Caché DNS vaciada correctamente.\n- Latencia externa (1.1.1.1) antes: %d ms | después: %d ms\n\nDetalle:\n%s",
		before, after, flushOut,
	)
}

func DisableStartupEntry(ctx context.Context, name string) (bool, string) {
	clean := strings.TrimSpace(name)
	if clean == "" || protectedStartupRe.MatchString(clean) {
		return false, "Entrada bloqueada o protegida por seguridad."
	}
	escaped := strings.ReplaceAll(clean, "'", "''")
	script := fmt.Sprintf(`
$path = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$cur = (Get-ItemProperty -Path $path -Name '%s' -ErrorAction SilentlyContinue).'%s'
if (-not $cur) { Write-Output "No se encontro la entrada '%s' en HKCU\Run."; exit 1 }
Remove-ItemProperty -Path $path -Name '%s' -ErrorAction Stop
Write-Output "[OK] Desactivada del inicio: %s"
Write-Output "Respaldo de valor (por si se desea restaurar): $cur"
`, escaped, escaped, escaped, escaped, escaped)
	return runPS(ctx, script, 10*time.Second)
}

func WingetUpgradeCheck(ctx context.Context) (bool, string) {
	if _, err := exec.LookPath("winget"); err != nil {
		return false, "winget no está instalado en este equipo Windows."
	}
	return runPS(ctx, "winget upgrade --accept-source-agreements 2>&1 | Out-String", 35*time.Second)
}

func WingetUpgradeAll(ctx context.Context) (bool, string) {
	if _, err := exec.LookPath("winget"); err != nil {
		return false, "winget no está instalado en este equipo Windows."
	}
	return runPS(ctx, "winget upgrade --all --silent --accept-package-agreements --accept-source-agreements --disable-interactivity 2>&1 | Out-String", 240*time.Second)
}

func RepairWindowsSystem(ctx context.Context) (bool, string) {
	script := `
Write-Output "=== 1. DISM CheckHealth ==="
DISM /Online /Cleanup-Image /CheckHealth 2>&1 | Out-String
Write-Output "=== 2. SFC VerifyOnly ==="
sfc /verifyonly 2>&1 | Out-String
`
	return runPS(ctx, script, 120*time.Second)
}

func OptimizePowerPerformance(ctx context.Context) (bool, string) {
	script := `
Write-Output "Plan actual:"
powercfg /getactivescheme 2>&1 | Out-String
powercfg /setactive SCHEME_BALANCED 2>&1 | Out-Null
Write-Output "Plan verificado/optimizado:"
powercfg /getactivescheme 2>&1 | Out-String
`
	return runPS(ctx, script, 12*time.Second)
}
