import crypto from "node:crypto";

export type RemoteCommandId =
  | "capture_screen"
  | "list_desktop_folders"
  | "check_onedrive_paths"
  | "check_defender"
  | "check_disk_health"
  | "check_vss_status"
  | "list_startup_apps"
  | "check_network_tcp";

export interface RemoteCommandSpec {
  id: RemoteCommandId;
  label: string;
  description: string;
  evidenceCategory: string;
}

export const REMOTE_COMMANDS: Record<RemoteCommandId, RemoteCommandSpec> = {
  capture_screen: {
    id: "capture_screen",
    label: "Capturar Pantalla",
    description: "Toma una vista en vivo del escritorio del cliente (solo lectura).",
    evidenceCategory: "Pantalla Remota",
  },
  list_desktop_folders: {
    id: "list_desktop_folders",
    label: "Carpetas Escritorio / OneDrive",
    description: "Lista las carpetas en Escritorio, Documentos y OneDrive sin tocar archivos.",
    evidenceCategory: "Exploración Carpetas (Solo-Lectura)",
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
    label: "Salud y Espacio Disco C:",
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
};

export interface BridgeJob {
  id: string;
  command: RemoteCommandId;
  label: string;
  status: "pending" | "running" | "done" | "error";
  createdAt: string;
  completedAt?: string;
  output?: string;
}

export interface ScreenFrame {
  dataUrl: string;
  width: number;
  height: number;
  capturedAt: string;
}

interface BridgeSession {
  caseId: string;
  hostname: string;
  username: string;
  osVersion: string;
  screenEnabled: boolean;
  lastSeenMs: number;
  disconnected: boolean;
  latestScreen: ScreenFrame | null;
  jobs: BridgeJob[];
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
      lastSeenMs: 0,
      disconnected: false,
      latestScreen: null,
      jobs: [],
    };
    hub.set(key, session);
  }
  return session;
}

export function isAllowedCommand(cmd: string): cmd is RemoteCommandId {
  return Object.prototype.hasOwnProperty.call(REMOTE_COMMANDS, cmd);
}

export function recordHeartbeat(
  caseId: string,
  info: { hostname?: string; username?: string; osVersion?: string; screenEnabled?: boolean },
): BridgeJob[] {
  const session = getOrCreate(caseId);
  session.hostname = info.hostname || session.hostname || "PC-CLIENTE";
  session.username = info.username || session.username || "Usuario";
  session.osVersion = info.osVersion || session.osVersion || "Windows";
  if (typeof info.screenEnabled === "boolean") {
    session.screenEnabled = info.screenEnabled;
    if (!info.screenEnabled) {
      session.latestScreen = null;
    }
  }
  session.lastSeenMs = Date.now();
  session.disconnected = false;

  const pending = session.jobs.filter((j) => j.status === "pending");
  for (const job of pending) {
    job.status = "running";
  }
  return pending;
}

export function enqueueJob(caseId: string, command: RemoteCommandId): BridgeJob {
  const session = getOrCreate(caseId);
  const spec = REMOTE_COMMANDS[command];
  const job: BridgeJob = {
    id: `JOB-${crypto.randomBytes(3).toString("hex").toUpperCase()}`,
    command,
    label: spec.label,
    status: "pending",
    createdAt: new Date().toISOString(),
  };
  session.jobs.unshift(job);
  if (session.jobs.length > 25) {
    session.jobs = session.jobs.slice(0, 25);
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
  job.output = output.slice(0, 6000);
  return job;
}

export function saveScreenFrame(
  caseId: string,
  dataUrl: string,
  width: number,
  height: number,
): ScreenFrame {
  const session = getOrCreate(caseId);
  session.lastSeenMs = Date.now();
  session.disconnected = false;
  const frame: ScreenFrame = {
    dataUrl,
    width,
    height,
    capturedAt: new Date().toISOString(),
  };
  session.latestScreen = frame;
  return frame;
}

export function disconnectBridge(caseId: string): void {
  const key = normalizeId(caseId);
  const session = getHub().get(key);
  if (!session) return;
  session.disconnected = true;
  session.latestScreen = null;
  session.lastSeenMs = 0;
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
      latestScreen: null as ScreenFrame | null,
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
    latestScreen: session.latestScreen,
    jobs: session.jobs.slice(0, 15),
  };
}
