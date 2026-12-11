package main

import (
	"context"
	"crypto/rand"
	"embed"
	"encoding/hex"
	"encoding/json"
	"flag"
	"fmt"
	"io/fs"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
	"time"
)

//go:embed frontend/*
var frontendFS embed.FS

func main() {
	portalURL := flag.String("portal", defaultPortal(), "URL base del portal Vindor Rescue")
	noBrowser := flag.Bool("no-window", false, "No abrir ventana automáticamente (útil para pruebas)")
	flag.Parse()

	tokenBytes := make([]byte, 16)
	_, _ = rand.Read(tokenBytes)
	csrfToken := hex.EncodeToString(tokenBytes)

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	var srv *http.Server
	svc := NewRescueService(*portalURL, func() {
		go func() {
			time.Sleep(400 * time.Millisecond)
			if srv != nil {
				_ = srv.Shutdown(context.Background())
			}
			stop()
		}()
	})

	subFS, err := fs.Sub(frontendFS, "frontend")
	if err != nil {
		panic(err)
	}

	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.FS(subFS)))

	mux.HandleFunc("/local/bootstrap", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]any{
			"token":  csrfToken,
			"status": svc.GetStatus(),
		})
	})

	mux.HandleFunc("/local/status", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, svc.GetStatus())
	})

	mux.HandleFunc("/local/start", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.Header.Get("X-Vindor-Local-Token") != csrfToken {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		var req struct {
			AuthKey   string `json:"authKey"`
			PubKey    string `json:"pubKey"`
			PortalURL string `json:"portalUrl"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		writeJSON(w, http.StatusOK, svc.StartOneClickRescue(req.AuthKey, req.PubKey, req.PortalURL))
	})

	mux.HandleFunc("/local/screen-toggle", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.Header.Get("X-Vindor-Local-Token") != csrfToken {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		var req struct {
			Enabled bool `json:"enabled"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		writeJSON(w, http.StatusOK, svc.SetScreenEnabled(req.Enabled))
	})

	mux.HandleFunc("/local/control-toggle", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.Header.Get("X-Vindor-Local-Token") != csrfToken {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		var req struct {
			Enabled bool `json:"enabled"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		writeJSON(w, http.StatusOK, svc.SetControlEnabled(req.Enabled))
	})

	mux.HandleFunc("/local/zerotrace", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.Header.Get("X-Vindor-Local-Token") != csrfToken {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		writeJSON(w, http.StatusOK, svc.ZeroTraceShutdown())
	})

	mux.HandleFunc("/local/quit", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.Header.Get("X-Vindor-Local-Token") != csrfToken {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		st := svc.ZeroTraceShutdown()
		writeJSON(w, http.StatusOK, st)
		if svc.onShutdown != nil {
			svc.onShutdown()
		}
	})

	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		panic(err)
	}
	port := ln.Addr().(*net.TCPAddr).Port
	localURL := fmt.Sprintf("http://127.0.0.1:%d/", port)

	srv = &http.Server{Handler: mux}
	go func() {
		_ = srv.Serve(ln)
	}()

	if !*noBrowser {
		openAppWindow(localURL)
	}

	<-ctx.Done()
	_ = svc.ZeroTraceShutdown()
	_ = srv.Shutdown(context.Background())
}

func defaultPortal() string {
	if v := os.Getenv("VINDOR_PORTAL_URL"); v != "" {
		return v
	}
	if exe, err := os.Executable(); err == nil {
		if raw, err := os.ReadFile(filepath.Join(filepath.Dir(exe), "vindor-portal.txt")); err == nil {
			if s := strings.TrimSpace(string(raw)); len(s) > 8 {
				return s
			}
		}
	}
	return "http://localhost:3010"
}

func openAppWindow(url string) {
	if runtime.GOOS != "windows" {
		return
	}
	// Launch Microsoft Edge (WebView2 engine preinstalled on Windows 10/11) in clean frameless App Mode
	edgePaths := []string{
		filepath.Join(os.Getenv("ProgramFiles(x86)"), "Microsoft", "Edge", "Application", "msedge.exe"),
		filepath.Join(os.Getenv("ProgramFiles"), "Microsoft", "Edge", "Application", "msedge.exe"),
		filepath.Join(os.Getenv("ProgramFiles"), "Google", "Chrome", "Application", "chrome.exe"),
	}
	profileDir, _ := os.MkdirTemp("", "vindor-ui-")
	for _, p := range edgePaths {
		if _, err := os.Stat(p); err == nil {
			cmd := exec.Command(p,
				"--app="+url,
				"--window-size=490,760",
				"--user-data-dir="+profileDir,
				"--no-first-run",
				"--no-default-browser-check",
			)
			if err := cmd.Start(); err == nil {
				return
			}
		}
	}
	_ = exec.Command("rundll32.exe", "url.dll,FileProtocolHandler", url).Start()
}

func writeJSON(w http.ResponseWriter, code int, data any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(data)
}
