import crypto from "node:crypto";
import type {
  CasePhase,
  EmergencyCategory,
  OperatingSystem,
  RescueCase,
  TriageRequest,
} from "./types";

const WHATSAPP_NUMBER = "573150135016";

interface CategoryPlaybook {
  label: string;
  severity: "ALTA" | "MEDIA" | "URGENTE";
  recoveryOutlook: string;
  doNotDo: string[];
  immediateSteps: string[];
  defaultSummary: string;
}

const PLAYBOOKS: Record<EmergencyCategory, CategoryPlaybook> = {
  missing_files: {
    label: "Carpetas o archivos desaparecidos",
    severity: "URGENTE",
    recoveryOutlook:
      "Alta (75–95%) si se actúa antes de sobreescribir el disco: revisamos primero OneDrive/Drive, Volume Shadow Copies (VSS), Papelera y copias locales antes de carving profundo.",
    doNotDo: [
      "NO instales programas gratis de recuperación en el mismo disco C: (pueden sobreescribir los sectores de tus archivos).",
      "NO copies fotos, videos ni descargas pesadas hasta terminar el rescate.",
      "NO desinstales ni cierres sesión en OneDrive/Google Drive sin auditar primero los logs de sincronización.",
    ],
    immediateSteps: [
      "Deja el equipo encendido sin mover ni crear archivos grandes en el Escritorio o Documentos.",
      "Verifica si tenías OneDrive o Google Drive activo en la barra inferior.",
      "Abre tu sesión de soporte con el código de caso para ejecutar triaje solo-lectura de VSS, OneDrive y NTFS.",
    ],
    defaultSummary:
      "Prioridad en disponibilidad de datos: en equipos Windows 11 modernos con SSD NVMe, la causa más frecuente es sincronización de carpetas en nube (OneDrive KFM) o movimiento silencioso de perfil, recuperable íntegro mediante instantáneas VSS y respaldos locales.",
  },
  suspected_intrusion: {
    label: "Sospecha de hackeo o acceso remoto ajeno",
    severity: "URGENTE",
    recoveryOutlook:
      "Contención inmediata: auditamos sesiones de TeamViewer/AnyDesk/RDP, procesos sin firma, tareas programadas y tráfico de red con Wireshark/tshark.",
    doNotDo: [
      "NO ingreses contraseñas bancarias ni de correo desde el computador sospechoso.",
      "NO formatees todavía si necesitas evidencia de qué ocurrió o rescatar archivos antes.",
      "NO aceptes ventanas emergentes de soporte remoto que no hayas solicitado tú.",
    ],
    immediateSteps: [
      "Si ves el cursor moviéndose solo, desconecta el Wi-Fi o cable de red de inmediato.",
      "Desde tu celular (en datos móviles), revisa la actividad de sesiones en tu cuenta de Google/Microsoft.",
      "Inicia el triaje forense para revisar persistencia, tráfico saliente y exposición de credenciales.",
    ],
    defaultSummary:
      "Prioridad en contención y verificación de integridad: aislamos si existe acceso remoto no autorizado, malware residente o tráfico C2 mediante auditoría de procesos firmados, persistencia de Windows y captura pasiva de red.",
  },
  phishing_accounts: {
    label: "Phishing, correo sospechoso o cuentas comprometidas",
    severity: "ALTA",
    recoveryOutlook:
      "Mitigación rápida: verificamos brechas públicas, exposición en Dark Web (OSINT) y cerramos sesiones activas con rotación segura de contraseñas y 2FA.",
    doNotDo: [
      "NO vuelvas a hacer clic en enlaces ni descargues adjuntos del mensaje sospechoso.",
      "NO reutilices una variación parecida de tu contraseña anterior (ej. cambiar solo el número final).",
      "NO compartas códigos SMS o de autenticación con nadie, aunque digan ser soporte oficial.",
    ],
    immediateSteps: [
      "Cierra todas las sesiones abiertas desde la configuración de seguridad de tu cuenta principal.",
      "Activa verificación en dos pasos (2FA) con app autenticadora, evitando depender solo de SMS.",
      "Ejecuta el chequeo de brechas y exposición de correos incluido en tu caso Vindor Rescue.",
    ],
    defaultSummary:
      "Prioridad en recuperación de identidad digital: validamos si hubo robo de credenciales, reglas ocultas de reenvío en el correo o aparición en filtraciones públicas/Dark Web antes de ejecutar el plan de rotación.",
  },
  slow_strange_pc: {
    label: "Equipo extraño, ventanas raras o lentitud súbita",
    severity: "MEDIA",
    recoveryOutlook:
      "Diagnóstico completo en minutos: diferenciamos entre sobrecarga legítima/actualizaciones, adware en navegadores o procesos ocultos con persistencia.",
    doNotDo: [
      "NO descargues 'limpiadores milagrosos' ni cracks de antivirus desde anuncios de búsqueda.",
      "NO desactives Microsoft Defender ni el Firewall de Windows.",
      "NO borres carpetas del sistema (`System32` / `AppData`) manualmente sin diagnóstico.",
    ],
    immediateSteps: [
      "Anota qué ventana o comportamiento exacto apareció y desde qué fecha empezó.",
      "Cierra pestañas innecesarias del navegador para liberar memoria antes del diagnóstico.",
      "Corre la auditoría en 5 fases para descartar extensiones maliciosas, tareas ocultas o consumo anómalo.",
    ],
    defaultSummary:
      "Prioridad en diagnóstico limpio: auditamos procesos sin firma digital, extensiones de Chrome/Edge, tareas programadas no-Microsoft, salud de disco y tráfico de red para devolver estabilidad sin formatear innecesariamente.",
  },
};

export function getCategoryLabel(category: EmergencyCategory): string {
  return PLAYBOOKS[category]?.label ?? "Incidente general";
}

function buildInitialPhases(): CasePhase[] {
  const now = new Date().toISOString();
  return [
    {
      index: 1,
      code: "TRIAJE",
      title: "Intake IA y Primeros Auxilios",
      summary: "Clasificación de severidad, reglas de no-sobreescritura y apertura de caso.",
      status: "completed",
      completedAt: now,
    },
    {
      index: 2,
      code: "SISTEMA",
      title: "Auditoría Defensiva del Equipo",
      summary: "Microsoft Defender, procesos firmados, persistencia y logs de acceso remoto.",
      status: "active",
    },
    {
      index: 3,
      code: "RED",
      title: "Captura y Análisis de Tráfico",
      summary: "Inspección pasiva de paquetes (pktmon + Wireshark/tshark) para descartar C2 o fugas.",
      status: "pending",
    },
    {
      index: 4,
      code: "RESCATE",
      title: "Recuperación de Archivos y OSINT",
      summary: "Rescate desde VSS / nube / respaldos + verificación de brechas y Dark Web.",
      status: "pending",
    },
    {
      index: 5,
      code: "CERO-HUELLA",
      title: "Cierre Cero Huella y Reporte PDF",
      summary: "Revocación de túnel/llaves, limpieza total de temporales y certificado SHA-256.",
      status: "pending",
    },
  ];
}

async function enrichWithFreeLocalOllama(
  playbook: CategoryPlaybook,
  os: OperatingSystem,
  notes: string,
): Promise<{ text: string; engine: "ollama-local" | "forensic-rules" }> {
  const cleanNotes = notes.trim();
  if (!cleanNotes || cleanNotes.length < 8) {
    return { text: playbook.defaultSummary, engine: "forensic-rules" };
  }

  const ollamaUrl = process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434";
  const model = process.env.VINDOR_LOCAL_MODEL || "qwen2.5:3b";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);

  try {
    const res = await fetch(`${ollamaUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        stream: false,
        options: { temperature: 0.2 },
        messages: [
          {
            role: "system",
            content:
              "Eres el analista de triaje forense de VINDOR RESCUE. Responde en español claro, tranquilo y humano en máximo 3 frases cortas (sin tecnicismos excesivos, sin prometer 100% de recuperación ni inventar datos). Explica la hipótesis más probable y el primer paso seguro.",
          },
          {
            role: "user",
            content: `Tipo de emergencia: ${playbook.label}. Sistema: ${os}. Relato del usuario: "${cleanNotes.slice(0, 400)}"`,
          },
        ],
      }),
    });
    if (!res.ok) return { text: playbook.defaultSummary, engine: "forensic-rules" };
    const data = (await res.json()) as { message?: { content?: string } };
    const content = (data.message?.content || "")
      .replace(/<think>[\s\S]*?<\/think>/gi, "")
      .trim();
    if (content.length >= 25) {
      return { text: content.slice(0, 520), engine: "ollama-local" };
    }
  } catch {
    // Fallback instantáneo y $0 cuando no hay Ollama local (ej. deploy gratuito en Vercel)
  } finally {
    clearTimeout(timer);
  }

  return { text: playbook.defaultSummary, engine: "forensic-rules" };
}

export async function generateRescueCase(req: TriageRequest): Promise<RescueCase> {
  const playbook = PLAYBOOKS[req.category] ?? PLAYBOOKS.missing_files;
  const rand = crypto.randomBytes(2).toString("hex").toUpperCase();
  const id = `VR-2026-${rand}`;
  const now = new Date().toISOString();
  const alias = (req.clientAlias || "").trim().slice(0, 48) || "Usuario Vindor";
  const notes = (req.userNotes || "").trim().slice(0, 500);

  const enriched = await enrichWithFreeLocalOllama(playbook, req.os, notes);
  const sha = crypto
    .createHash("sha256")
    .update(`${id}:${now}:${req.category}:${req.os}`)
    .digest("hex");

  const waText = encodeURIComponent(
    `Hola equipo Vindor Rescue, abrí el caso ${id} (${playbook.label} - ${req.os}).${notes ? ` Detalle: ${notes.slice(0, 140)}` : ""}`,
  );

  return {
    id,
    createdAt: now,
    updatedAt: now,
    clientAlias: alias,
    category: req.category,
    categoryLabel: playbook.label,
    os: req.os,
    userNotes: notes,
    severity: playbook.severity,
    recoveryOutlook: playbook.recoveryOutlook,
    doNotDo: playbook.doNotDo,
    immediateSteps: playbook.immediateSteps,
    aiSummary: enriched.text,
    aiEngine: enriched.engine,
    phases: buildInitialPhases(),
    evidence: [
      {
        id: "EV-01",
        category: "Triaje Inicial",
        verdict: "remediated",
        detail: `Protocolo de emergencia "${playbook.label}" activado con reglas anti-sobreescritura.`,
      },
      {
        id: "EV-02",
        category: "Auditoría Sistema & Red",
        verdict: "pending",
        detail: "En espera de autorización de sesión guiada por parte del propietario del equipo.",
      },
      {
        id: "EV-03",
        category: "OSINT & Brechas",
        verdict: "pending",
        detail: "Listo para consultar correos afectados en bases de brechas públicas y Dark Web.",
      },
    ],
    zeroTraceCertificate: {
      status: "pending",
      sha256: sha,
      removedArtifactsCount: 0,
    },
    whatsappUrl: `https://wa.me/${WHATSAPP_NUMBER}?text=${waText}`,
  };
}
