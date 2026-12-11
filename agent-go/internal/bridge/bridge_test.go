package bridge

import (
	"context"
	"strings"
	"testing"
)

func TestEncodeBGRAToJPEGDataURL(t *testing.T) {
	srcW, srcH := 1920, 1080
	buf := make([]byte, srcW*srcH*4)
	for i := 0; i < len(buf); i += 4 {
		buf[i+0] = 20  // B
		buf[i+1] = 85  // G
		buf[i+2] = 255 // R
		buf[i+3] = 255 // A
	}
	dataURL, w, h, err := encodeBGRAToJPEGDataURL(buf, srcW, srcH)
	if err != nil {
		t.Fatalf("encodeBGRAToJPEGDataURL failed: %v", err)
	}
	if !strings.HasPrefix(dataURL, "data:image/jpeg;base64,") {
		t.Fatalf("unexpected prefix: %.30s", dataURL)
	}
	if w != 1280 || h != 720 {
		t.Fatalf("expected 1280x720 downscale, got %dx%d", w, h)
	}
	t.Logf("Encoded JPEG frame: %dx%d (%d bytes base64)", w, h, len(dataURL))
}

func TestExecuteSafeCommandAllowlist(t *testing.T) {
	ok, out := ExecuteSafeCommand(context.Background(), "list_desktop_folders")
	if !ok || !strings.Contains(out, "EXPLORACIÓN SOLO-LECTURA") {
		t.Fatalf("list_desktop_folders failed: ok=%v out=%s", ok, out)
	}
	okBad, _ := ExecuteSafeCommand(context.Background(), "rm -rf /")
	if okBad {
		t.Fatalf("expected non-allowlisted command to be rejected")
	}
}

func TestRunPCHealthAudit(t *testing.T) {
	ok, raw := RunPCHealthAudit(context.Background())
	if !ok || !strings.Contains(raw, `"score":`) {
		t.Fatalf("RunPCHealthAudit failed: ok=%v raw=%s", ok, raw)
	}
	t.Logf("Live PC Health Audit JSON: %s", raw)
}
