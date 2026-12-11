package triage

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"runtime"
	"strings"
	"sync"
	"time"
)

// Report holds the structured defensive, read-only diagnostic output.
type Report struct {
	CaseID          string    `json:"case_id"`
	Hostname        string    `json:"hostname"`
	OS              string    `json:"os"`
	Arch            string    `json:"arch"`
	GeneratedAt     time.Time `json:"generated_at"`
	DurationMs      int64     `json:"duration_ms"`
	DiskFreeGB      float64   `json:"disk_free_gb"`
	DiskGuardActive bool      `json:"disk_guard_active"`
	DefenderRaw     string    `json:"defender_raw"`
	VSSRaw          string    `json:"vss_raw"`
	TasksRaw        string    `json:"tasks_raw"`
	TCPRaw          string    `json:"tcp_raw"`
}

// RunParallel executes 4 read-only defensive checks concurrently with a strict timeout.
func RunParallel(ctx context.Context, caseID string) Report {
	start := time.Now()
	host, _ := os.Hostname()
	rep := Report{
		CaseID:      caseID,
		Hostname:    host,
		OS:          runtime.GOOS,
		Arch:        runtime.GOARCH,
		GeneratedAt: start.UTC(),
	}

	var wg sync.WaitGroup
	var mu sync.Mutex

	runWorker := func(name string, fn func(context.Context) string, assign func(string)) {
		wg.Add(1)
		go func() {
			defer wg.Done()
			wCtx, cancel := context.WithTimeout(ctx, 12*time.Second)
			defer cancel()
			out := strings.TrimSpace(fn(wCtx))
			mu.Lock()
			assign(out)
			mu.Unlock()
		}()
	}

	if runtime.GOOS == "windows" {
		runWorker("defender", func(c context.Context) string {
			return runPS(c, "Get-MpComputerStatus | Select-Object AntivirusEnabled,RealTimeProtectionEnabled,QuickScanAge,FullScanAge | Format-List | Out-String")
		}, func(s string) { rep.DefenderRaw = s })

		runWorker("vss", func(c context.Context) string {
			return runCmd(c, "vssadmin", "list", "shadows")
		}, func(s string) { rep.VSSRaw = s })

		runWorker("tasks", func(c context.Context) string {
			return runPS(c, "Get-ScheduledTask | Where-Object { $_.TaskPath -notlike '\\Microsoft*' } | Select-Object TaskPath,TaskName,State | Format-Table -AutoSize | Out-String")
		}, func(s string) { rep.TasksRaw = s })

		runWorker("tcp", func(c context.Context) string {
			return runPS(c, "Get-NetTCPConnection -State Established | Select-Object LocalPort,RemoteAddress,RemotePort,OwningProcess | Format-Table -AutoSize | Out-String")
		}, func(s string) { rep.TCPRaw = s })

		runWorker("disk", func(c context.Context) string {
			return runPS(c, "[math]::Round((Get-PSDrive C).Free / 1GB, 2)")
		}, func(s string) {
			var gb float64
			_, _ = fmt.Sscanf(strings.ReplaceAll(s, ",", "."), "%f", &gb)
			rep.DiskFreeGB = gb
			rep.DiskGuardActive = gb > 0 && gb < 3.0
		})
	} else {
		rep.DefenderRaw = "Non-Windows platform: Defender check skipped."
		rep.VSSRaw = "Non-Windows platform: VSS check skipped."
		rep.TasksRaw = "Non-Windows platform: ScheduledTask check skipped."
		rep.TCPRaw = "Non-Windows platform: NetTCPConnection check skipped."
	}

	wg.Wait()
	rep.DurationMs = time.Since(start).Milliseconds()
	return rep
}

// FormatPlainText generates the exact format parsed automatically by Vindor Rescue /operador.
func (r Report) FormatPlainText() string {
	var b strings.Builder
	fmt.Fprintf(&b, "=== VINDOR RESCUE — TRIAJE SOLO-LECTURA (GO PARALELO) ===\n")
	fmt.Fprintf(&b, "Caso: %s | Equipo: %s | Fecha: %s | Duracion: %dms\n",
		r.CaseID, r.Hostname, r.GeneratedAt.Format(time.RFC3339), r.DurationMs)
	fmt.Fprintf(&b, "Disco C Libre: %.2f GB | Disk Guard (<3GB): %v\n\n", r.DiskFreeGB, r.DiskGuardActive)
	fmt.Fprintf(&b, "1. ESTADO DEFENDER:\n%s\n\n", r.DefenderRaw)
	fmt.Fprintf(&b, "2. INSTANTANEAS VSS DISPONIBLES:\n%s\n\n", r.VSSRaw)
	fmt.Fprintf(&b, "3. TAREAS PROGRAMADAS NO-MICROSOFT:\n%s\n\n", r.TasksRaw)
	fmt.Fprintf(&b, "4. CONEXIONES TCP ESTABLECIDAS:\n%s\n", r.TCPRaw)
	return b.String()
}

// ToJSON serializes the structured telemetry report.
func (r Report) ToJSON() ([]byte, error) {
	return json.MarshalIndent(r, "", "  ")
}

func runPS(ctx context.Context, script string) string {
	return runCmd(ctx, "powershell.exe", "-NoProfile", "-NonInteractive", "-Command", script)
}

func runCmd(ctx context.Context, name string, args ...string) string {
	cmd := exec.CommandContext(ctx, name, args...)
	out, err := cmd.CombinedOutput()
	if err != nil && len(out) == 0 {
		return fmt.Sprintf("(no disponible: %v)", err)
	}
	return string(out)
}
