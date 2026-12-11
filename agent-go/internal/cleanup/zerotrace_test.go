package cleanup

import (
	"os"
	"path/filepath"
	"testing"
)

func TestWipeSessionDirZeroTrace(t *testing.T) {
	dir, err := os.MkdirTemp("", "vindor-test-cleanup-*")
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "state.tmp"), []byte("ephemeral"), 0o600); err != nil {
		t.Fatal(err)
	}

	cert, err := WipeSessionDir("VR-2026-TEST", dir)
	if err != nil {
		t.Fatalf("WipeSessionDir failed: %v", err)
	}
	if cert.RemovedFiles != 1 {
		t.Fatalf("expected 1 removed file, got %d", cert.RemovedFiles)
	}
	if len(cert.ZeroTraceHash) != 64 {
		t.Fatalf("expected 64-char sha256 hash, got %d", len(cert.ZeroTraceHash))
	}
	if _, statErr := os.Stat(dir); !os.IsNotExist(statErr) {
		t.Fatalf("expected session dir to be completely removed")
	}
}
