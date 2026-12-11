package tunnel

import (
	"bytes"
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"fmt"
	"io"
	"log"
	"net"
	"os/exec"
	"runtime"
	"strings"

	"golang.org/x/crypto/ssh"
	"tailscale.com/tsnet"
)

// Config holds parameters for the transparent, user-consented ephemeral tsnet + SSH support tunnel.
type Config struct {
	CaseID            string
	Hostname          string
	AuthKey           string
	StateDir          string
	OperatorPublicKey string
	UploadBaseURL     string
	Logger            *log.Logger
}

// Session represents a running ephemeral tsnet support tunnel that leaves zero OS services behind.
type Session struct {
	server   *tsnet.Server
	listener net.Listener
	logger   *log.Logger
	tailIP   string
}

// TailIP returns the ephemeral Tailscale IP assigned to this session.
func (s *Session) TailIP() string {
	return s.tailIP
}

// Close shuts down the listener and tsnet node cleanly in memory.
func (s *Session) Close() error {
	if s.listener != nil {
		_ = s.listener.Close()
	}
	if s.server != nil {
		return s.server.Close()
	}
	return nil
}

// Start creates an ephemeral Tailscale tsnet node and an embedded SSH server authenticated strictly
// via the operator's Ed25519 public key. Every command executed is logged visibly to the client console.
func Start(ctx context.Context, cfg Config) (*Session, error) {
	if cfg.AuthKey == "" {
		return nil, fmt.Errorf("missing ephemeral Tailscale authkey (--authkey or VINDOR_TS_AUTHKEY)")
	}
	if strings.TrimSpace(cfg.OperatorPublicKey) == "" {
		return nil, fmt.Errorf("missing operator SSH public key (--pubkey or VINDOR_OPERATOR_PUBKEY)")
	}

	authorizedKey, _, _, _, err := ssh.ParseAuthorizedKey([]byte(cfg.OperatorPublicKey))
	if err != nil {
		return nil, fmt.Errorf("invalid operator SSH public key: %w", err)
	}

	_, hostPriv, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		return nil, fmt.Errorf("failed generating ephemeral SSH host key: %w", err)
	}
	hostSigner, err := ssh.NewSignerFromKey(hostPriv)
	if err != nil {
		return nil, fmt.Errorf("failed creating SSH signer: %w", err)
	}

	sshCfg := &ssh.ServerConfig{
		PublicKeyCallback: func(conn ssh.ConnMetadata, key ssh.PublicKey) (*ssh.Permissions, error) {
			if bytes.Equal(key.Marshal(), authorizedKey.Marshal()) {
				return &ssh.Permissions{
					Extensions: map[string]string{"operator": conn.User()},
				}, nil
			}
			cfg.Logger.Printf("[SEGURIDAD] Intento de llave SSH no autorizada rechazado (%s)", conn.RemoteAddr())
			return nil, fmt.Errorf("unauthorized SSH public key")
		},
	}
	sshCfg.AddHostKey(hostSigner)

	nodeName := sanitizeHostname(cfg.Hostname)
	ts := &tsnet.Server{
		Hostname:  nodeName,
		Dir:       cfg.StateDir,
		AuthKey:   cfg.AuthKey,
		Ephemeral: true,
		Logf:      func(string, ...any) {}, // Keep client console clean and readable
	}

	status, err := ts.Up(ctx)
	if err != nil {
		_ = ts.Close()
		return nil, fmt.Errorf("tsnet failed to connect: %w", err)
	}

	tailIP := ""
	if len(status.TailscaleIPs) > 0 {
		tailIP = status.TailscaleIPs[0].String()
	}

	ln, err := ts.Listen("tcp", ":22")
	if err != nil {
		_ = ts.Close()
		return nil, fmt.Errorf("tsnet listen :22 failed: %w", err)
	}

	sess := &Session{
		server:   ts,
		listener: ln,
		logger:   cfg.Logger,
		tailIP:   tailIP,
	}

	go sess.acceptLoop(ctx, sshCfg)
	return sess, nil
}

func (s *Session) acceptLoop(ctx context.Context, sshCfg *ssh.ServerConfig) {
	for {
		conn, err := s.listener.Accept()
		if err != nil {
			select {
			case <-ctx.Done():
				return
			default:
				return
			}
		}
		go s.handleConn(ctx, conn, sshCfg)
	}
}

func (s *Session) handleConn(ctx context.Context, rawConn net.Conn, sshCfg *ssh.ServerConfig) {
	defer rawConn.Close()
	serverConn, chans, reqs, err := ssh.NewServerConn(rawConn, sshCfg)
	if err != nil {
		return
	}
	defer serverConn.Close()
	s.logger.Printf("[CONEXIÓN AUTORIZADA] Operador conectado desde %s (usuario: %s)", serverConn.RemoteAddr(), serverConn.User())

	go ssh.DiscardRequests(reqs)

	for newCh := range chans {
		if newCh.ChannelType() != "session" {
			_ = newCh.Reject(ssh.UnknownChannelType, "only session channels are supported")
			continue
		}
		ch, chReqs, err := newCh.Accept()
		if err != nil {
			continue
		}
		go s.handleSessionChannel(ctx, ch, chReqs)
	}
}

func (s *Session) handleSessionChannel(ctx context.Context, ch ssh.Channel, reqs <-chan *ssh.Request) {
	defer ch.Close()
	for req := range reqs {
		switch req.Type {
		case "exec":
			var payload struct{ Command string }
			if err := ssh.Unmarshal(req.Payload, &payload); err != nil {
				_ = req.Reply(false, nil)
				return
			}
			_ = req.Reply(true, nil)
			// Full client transparency: print every executed command live in the client's window
			s.logger.Printf("[AUDITORÍA EN VIVO] Ejecutando comando autorizado: %s", payload.Command)

			exitCode := runExecCommand(ctx, payload.Command, ch)
			_, _ = ch.SendRequest("exit-status", false, ssh.Marshal(struct{ Status uint32 }{Status: uint32(exitCode)}))
			return
		default:
			if req.WantReply {
				_ = req.Reply(false, nil)
			}
		}
	}
}

func runExecCommand(ctx context.Context, command string, ch ssh.Channel) int {
	var cmd *exec.Cmd
	if runtime.GOOS == "windows" {
		cmd = exec.CommandContext(ctx, "powershell.exe", "-NoProfile", "-NonInteractive", "-Command", command)
	} else {
		cmd = exec.CommandContext(ctx, "/bin/sh", "-c", command)
	}
	cmd.Stdout = ch
	cmd.Stderr = ch.Stderr()
	cmd.Stdin = io.NopCloser(strings.NewReader(""))
	if err := cmd.Run(); err != nil {
		if ee, ok := err.(*exec.ExitError); ok {
			return ee.ExitCode()
		}
		return 1
	}
	return 0
}

func sanitizeHostname(raw string) string {
	s := strings.ToLower(strings.TrimSpace(raw))
	var out strings.Builder
	for _, r := range s {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') || r == '-' {
			out.WriteRune(r)
		} else {
			out.WriteRune('-')
		}
	}
	res := strings.Trim(out.String(), "-")
	if res == "" {
		return "vindor-rescue-session"
	}
	if len(res) > 40 {
		res = res[:40]
	}
	return res
}
