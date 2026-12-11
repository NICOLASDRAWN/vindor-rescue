import fs from "node:fs/promises";
import path from "node:path";
import type { RescueCase } from "./types";

const DATA_FILE = path.join(process.cwd(), "data", "cases.json");
const memoryFallback = new Map<string, RescueCase>();

export const DEMO_CASE: RescueCase = {
  id: "VR-2026-DEMO",
  createdAt: "2026-12-09T20:35:00.000Z",
  updatedAt: "2026-12-09T22:18:00.000Z",
  clientAlias: "Caso de Demostración Anonimizado (Windows 11)",
  category: "missing_files",
  categoryLabel: "Carpetas o archivos desaparecidos",
  os: "windows_11_10",
  userNotes:
    "Desaparecieron las carpetas del escritorio con documentos de trabajo y estudio. Necesito confirmar si fue un virus y recuperar mis archivos.",
  severity: "URGENTE",
  recoveryOutlook:
    "Rescate completado: se recuperaron 152 archivos íntegros (293,13 MB) y 9 documentos personales clave, descartando malware o intrusiones.",
  doNotDo: [
    "No instalar programas de recuperación sobre el disco C:.",
    "No copiar archivos pesados mientras se analizan instantáneas VSS.",
    "No borrar registros de OneDrive antes de auditar el motivo de la eliminación.",
  ],
  immediateSteps: [
    "Triaje defensivo de solo lectura (Defender, procesos firmados, persistencia y logs remotos).",
    "Captura pasiva de tráfico de red (5,934 tramas analizadas con Wireshark/tshark).",
    "Restauración directa desde Volume Shadow Copy + reconstrucción de documentos y cierre Cero Huella.",
  ],
  aiSummary:
    "Veredicto final: equipo limpio de malware e intrusiones. La pérdida de carpetas fue causada por sincronización de OneDrive Known Folder Move. Se restauró la estructura completa al disco local, se corrigió el origen del problema y se verificó 0 exposición dirigida en Dark Web.",
  aiEngine: "forensic-rules",
  phases: [
    {
      index: 1,
      code: "TRIAJE",
      title: "Intake IA y Primeros Auxilios",
      summary: "Clasificación inmediata y bloqueo de acciones destructivas.",
      status: "completed",
      completedAt: "2026-12-09T20:36:00.000Z",
    },
    {
      index: 2,
      code: "SISTEMA",
      title: "Auditoría Defensiva del Equipo",
      summary: "Defender FullScan limpio (0 amenazas), 0 procesos sin firma, logs TeamViewer/AnyDesk sin intrusos.",
      status: "completed",
      completedAt: "2026-12-09T20:51:00.000Z",
    },
    {
      index: 3,
      code: "RED",
      title: "Captura y Análisis de Tráfico",
      summary: "5,934 paquetes inspeccionados con tshark: 0 tráfico HTTP plano, 0 DNS maliciosos, 0 C2.",
      status: "completed",
      completedAt: "2026-12-09T21:20:00.000Z",
    },
    {
      index: 4,
      code: "RESCATE",
      title: "Recuperación de Archivos y OSINT",
      summary: "152 archivos (293,13 MB) + 9 documentos personales restaurados; 0 brechas dirigidas en 16 motores OSINT.",
      status: "completed",
      completedAt: "2026-12-09T21:56:00.000Z",
    },
    {
      index: 5,
      code: "CERO-HUELLA",
      title: "Cierre Cero Huella y Reporte PDF",
      summary: "16 archivos temporales, túnel, SSH y llaves removidos completamente del equipo.",
      status: "completed",
      completedAt: "2026-12-09T22:18:00.000Z",
    },
  ],
  evidence: [
    {
      id: "FAC-01",
      category: "Antivirus & Malware",
      verdict: "clean",
      detail: "Microsoft Defender FullScan completado: 0 amenazas detectadas y 0 exclusiones maliciosas.",
    },
    {
      id: "FAC-02",
      category: "Accesos Remotos",
      verdict: "clean",
      detail: "Logs de AnyDesk (0 sesiones) y TeamViewer (solo soporte autorizado); RDP restringido a local.",
    },
    {
      id: "FAC-03",
      category: "Tráfico de Red (Wireshark)",
      verdict: "clean",
      detail: "5,934 tramas capturadas en modo pasivo sin evidencia de exfiltración ni servidores C2.",
    },
    {
      id: "FAC-04",
      category: "Recuperación de Datos",
      verdict: "remediated",
      detail: "152 archivos restaurados desde ShadowCopy1 + 9 documentos personales organizados en Escritorio local.",
    },
    {
      id: "FAC-05",
      category: "Dark Web & Brechas",
      verdict: "clean",
      detail: "Verificación en XposedOrNot y 16 motores OSINT: 0 filtraciones dirigidas para los correos evaluados.",
    },
    {
      id: "FAC-06",
      category: "Configuración Adicional",
      verdict: "attention",
      detail: "Se detectó tarea de activación KMS no oficial (riesgo bajo de configuración); documentada con guía de remediación.",
    },
  ],
  zeroTraceCertificate: {
    status: "issued",
    sha256: "e7c4a92f10d8b6c391a45f08b72d9104c51e882a6f4d3b09e12a7c64d89f31b2",
    issuedAt: "2026-12-09T22:18:00.000Z",
    removedArtifactsCount: 16,
  },
  whatsappUrl:
    "https://wa.me/573150135016?text=Hola%20Vindor%20Rescue%2C%20vi%20el%20caso%20demo%20y%20necesito%20ayuda%20con%20mi%20equipo.",
};

async function readStore(): Promise<Record<string, RescueCase>> {
  try {
    const raw = await fs.readFile(DATA_FILE, "utf8");
    return JSON.parse(raw) as Record<string, RescueCase>;
  } catch {
    return {};
  }
}

export async function saveCase(item: RescueCase): Promise<void> {
  memoryFallback.set(item.id, item);
  try {
    await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
    const existing = await readStore();
    try {
      const prevRaw = await fs.readFile(DATA_FILE, "utf8");
      await fs.writeFile(`${DATA_FILE}.bak.1`, prevRaw, "utf8");
    } catch {
      // Primer guardado
    }
    existing[item.id] = item;
    await fs.writeFile(DATA_FILE, JSON.stringify(existing, null, 2), "utf8");
  } catch {
    // En hosting serverless de solo lectura (Vercel Free), mantiene el caso en memoria de instancia
  }
}

export async function getCaseById(id: string): Promise<RescueCase | null> {
  const cleanId = id.trim().toUpperCase();
  if (cleanId === DEMO_CASE.id) return DEMO_CASE;
  const mem = memoryFallback.get(cleanId);
  if (mem) return mem;
  const store = await readStore();
  return store[cleanId] ?? null;
}

export async function listAllCases(): Promise<RescueCase[]> {
  const store = await readStore();
  const merged = new Map<string, RescueCase>();
  merged.set(DEMO_CASE.id, DEMO_CASE);
  for (const [k, v] of Object.entries(store)) merged.set(k, v);
  for (const [k, v] of memoryFallback.entries()) merged.set(k, v);
  return Array.from(merged.values()).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
}
