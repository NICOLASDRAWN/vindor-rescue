# VINDOR RESCUE — Ciberseguridad Defensiva & Rescate Documental con IA

Plataforma web de apoyo en **recuperación de archivos, auditoría defensiva de intrusiones y cierre certificable Cero Huella** para personas y profesionales. **100% gratuita para ejecutar, probar en local y desplegar en Vercel Free.**

## Stack
- **Next.js 16** (App Router + Turbopack) + **React 19**
- **Tailwind CSS v4** + **TypeScript Strict**
- **Motor IA $0:** usa **Ollama GPU local** (`qwen2.5:3b`) si está activo en `http://127.0.0.1:11434`, con respaldo forense determinista instantáneo para despliegues gratuitos sin servidor de GPU.

## Ejecución Local ($0)

```bash
npm install
npm run dev
```

Abre `http://localhost:3010`:
- Landing comercial + **Triaje Interactivo IA** (`POST /api/triage`)
- **Portal de Caso Demo real anonimizado:** `http://localhost:3010/caso/VR-2026-DEMO`
- Descarga de **Kit Solo-Lectura `.ps1`** transparente y **Exportación PDF** nativa desde el navegador.
