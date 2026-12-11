import crypto from "node:crypto";

export type RemoteCommandId =
  | "capture_screen"
  | "list_desktop_folders"
  | "check_onedrive_paths"
  | "check_defender"
  | "check_disk_health"
  | "check_vss_status"
  | "list_startup_apps"
  | "check_network_tcp"
  | "clean_temp_files"
  | "defender_quick_scan"
  | "check_dism_health"
  | "list_installed_apps"
  | "support_cmd";

export interface RemoteCommandSpec {
  id: RemoteCommandId;
  label: string;
  description: string;
  evidenceCategory: string;
  requiresControl?: boolean;
}

export const REMOTE_COMMANDS: Record<RemoteCommandId, RemoteCommandSpec> = {
  capture_screen: {
    id: "capture_screen",
    label: "Capturar Pantalla",
    description: "Toma una vista en vivo del escritorio del cliente.",
    evidenceCategory: "Pantalla Remota",
  },
  list_desktop_folders: {
    id: "list_desktop_folders",
    label: "Carpetas Escritorio / OneDrive",
    description: "Lista carpetas y conteo de archivos en Escritorio, Documentos y OneDrive.",
    evidenceCategory: "Exploración Carpetas",
  },
  check_onedrive_paths: {
    id: "check_onedrive_paths",
    label: "Rutas OneDrive KFM",
    description: "Detecta si OneDrive redirigió el Escritorio o Documentos.",
    evidenceCategory: "Rutas OneDrive KFM",
  },
  check_defender: {
    id: "check_defender",
    label: "Estado Microsoft Defender",
    description: "Verifica antivirus activo, protección en tiempo real y exclusiones.",
    evidenceCategory: "Microsoft Defender",
  },
  check_disk_health: {
    id: "check_disk_health",
    label: "Espacio Disco C:",
    description: "Comprueba espacio libre para proteger sectores antes de recuperar datos.",
    evidenceCategory: "Salud Disco C:",
  },
  check_vss_status: {
    id: "check_vss_status",
    label: "Copias de Seguridad (VSS)",
    description: "Lista puntos de restauración / Shadow Copies disponibles.",
    evidenceCategory: "Instantáneas VSS",
  },
  list_startup_apps: {
    id: "list_startup_apps",
    label: "Programas de Inicio",
    description: "Revisa aplicaciones que arrancan automáticamente con Windows.",
    evidenceCategory: "Inicio Windows (HKCU/Run)",
  },
  check_network_tcp: {
    id: "check_network_tcp",
    label: "Conexiones de Red TCP",
    description: "Lista conexiones establecidas en el equipo del cliente.",
    evidenceCategory: "Conexiones TCP Remotas",
  },
  clean_temp_files: {
    id: "clean_temp_files",
    label: "Limpiar Temporales (%TEMP%)",
    description: "Limpia archivos temporales seguros sin tocar documentos del usuario.",
    evidenceCategory: "Limpieza Temporales",
    requiresControl: true,
  },
  defender_quick_scan: {
    id: "defender_quick_scan",
    label: "Actualizar y Escanear Defender",
    description: "Actualiza firmas de Microsoft Defender y ejecuta escaneo rápido.",
    evidenceCategory: "Escaneo Microsoft Defender",
    requiresControl: true,
  },
  check_dism_health: {
    id: "check_dism_health",
    label: "Salud del Sistema (DISM)",
    description: "Verifica integridad de la imagen de Windows (CheckHealth).",
    evidenceCategory: "Salud Windows (DISM)",
  },
  list_installed_apps: {
    id: "list_installed_apps",
    label: "Programas Instalados",
    description: "Lista programas instalados en el equipo para revisar software no deseado.",
    evidenceCategory: "Inventario de Programas",
  },
  support_cmd: {
    id: "support_cmd",
    label: "Consola Transparente",
    description: "Ejecuta un comando de soporte visible en vivo en la pantalla del cliente.",
    evidenceCategory: "Acción de Soporte Transparente",
    requiresControl: true,
  },
};

export interface BridgeJob {
  id: string;
  command: RemoteCommandId;
  args?: string;
  label: string;
  status: "pending" | "running" | "done" | "error";
  createdAt: string;
  completedAt?: string;
  output?: string;
}

export interface InputEvent {
  id: string;
  type: "click" | "dblclick" | "rclick" | "move" | "scroll" | "text" | "key";
  x?: number; // normalized 0..1
  y?: number; // normalized 0..1
  delta?: number;
  text?: string;
  key?: string;
}

export interface ScreenFrameMeta {
  width: number;
  height: number;
  capturedAt: string;
  seq: number;
}

interface BridgeSession {
  caseId: string;
  hostname: string;
  username: string;
  osVersion: string;
  screenEnabled: boolean;
  controlEnabled: boolean;
  streamActive: boolean;
  lastSeenMs: number;
  disconnected: boolean;
  latestJpeg: Buffer | null;
  latestMeta: ScreenFrameMeta | null;
  jobs: BridgeJob[];
  inputs: InputEvent[];
}

declare global {
  var __vindorBridgeHub: Map<string, BridgeSession> | undefined;
}

function getHub(): Map<string, BridgeSession> {
  if (!globalThis.__vindorBridgeHub) {
    globalThis.__vindorBridgeHub = new Map<string, BridgeSession>();
  }
  return globalThis.__vindorBridgeHub;
}

function normalizeId(caseId: string): string {
  return caseId.trim().toUpperCase();
}

function getOrCreate(caseId: string): BridgeSession {
  const key = normalizeId(caseId);
  const hub = getHub();
  let session = hub.get(key);
  if (!session) {
    session = {
      caseId: key,
      hostname: "",
      username: "",
      osVersion: "Windows",
      screenEnabled: true,
      controlEnabled: true,
      streamActive: false,
      lastSeenMs: 0,
      disconnected: false,
      latestJpeg: null,
      latestMeta: null,
      jobs: [],
      inputs: [],
    };
    hub.set(key, session);
  }
  return session;
}

export function isAllowedCommand(cmd: string): cmd is RemoteCommandId {
  return Object.prototype.hasOwnProperty.call(REMOTE_COMMANDS, cmd);
}

const BLOCKED_DESTRUCTIVE_PATTERNS = [
  /\bformat\s+[a-z]:/i,
  /\bdiskpart\b/i,
  /\bcipher\s+\/w/i,
  /\bbcdedit\b/i,
  /remove-item[^\n]*-recurse[^\n]*([a-z]:\\(\s|$|"|')|\\windows|\\users)/i,
  /\brm\s+-rf\s+\//i,
  /\bvssadmin\s+delete\s+shadows/i,
];

export function validateSupportCmd(raw: string): { ok: boolean; error?: string; cmd: string } {
  const cmd = raw.trim().slice(0, 500);
  if (!cmd) {
    return { ok: false, error: "Escribe un comando para ejecutar en el equipo del cliente.", cmd: "" };
  }
  for (const re of BLOCKED_DESTRUCTIVE_PATTERNS) {
    if (re.test(cmd)) {
      return {
        ok: false,
        error: "Bloqueado por seguridad defensiva: comando destructivo de disco/sistema no permitido.",
        cmd: "",
      };
    }
  }
  return { ok: true, cmd };
}

export function recordHeartbeat(
  caseId: string,
  info: {
    hostname?: string;
    username?: string;
    osVersion?: string;
    screenEnabled?: boolean;
    controlEnabled?: boolean;
  },
): { jobs: BridgeJob[]; inputs: InputEvent[]; streamActive: boolean } {
  const session = getOrCreate(caseId);
  session.hostname = info.hostname || session.hostname || "PC-CLIENTE";
  session.username = info.username || session.username || "Usuario";
  session.osVersion = info.osVersion || session.osVersion || "Windows";
  if (typeof info.screenEnabled === "boolean") {
    session.screenEnabled = info.screenEnabled;
    if (!info.screenEnabled) {
      session.latestJpeg = null;
      session.latestMeta = null;
    }
  }
  if (typeof info.controlEnabled === "boolean") {
    session.controlEnabled = info.controlEnabled;
  }
  session.lastSeenMs = Date.now();
  session.disconnected = false;

  const pending = session.jobs.filter((j) => j.status === "pending");
  for (const job of pending) {
    job.status = "running";
  }

  // Drain queued mouse/keyboard events for immediate execution
  const inputs = session.controlEnabled ? session.inputs.splice(0, 20) : [];
  if (!session.controlEnabled) {
    session.inputs = [];
  }

  return {
    jobs: pending,
    inputs,
    streamActive: session.streamActive && session.screenEnabled,
  };
}

export function setStreamActive(caseId: string, active: boolean): void {
  const session = getOrCreate(caseId);
  session.streamActive = active;
}

export function enqueueInput(caseId: string, ev: Omit<InputEvent, "id">): InputEvent {
  const session = getOrCreate(caseId);
  const full: InputEvent = {
    id: `INP-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
    ...ev,
  };
  session.inputs.push(full);
  if (session.inputs.length > 30) {
    session.inputs = session.inputs.slice(-30);
  }
  return full;
}

export function enqueueJob(caseId: string, command: RemoteCommandId, args?: string): BridgeJob {
  const session = getOrCreate(caseId);
  const spec = REMOTE_COMMANDS[command];
  const job: BridgeJob = {
    id: `JOB-${crypto.randomBytes(3).toString("hex").toUpperCase()}`,
    command,
    args,
    label: command === "support_cmd" && args ? `Consola: ${args.slice(0, 42)}` : spec.label,
    status: "pending",
    createdAt: new Date().toISOString(),
  };
  session.jobs.unshift(job);
  if (session.jobs.length > 30) {
    session.jobs = session.jobs.slice(0, 30);
  }
  return job;
}

export function completeJob(
  caseId: string,
  jobId: string,
  ok: boolean,
  output: string,
): BridgeJob | null {
  const session = getOrCreate(caseId);
  session.lastSeenMs = Date.now();
  const job = session.jobs.find((j) => j.id === jobId);
  if (!job) return null;
  job.status = ok ? "done" : "error";
  job.completedAt = new Date().toISOString();
  job.output = output.slice(0, 8000);
  return job;
}

export function saveScreenFrame(
  caseId: string,
  jpegBuffer: Buffer,
  width: number,
  height: number,
): ScreenFrameMeta {
  const session = getOrCreate(caseId);
  session.lastSeenMs = Date.now();
  session.disconnected = false;
  const nextSeq = (session.latestMeta?.seq || 0) + 1;
  const meta: ScreenFrameMeta = {
    width,
    height,
    capturedAt: new Date().toISOString(),
    seq: nextSeq,
  };
  session.latestJpeg = jpegBuffer;
  session.latestMeta = meta;
  return meta;
}

export function getLatestScreenBuffer(caseId: string): { buf: Buffer; meta: ScreenFrameMeta } | null {
  const session = getHub().get(normalizeId(caseId));
  if (!session || session.disconnected || !session.latestJpeg || !session.latestMeta) {
    return null;
  }
  return { buf: session.latestJpeg, meta: session.latestMeta };
}

export function disconnectBridge(caseId: string): void {
  const key = normalizeId(caseId);
  const session = getHub().get(key);
  if (!session) return;
  session.disconnected = true;
  session.streamActive = false;
  session.latestJpeg = null;
  session.latestMeta = null;
  session.inputs = [];
  session.lastSeenMs = 0;
}

export function getLiveBridgeMap(): Record<string, { connected: boolean; hostname: string; controlEnabled: boolean }> {
  const result: Record<string, { connected: boolean; hostname: string; controlEnabled: boolean }> = {};
  const now = Date.now();
  for (const [key, session] of getHub().entries()) {
    const connected = !session.disconnected && session.lastSeenMs > 0 && now - session.lastSeenMs <= 12000;
    if (connected) {
      result[key] = {
        connected: true,
        hostname: session.hostname,
        controlEnabled: session.controlEnabled,
      };
    }
  }
  return result;
}

export function getBridgeSnapshot(caseId: string) {
  const key = normalizeId(caseId);
  const session = getHub().get(key);
  if (!session) {
    return {
      connected: false,
      lastSeenSecondsAgo: null as number | null,
      hostname: "",
      username: "",
      osVersion: "",
      screenEnabled: false,
      controlEnabled: false,
      streamActive: false,
      latestMeta: null as ScreenFrameMeta | null,
      jobs: [] as BridgeJob[],
    };
  }
  const deltaSec =
    session.lastSeenMs > 0 ? Math.max(0, Math.round((Date.now() - session.lastSeenMs) / 1000)) : null;
  const connected = !session.disconnected && deltaSec !== null && deltaSec <= 12;
  return {
    connected,
    lastSeenSecondsAgo: deltaSec,
    hostname: session.hostname,
    username: session.username,
    osVersion: session.osVersion,
    screenEnabled: session.screenEnabled,
    controlEnabled: session.controlEnabled,
    streamActive: session.streamActive,
    latestMeta: session.latestMeta,
    jobs: session.jobs.slice(0, 15),
  };
}
