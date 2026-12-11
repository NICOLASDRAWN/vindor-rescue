# VINDOR RESCUE — Agente Efímero Transparente (`vindor-agent.exe`)

Binario único en **Go** que elimina por completo la instalación manual de Tailscale MSI y OpenSSH (`DISM`) en el PC del cliente:

- **Cero instalación permanente:** corre en memoria con [`tailscale.com/tsnet`](https://pkg.go.dev/tailscale.com/tsnet) (`Ephemeral: true`) + servidor SSH embebido autenticado **solo por llave pública Ed25519**.
- **Consentimiento explícito obligatorio:** el propietario del equipo debe escribir `AUTORIZO` antes de ejecutar cualquier diagnóstico o abrir el túnel, ve en vivo cada comando en su pantalla y puede presionar `Ctrl+C` en cualquier segundo.
- **Triaje paralelo (4 workers + Disk Guard):** recolecta Defender, VSS, tareas no-Microsoft y conexiones TCP en paralelo y sube el reporte automáticamente a `/api/cases/<CASE_ID>`.
- **Cierre Cero Huella atómico:** borra la carpeta efímera al salir y genera sello criptográfico SHA-256.

## Compilar en Windows

```powershell
go mod tidy
go test ./...
go build -trimpath -ldflags="-s -w" -o bin/vindor-agent.exe ./cmd/vindor-agent
```

## Uso

### 1) Modo Solo-Lectura (Triaje + subida automática al Portal)
```powershell
.\bin\vindor-agent.exe --case VR-2026-2574 --triage-only --portal http://100.66.7.20:3010
```

### 2) Modo Soporte Remoto Completo (Triaje + Túnel `tsnet` + SSH efímero)
```powershell
.\bin\vindor-agent.exe `
  --case VR-2026-2574 `
  --authkey "tskey-auth-EFIMERA-UN-SOLO-USO" `
  --pubkey "ssh-ed25519 AAAA... tu_llave_operador" `
  --portal http://100.66.7.20:3010 `
  --ttl 60
```
