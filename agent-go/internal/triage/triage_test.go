package triage

import (
	"context"
	"strings"
	"testing"
)

func TestRunParallelAndFormatPlainText(t *testing.T) {
	rep := RunParallel(context.Background(), "VR-2026-TEST")
	if rep.CaseID != "VR-2026-TEST" {
		t.Fatalf("expected case ID VR-2026-TEST, got %s", rep.CaseID)
	}
	if rep.Hostname == "" {
		t.Fatal("expected non-empty hostname")
	}
	txt := rep.FormatPlainText()
	for _, marker := range []string{
		"VINDOR RESCUE",
		"1. ESTADO DEFENDER:",
		"2. INSTANTANEAS VSS DISPONIBLES:",
		"3. TAREAS PROGRAMADAS NO-MICROSOFT:",
		"4. CONEXIONES TCP ESTABLECIDAS:",
	} {
		if !strings.Contains(txt, marker) {
			t.Fatalf("missing expected section %q in formatted report", marker)
		}
	}
	rawJSON, err := rep.ToJSON()
	if err != nil || len(rawJSON) == 0 {
		t.Fatalf("ToJSON failed: %v", err)
	}
}
