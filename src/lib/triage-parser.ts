import type { EvidenceRecord } from "./types";

export interface ParsedTriageSummary {
  hostname: string;
  defenderActive: boolean | null;
  vssCount: number;
  nonMsTasksCount: number;
  tcpEstablishedCount: number;
  evidence: EvidenceRecord[];
}

export function parseReadOnlyTriageReport(rawText: string): ParsedTriageSummary {
  const text = String(rawText || "");
  const hostMatch = text.match(/Equipo:\s*([^\s|]+)/i);
  const hostname = hostMatch?.[1]?.trim() || "Equipo Windows";

  const avListTrue = /AntivirusEnabled\s*:\s*True/i.test(text);
  const rtListTrue = /RealTimeProtectionEnabled\s*:\s*True/i.test(text);
  const avTableTrue =
    /AntivirusEnabled\s+RealTimeProtectionEnabled[\s\S]{0,160}\bTrue\s+True\b/i.test(text);
  const avExplicitFalse =
    /AntivirusEnabled\s*:\s*False/i.test(text) ||
    /RealTimeProtectionEnabled\s*:\s*False/i.test(text) ||
    /AntivirusEnabled\s+RealTimeProtectionEnabled[\s\S]{0,160}\bFalse\b/i.test(text);
  const defenderActive = avExplicitFalse
    ? false
    : avListTrue || rtListTrue || avTableTrue
      ? true
      : null;

  const vssMatches = text.match(/GLOBALROOT\\Device\\HarddiskVolumeShadowCopy\d+/gi) || [];
  const vssCount = new Set(vssMatches.map((m) => m.toLowerCase())).size;
  const vssNeedsAdmin =
    vssCount === 0 &&
    /permisos|administrador|access is denied|acceso denegado|elevated/i.test(text);

  const taskLines = text
    .split(/\r?\n/)
    .filter((l) => /^\s*\\[^\s]/.test(l) && !/\\Microsoft/i.test(l) && !/TaskPath/i.test(l));
  const nonMsTasksCount = taskLines.length;

  const tcpLines = text
    .split(/\r?\n/)
    .filter((l) => /^\s*\d{1,5}\s+[0-9a-fA-F:.]+\s+\d{1,5}\s+\d+/.test(l));
  const tcpEstablishedCount = tcpLines.length;

  const evidence: EvidenceRecord[] = [
    {
      id: "EV-DEFENDER",
      category: "Microsoft Defender",
      verdict: defenderActive === true ? "clean" : defenderActive === false ? "attention" : "pending",
      detail:
        defenderActive === true
          ? `Antivirus y protección en tiempo real activos en ${hostname}.`
          : defenderActive === false
            ? `Alerta: protección en tiempo real o antivirus reportado desactivado en ${hostname}.`
            : `No se detectó bloque de estado de Microsoft Defender en el reporte pegado.`,
    },
    {
      id: "EV-VSS",
      category: "Instantáneas VSS (Rescate)",
      verdict: vssCount > 0 ? "remediated" : "attention",
      detail:
        vssCount > 0
          ? `Se detectaron ${vssCount} punto(s) Volume Shadow Copy disponibles para restauración íntegra de archivos.`
          : vssNeedsAdmin
            ? "La consulta de Shadow Copies requiere ejecutar el agente como Administrador (clic derecho → Ejecutar como administrador) para listar instantáneas VSS."
            : "Sin instantáneas VSS visibles en el reporte; priorizar revisión de OneDrive/Drive, Papelera y respaldos locales.",
    },
    {
      id: "EV-TASKS",
      category: "Persistencia (Tareas Programadas)",
      verdict: nonMsTasksCount > 15 ? "attention" : "clean",
      detail: `Se listaron ${nonMsTasksCount} tarea(s) programadas fuera de \\Microsoft\\ para revisión defensiva.`,
    },
    {
      id: "EV-NET",
      category: "Conexiones TCP Activas",
      verdict: tcpEstablishedCount > 0 ? "clean" : "pending",
      detail: `Captura puntual registró ${tcpEstablishedCount} conexión(es) TCP establecidas al momento del triaje en ${hostname}.`,
    },
  ];

  return {
    hostname,
    defenderActive,
    vssCount,
    nonMsTasksCount,
    tcpEstablishedCount,
    evidence,
  };
}
