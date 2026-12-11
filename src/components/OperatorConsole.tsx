"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type MouseEvent, type WheelEvent } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Bot,
  Camera,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  Download,
  FastForward,
  FileUp,
  Gauge,
  Globe,
  Keyboard,
  Loader2,
  Maximize2,
  Monitor,
  MousePointerClick,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  Terminal,
  Wrench,
} from "lucide-react";
import type { EvidenceRecord, RescueCase } from "@/lib/types";
import { FullscreenRemoteModal } from "./FullscreenRemoteModal";
import { PcOptimizerPanel, type PcHealthSnapshotUI } from "./PcOptimizerPanel";

type ActionKey =
  | "refresh"
  | "advance"
  | "import"
  | "evidence"
  | "osint"
  | "copilot"
  | "apply_verdict"
  | "cert"
  | null;

type WorkspaceTab = "puente" | "optimizador" | "evidencia" | "viernes" | "cierre";

interface ChatTurn {
  role: "user" | "viernes";
  text: string;
  engine?: string;
}

interface BridgeJob {
  id: string;
  command: string;
  args?: string;
  label: string;
  status: "pending" | "running" | "done" | "error";
  createdAt: string;
  completedAt?: string;
  output?: string;
}

interface BridgeSnapshot {
  connected: boolean;
  lastSeenSecondsAgo: number | null;
  hostname: string;
  username: string;
  osVersion: string;
  screenEnabled: boolean;
  controlEnabled: boolean;
  streamActive: boolean;
  latestMeta: {
    width: number;
    height: number;
    capturedAt: string;
    seq: number;
  } | null;
  healthInitial: PcHealthSnapshotUI | null;
  healthLatest: PcHealthSnapshotUI | null;
  jobs: BridgeJob[];
}

type LiveBridgeMap = Record<string, { connected: boolean; hostname: string; controlEnabled: boolean }>;

const MAINTENANCE_ACTIONS = [
  { id: "clean_temp_files", label: "Limpiar Temporales (%TEMP%)", desc: "Libera espacio basura sin tocar documentos personales." },
  { id: "defender_quick_scan", label: "Actualizar y Escanear Defender", desc: "Actualiza firmas antivirus y corre escaneo rápido." },
  { id: "check_dism_health", label: "Salud de Windows (DISM)", desc: "Verifica integridad de archivos del sistema." },
  { id: "list_installed_apps", label: "Ver Programas Instalados", desc: "Audita el software instalado en el equipo." },
] as const;

const DIAGNOSTIC_ACTIONS = [
  { id: "list_desktop_folders", label: "Carpetas Escritorio / OneDrive", desc: "Lista carpetas en Escritorio, Documentos, Descargas y OneDrive." },
  { id: "check_onedrive_paths", label: "Rutas OneDrive KFM", desc: "Detecta redirección silenciosa de carpetas a la nube." },
  { id: "check_defender", label: "Estado Microsoft Defender", desc: "Verifica protección en tiempo real y exclusiones." },
  { id: "check_disk_health", label: "Espacio Disco C:", desc: "Revisa espacio libre antes de recuperar archivos." },
  { id: "check_vss_status", label: "Copias de Seguridad (VSS)", desc: "Lista instantáneas / puntos de restauración." },
  { id: "list_startup_apps", label: "Programas de Inicio", desc: "Revisa apps que arrancan con Windows." },
  { id: "check_network_tcp", label: "Conexiones Red TCP", desc: "Lista conexiones activas del equipo remoto." },
] as const;

const SPECIAL_KEYS = [
  { id: "WIN", label: "⊞ Win" },
  { id: "WIN_R", label: "Win+R" },
  { id: "ENTER", label: "Enter" },
  { id: "BACKSPACE", label: "⌫ Borrar" },
  { id: "ESC", label: "Esc" },
  { id: "ALT_TAB", label: "Alt+Tab" },
  { id: "CTRL_C", label: "Ctrl+C" },
  { id: "CTRL_V", label: "Ctrl+V" },
  { id: "ALT_F4", label: "Alt+F4" },
] as const;

const COPILOT_SHORTCUTS = [
  {
    label: "¿Qué encontró el puente?",
    prompt: "Analiza las evidencias reales de este caso y dime qué debemos atender primero.",
  },
  {
    label: "Redactar veredicto al cliente",
    prompt: "Redacta un veredicto ejecutivo claro, humano y tranquilizador para mostrar al cliente.",
  },
  {
    label: "Plan paso a paso de rescate",
    prompt: "Dame un plan paso a paso seguro para recuperar los archivos si fue OneDrive o VSS.",
  },
];

function verdictMeta(verdict: EvidenceRecord["verdict"]) {
  switch (verdict) {
    case "clean":
      return { label: "LIMPIO", cls: "bg-[#dcfce7] text-[#166534] border-[#15803d]" };
    case "remediated":
      return { label: "RESCATADO", cls: "bg-[#0a0a0c] text-[#ccff00] border-[#0a0a0c]" };
    case "attention":
      return { label: "ATENCIÓN", cls: "bg-[#ffedd5] text-[#9a3412] border-[#ea580c]" };
    default:
      return { label: "PENDIENTE", cls: "bg-[#f4f4f5] text-[#52525b] border-[#d4d4d8]" };
  }
}

export function OperatorConsole({
  initialCases,
  initialCaseId,
}: {
  initialCases: RescueCase[];
  initialCaseId?: string;
}) {
  const [cases, setCases] = useState<RescueCase[]>(initialCases);
  const [liveBridges, setLiveBridges] = useState<LiveBridgeMap>({});
  const [searchTerm, setSearchTerm] = useState("");

  const normalizedInitial = initialCaseId?.trim().toUpperCase();
  const initialSelected =
    (normalizedInitial && initialCases.find((c) => c.id.toUpperCase() === normalizedInitial)?.id) ||
    initialCases.find((c) => c.id !== "VR-2026-DEMO")?.id ||
    initialCases[0]?.id ||
    "VR-2026-DEMO";

  const [selectedId, setSelectedId] = useState<string>(initialSelected);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("puente");
  const [busy, setBusy] = useState<ActionKey>(null);
  const [okBanner, setOkBanner] = useState("");
  const [errBanner, setErrBanner] = useState("");

  // Live Bridge + Interactive Remote Control state
  const [bridge, setBridge] = useState<BridgeSnapshot | null>(null);
  const [liveVideoOn, setLiveVideoOn] = useState(false);
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [interactiveControl, setInteractiveControl] = useState(true);
  const [frameSrc, setFrameSrc] = useState<string>("");
  const [clickPing, setClickPing] = useState<{ x: number; y: number } | null>(null);
  const [remoteText, setRemoteText] = useState("");
  const [supportCmd, setSupportCmd] = useState("");
  const [sendingCmdId, setSendingCmdId] = useState<string | null>(null);
  const clickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Evidence / Import collapsible drawers
  const [showAddEvidence, setShowAddEvidence] = useState(false);
  const [showImportTxt, setShowImportTxt] = useState(false);
  const [triageText, setTriageText] = useState("");
  const [evCategory, setEvCategory] = useState("");
  const [evVerdict, setEvVerdict] = useState<EvidenceRecord["verdict"]>("clean");
  const [evDetail, setEvDetail] = useState("");

  // Viernes AI Copilot thread
  const [copilotPrompt, setCopilotPrompt] = useState("");
  const [chatHistory, setChatHistory] = useState<ChatTurn[]>([]);

  // OSINT & Remote tsnet + Zero-trace closure
  const [osintEmail, setOsintEmail] = useState("");
  const [tsAuthKey, setTsAuthKey] = useState("");
  const [operatorPubKey, setOperatorPubKey] = useState("");
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [removedCount, setRemovedCount] = useState("12");

  const activeCase = cases.find((c) => c.id === selectedId) || cases[0];
  const isDemo = activeCase?.id === "VR-2026-DEMO";

  function flashSuccess(msg: string) {
    setOkBanner(msg);
    setTimeout(() => setOkBanner(""), 4000);
  }

  // Auto-discover newly connected PCs every 4s (no manual F5 needed!)
  useEffect(() => {
    let cancelled = false;
    async function syncList() {
      try {
        const res = await fetch("/api/cases", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as {
          ok?: boolean;
          cases?: RescueCase[];
          liveBridges?: LiveBridgeMap;
        };
        if (!cancelled && data.ok && data.cases) {
          setCases(data.cases);
          if (data.liveBridges) setLiveBridges(data.liveBridges);
        }
      } catch {
        // Ignore transient network poll error
      }
    }
    void syncList();
    const timer = setInterval(syncList, 4000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  // Poll bridge metadata + job statuses for the selected case
  useEffect(() => {
    if (!activeCase || isDemo) {
      setBridge(null);
      setFrameSrc("");
      return;
    }
    let cancelled = false;
    const caseId = activeCase.id;

    async function fetchBridge() {
      try {
        const res = await fetch(`/api/cases/${encodeURIComponent(caseId)}/bridge`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = (await res.json()) as { ok?: boolean; bridge?: BridgeSnapshot };
        if (!cancelled && data.ok && data.bridge) {
          setBridge(data.bridge);
          if (data.bridge.latestMeta) {
            const url = `/api/cases/${encodeURIComponent(caseId)}/bridge/frame?seq=${data.bridge.latestMeta.seq}`;
            setFrameSrc((prev) => (prev === url ? prev : url));
          } else {
            setFrameSrc("");
          }
        }
      } catch {
        // Ignore transient errors
      }
    }

    void fetchBridge();
    const timer = setInterval(fetchBridge, liveVideoOn ? 900 : 2200);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [activeCase?.id, isDemo, liveVideoOn]);

  // Smooth zero-flicker JPEG frame refresh loop (~6 FPS in Fullscreen / Live Video)
  useEffect(() => {
    if ((!liveVideoOn && !fullscreenOpen) || !bridge?.connected || !activeCase || isDemo) return;
    let cancelled = false;
    const caseId = activeCase.id;

    const timer = setInterval(() => {
      const nextUrl = `/api/cases/${encodeURIComponent(caseId)}/bridge/frame?t=${Date.now()}`;
      const preloader = new Image();
      preloader.onload = () => {
        if (!cancelled) setFrameSrc(nextUrl);
      };
      preloader.src = nextUrl;
    }, fullscreenOpen ? 165 : 260);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [liveVideoOn, fullscreenOpen, bridge?.connected, activeCase?.id, isDemo]);

  async function openFullscreenControl() {
    if (!activeCase || isDemo || !bridge?.connected) return;
    setFullscreenOpen(true);
    setInteractiveControl(true);
    await toggleLiveVideo(true);
  }

  function closeFullscreenControl() {
    setFullscreenOpen(false);
  }

  async function toggleLiveVideo(nextActive: boolean) {
    if (!activeCase || isDemo) return;
    setLiveVideoOn(nextActive);
    try {
      await fetch(`/api/cases/${encodeURIComponent(activeCase.id)}/bridge`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "set_stream", active: nextActive }),
      });
    } catch {
      // Ignore
    }
  }

  async function sendRemoteInput(payload: Record<string, unknown>) {
    if (!activeCase || isDemo || !bridge?.connected || !interactiveControl) return;
    if (!bridge.controlEnabled) {
      setErrBanner("El cliente bloqueó temporalmente el control remoto de mouse y teclado.");
      return;
    }
    try {
      const res = await fetch(`/api/cases/${encodeURIComponent(activeCase.id)}/bridge/input`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        if (data.error) setErrBanner(data.error);
      } else if (!liveVideoOn) {
        // Trigger a quick frame refresh right after single-click/key when continuous video is off
        setTimeout(() => {
          setFrameSrc(`/api/cases/${encodeURIComponent(activeCase.id)}/bridge/frame?t=${Date.now()}`);
        }, 550);
      }
    } catch {
      // Ignore transient input errors
    }
  }

  function getNormalizedCoords(e: MouseEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    return { x, y };
  }

  function triggerClickPing(x: number, y: number) {
    setClickPing({ x: x * 100, y: y * 100 });
    if (clickTimerRef.current) clearTimeout(clickTimerRef.current);
    clickTimerRef.current = setTimeout(() => setClickPing(null), 450);
  }

  function handleScreenClick(e: MouseEvent<HTMLDivElement>) {
    if (!interactiveControl || !bridge?.connected) return;
    const { x, y } = getNormalizedCoords(e);
    triggerClickPing(x, y);
    void sendRemoteInput({ type: "click", x, y });
  }

  function handleScreenDoubleClick(e: MouseEvent<HTMLDivElement>) {
    if (!interactiveControl || !bridge?.connected) return;
    const { x, y } = getNormalizedCoords(e);
    triggerClickPing(x, y);
    void sendRemoteInput({ type: "dblclick", x, y });
  }

  function handleScreenRightClick(e: MouseEvent<HTMLDivElement>) {
    e.preventDefault();
    if (!interactiveControl || !bridge?.connected) return;
    const { x, y } = getNormalizedCoords(e);
    triggerClickPing(x, y);
    void sendRemoteInput({ type: "rclick", x, y });
  }

  function handleScreenWheel(e: WheelEvent<HTMLDivElement>) {
    if (!interactiveControl || !bridge?.connected) return;
    const delta = e.deltaY > 0 ? -120 : 120;
    void sendRemoteInput({ type: "scroll", delta });
  }

  async function handleSendRemoteText(e: FormEvent) {
    e.preventDefault();
    const txt = remoteText;
    if (!txt) return;
    setRemoteText("");
    await sendRemoteInput({ type: "text", text: txt });
  }

  async function refreshCases(silent = false) {
    if (!silent && busy) return;
    if (!silent) {
      setBusy("refresh");
      setErrBanner("");
    }
    try {
      const res = await fetch("/api/cases", { cache: "no-store" });
      const data = (await res.json()) as {
        ok?: boolean;
        cases?: RescueCase[];
        liveBridges?: LiveBridgeMap;
      };
      if (!res.ok || !data.ok || !data.cases) {
        throw new Error("No se pudo actualizar la lista de casos.");
      }
      setCases(data.cases);
      if (data.liveBridges) setLiveBridges(data.liveBridges);
      if (!silent) flashSuccess(`Casos sincronizados (${data.cases.length} activos).`);
    } catch (err) {
      if (!silent) setErrBanner(err instanceof Error ? err.message : "Error de red.");
    } finally {
      if (!silent) setBusy(null);
    }
  }

  async function sendRemoteCommand(command: string, label: string, args?: string) {
    if (!activeCase || isDemo) return;
    setSendingCmdId(command);
    setErrBanner("");
    try {
      const res = await fetch(`/api/cases/${encodeURIComponent(activeCase.id)}/bridge`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ command, args }),
      });
      const data = (await res.json()) as { ok?: boolean; bridge?: BridgeSnapshot; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "No se pudo enviar el comando al puente.");
      }
      if (data.bridge) setBridge(data.bridge);
      if (command !== "capture_screen") {
        flashSuccess(`"${label}" enviado al equipo remoto. Resultado llegando en vivo...`);
        setTimeout(() => void refreshCases(true), 4000);
      }
    } catch (err) {
      setErrBanner(err instanceof Error ? err.message : "Error enviando comando.");
    } finally {
      setSendingCmdId(null);
    }
  }

  async function handleSupportConsoleSubmit(e: FormEvent) {
    e.preventDefault();
    const cmd = supportCmd.trim();
    if (!cmd) return;
    setSupportCmd("");
    await sendRemoteCommand("support_cmd", `Consola: ${cmd.slice(0, 32)}`, cmd);
  }

  async function patchCase(actionKey: ActionKey, payload: Record<string, unknown>, successMsg: string) {
    if (!activeCase || busy) return;
    setBusy(actionKey);
    setErrBanner("");
    setOkBanner("");
    try {
      const res = await fetch(`/api/cases/${encodeURIComponent(activeCase.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { ok?: boolean; rescueCase?: RescueCase; error?: string };
      if (!res.ok || !data.ok || !data.rescueCase) {
        throw new Error(data.error || "No se pudo actualizar el caso.");
      }
      const next = data.rescueCase;
      setCases((prev) => prev.map((c) => (c.id === next.id ? next : c)));
      flashSuccess(successMsg);
    } catch (err) {
      setErrBanner(err instanceof Error ? err.message : "Error de red.");
    } finally {
      setBusy(null);
    }
  }

  function handleFileUpload(ev: ChangeEvent<HTMLInputElement>) {
    const file = ev.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setTriageText(String(reader.result || ""));
    reader.readAsText(file);
  }

  async function handleImportSubmit(ev: FormEvent) {
    ev.preventDefault();
    if (!triageText.trim()) return;
    await patchCase(
      "import",
      { action: "import_triage", triageText },
      "Reporte .txt analizado y agregado al Libro de Evidencia.",
    );
    setTriageText("");
    setShowImportTxt(false);
  }

  async function handleEvidenceSubmit(ev: FormEvent) {
    ev.preventDefault();
    if (!evCategory.trim() || !evDetail.trim()) return;
    await patchCase(
      "evidence",
      {
        action: "add_evidence",
        evidence: { category: evCategory, verdict: evVerdict, detail: evDetail },
      },
      "Evidencia guardada en el expediente.",
    );
    setEvCategory("");
    setEvDetail("");
    setShowAddEvidence(false);
  }

  async function handleOsintSubmit(ev: FormEvent) {
    ev.preventDefault();
    if (!activeCase || busy || !osintEmail.trim()) return;
    setBusy("osint");
    setErrBanner("");
    setOkBanner("");
    try {
      const res = await fetch(`/api/cases/${encodeURIComponent(activeCase.id)}/osint`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: osintEmail.trim() }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        breachCount?: number;
        rescueCase?: RescueCase;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.rescueCase) {
        throw new Error(data.error || "No se pudo verificar el correo.");
      }
      const next = data.rescueCase;
      setCases((prev) => prev.map((c) => (c.id === next.id ? next : c)));
      flashSuccess(
        data.breachCount === 0
          ? "OSINT listo: 0 brechas públicas encontradas."
          : `OSINT listo: ${data.breachCount} brecha(s) registrada(s) en Evidencia.`,
      );
      setOsintEmail("");
    } catch (err) {
      setErrBanner(err instanceof Error ? err.message : "Error consultando brechas.");
    } finally {
      setBusy(null);
    }
  }

  function buildTsnetCommand(): string {
    if (!activeCase) return "";
    const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost:3010";
    const ak = tsAuthKey.trim() || "PEGA_TU_TSKEY_EFIMERA";
    const pk = operatorPubKey.trim() || "PEGA_TU_LLAVE_SSH_ED25519_PUB";
    return `.\\vindor-agent.exe --case ${activeCase.id} --authkey "${ak}" --pubkey "${pk}" --portal "${origin}" --ttl 60`;
  }

  async function handleCopyTsnetCmd() {
    try {
      await navigator.clipboard.writeText(buildTsnetCommand());
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 2500);
    } catch {
      // Ignore
    }
  }

  async function askViernesCopilot(customPrompt?: string) {
    const q = (customPrompt ?? copilotPrompt).trim();
    if (!activeCase || busy || !q) return;
    setBusy("copilot");
    setErrBanner("");
    setChatHistory((prev) => [...prev, { role: "user", text: q }]);
    if (!customPrompt) setCopilotPrompt("");
    try {
      const res = await fetch(`/api/cases/${encodeURIComponent(activeCase.id)}/copilot`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: q }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        reply?: string;
        engine?: string;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.reply) {
        throw new Error(data.error || "Viernes no pudo responder.");
      }
      setChatHistory((prev) => [
        ...prev,
        { role: "viernes", text: data.reply || "", engine: data.engine || "ollama-local" },
      ]);
    } catch (err) {
      setErrBanner(err instanceof Error ? err.message : "Error conectando con Viernes.");
    } finally {
      setBusy(null);
    }
  }

  // Float live connected PCs to the very top of the sidebar automatically!
  const sortedCases = [...cases]
    .filter((c) => {
      const q = searchTerm.trim().toLowerCase();
      if (!q) return true;
      return (
        c.id.toLowerCase().includes(q) ||
        c.clientAlias.toLowerCase().includes(q) ||
        c.categoryLabel.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      const aLive = liveBridges[a.id]?.connected ? 1 : 0;
      const bLive = liveBridges[b.id]?.connected ? 1 : 0;
      return bLive - aLive;
    });

  // Alert banner if another case just connected live while viewing an old/offline case
  const otherLiveEntry = Object.entries(liveBridges).find(
    ([id, info]) => info.connected && id !== activeCase?.id,
  );

  const attentionCount = activeCase
    ? activeCase.evidence.filter((e) => e.verdict === "attention").length
    : 0;
  const cleanCount = activeCase
    ? activeCase.evidence.filter((e) => e.verdict === "clean" || e.verdict === "remediated").length
    : 0;
  const completedPhases = activeCase
    ? activeCase.phases.filter((p) => p.status === "completed").length
    : 0;

  const diagnosticJobs = (bridge?.jobs || []).filter((j) => j.command !== "capture_screen");
  const latestJob = diagnosticJobs[0] || null;
  const optimizerCommands = new Set([
    "clean_deep_safe",
    "optimize_network_dns",
    "winget_upgrade_check",
    "winget_upgrade_all",
    "repair_windows_system",
    "disable_startup_entry",
    "optimize_power_performance",
  ]);
  const latestOptimizerJob =
    (bridge?.jobs || []).find((j) => optimizerCommands.has(j.command)) || null;

  return (
    <div className="space-y-4">
      {/* Auto-Discovery Banner when a live PC connects on another case */}
      {otherLiveEntry && !bridge?.connected && (
        <div className="bg-[#15803d] text-white border border-[#0a0a0c] px-4 py-3 hard-shadow flex flex-wrap items-center justify-between gap-3">
          <div className="font-mono text-xs font-bold flex items-center gap-2">
            <Radio className="w-4 h-4 animate-pulse" />
            EQUIPO CONECTADO EN VIVO: {otherLiveEntry[1].hostname} ({otherLiveEntry[0]})
          </div>
          <button
            type="button"
            onClick={() => {
              setSelectedId(otherLiveEntry[0]);
              setActiveTab("puente");
              setLiveVideoOn(false);
            }}
            className="px-3.5 py-1.5 bg-[#ccff00] text-[#0a0a0c] font-mono text-xs font-bold uppercase hover:bg-white cursor-pointer"
          >
            TOMAR CONTROL AHORA →
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT SIDEBAR (3 cols): Auto-updating Case Queue */}
        <aside className="lg:col-span-3 bg-white border border-[#0a0a0c] hard-shadow">
          <div className="p-3.5 border-b border-[#0a0a0c] bg-[#0e0e12] text-[#f6f5f0] flex items-center justify-between gap-2">
            <span className="font-mono text-xs font-bold uppercase tracking-[0.08em]">
              CASOS ({cases.length})
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void refreshCases(false)}
                disabled={busy !== null}
                title="Sincronizar casos"
                className="p-1.5 bg-[#1b1b22] border border-[#343440] text-[#ccff00] hover:bg-[#ff5500] hover:text-white transition-colors cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${busy === "refresh" ? "animate-spin" : ""}`} />
              </button>
              <Link
                href="/#triaje"
                className="font-mono text-[10px] px-2 py-1 bg-[#ff5500] text-white font-bold uppercase hover:bg-[#e04b00]"
              >
                + NUEVO
              </Link>
            </div>
          </div>

          <div className="p-2.5 border-b border-[#e4e2d9] bg-[#f6f5f0]">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#71717a] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar código o equipo..."
                className="w-full bg-white border border-[#d6d4cb] pl-8 pr-2.5 py-1.5 text-xs focus:outline-none focus:border-[#0a0a0c]"
              />
            </div>
          </div>

          <div className="divide-y divide-[#e4e2d9] max-h-[650px] overflow-y-auto">
            {sortedCases.map((c) => {
              const done = c.phases.filter((p) => p.status === "completed").length;
              const isLive = Boolean(liveBridges[c.id]?.connected);
              const selected = c.id === activeCase?.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    if (liveVideoOn && activeCase) {
                      void toggleLiveVideo(false);
                    }
                    setSelectedId(c.id);
                    setChatHistory([]);
                    setOkBanner("");
                    setErrBanner("");
                  }}
                  className={`w-full text-left p-3.5 transition-colors cursor-pointer ${
                    selected ? "bg-[#0a0a0c] text-[#f6f5f0]" : "bg-white hover:bg-[#f6f5f0]"
                  }`}
                >
                  <div className="flex items-center justify-between font-mono text-[11px] mb-1">
                    <span className={selected ? "text-[#ccff00] font-bold" : "font-bold text-[#0a0a0c]"}>
                      {c.id}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 text-[10px] font-bold ${
                        isLive
                          ? "bg-[#15803d] text-white"
                          : c.zeroTraceCertificate.status === "issued"
                            ? "bg-[#3f3f46] text-[#ccff00]"
                            : selected
                              ? "bg-[#27272a] text-[#d4d4d8]"
                              : "bg-[#f4f4f5] text-[#52525b]"
                      }`}
                    >
                      {isLive ? "● EN VIVO" : `${done}/5`}
                    </span>
                  </div>
                  <div className="text-xs font-bold leading-snug line-clamp-1">{c.categoryLabel}</div>
                  <div className={`font-mono text-[10px] mt-1 ${selected ? "text-[#a1a1aa]" : "text-[#71717a]"}`}>
                    {liveBridges[c.id]?.hostname || c.clientAlias} · {c.evidence.length} ev.
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        {/* RIGHT MAIN WORKSPACE (9 cols) */}
        {activeCase && (
          <section className="lg:col-span-9 space-y-4">
            {/* Active Case Header */}
            <div className="bg-white border border-[#0a0a0c] p-4 sm:p-5 hard-shadow space-y-3.5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                    <span className="px-2 py-0.5 bg-[#0a0a0c] text-[#ccff00] font-bold">
                      {activeCase.id}
                    </span>
                    {bridge?.connected ? (
                      <span className="px-2 py-0.5 bg-[#15803d] text-white font-bold inline-flex items-center gap-1">
                        <Radio className="w-3 h-3 animate-pulse" />
                        CONECTADO: {bridge.hostname} ({bridge.username})
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 bg-[#f4f4f5] border border-[#d4d4d8] text-[#52525b] font-bold">
                        EN ESPERA DE CONEXIÓN
                      </span>
                    )}
                    <span className="text-[#52525b]">{completedPhases}/5 FASES</span>
                  </div>
                  <h1 className="text-xl font-bold tracking-[-0.03em] mt-1">
                    {activeCase.categoryLabel}
                  </h1>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Link
                    href={`/caso/${activeCase.id}`}
                    target="_blank"
                    className="px-3 py-1.5 border border-[#0a0a0c] bg-[#f6f5f0] font-mono text-xs font-bold uppercase inline-flex items-center gap-1.5 hover:bg-[#0a0a0c] hover:text-white transition-colors"
                  >
                    PORTAL CLIENTE
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </Link>
                  {!isDemo && completedPhases < 5 && (
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() =>
                        patchCase("advance", { action: "advance_phase" }, "Fase avanzada correctamente.")
                      }
                      className="px-3.5 py-1.5 bg-[#ff5500] text-white border border-[#0a0a0c] font-mono text-xs font-bold uppercase inline-flex items-center gap-1.5 hover:bg-[#e04b00] disabled:opacity-60 cursor-pointer"
                    >
                      {busy === "advance" ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <FastForward className="w-3.5 h-3.5" />
                      )}
                      SIGUIENTE FASE
                    </button>
                  )}
                </div>
              </div>

              {okBanner && (
                <div className="p-2.5 bg-[#dcfce7] border border-[#15803d] font-mono text-xs text-[#166534] flex items-center gap-2">
                  <Check className="w-4 h-4 shrink-0" />
                  {okBanner}
                </div>
              )}
              {errBanner && (
                <div className="p-2.5 bg-[#fef2f2] border border-[#b91c1c] font-mono text-xs text-[#b91c1c] flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  {errBanner}
                </div>
              )}
            </div>

            {/* 5-TAB NAVIGATION */}
            <nav className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <button
                type="button"
                onClick={() => setActiveTab("puente")}
                className={`px-3 py-2.5 border border-[#0a0a0c] font-mono text-[11px] font-bold uppercase text-left transition-colors cursor-pointer flex items-center justify-between ${
                  activeTab === "puente"
                    ? "bg-[#0a0a0c] text-[#ccff00] hard-shadow-accent"
                    : "bg-white text-[#0a0a0c] hover:bg-[#f6f5f0]"
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <Monitor className="w-4 h-4 shrink-0" />
                  1. Control
                </span>
                {bridge?.connected && <span className="w-2.5 h-2.5 bg-[#22c55e] inline-block" />}
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("optimizador")}
                className={`px-3 py-2.5 border border-[#0a0a0c] font-mono text-[11px] font-bold uppercase text-left transition-colors cursor-pointer flex items-center justify-between ${
                  activeTab === "optimizador"
                    ? "bg-[#0a0a0c] text-[#ccff00] hard-shadow-accent"
                    : "bg-white text-[#0a0a0c] hover:bg-[#f6f5f0]"
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <Gauge className="w-4 h-4 shrink-0" />
                  2. Mejoras PC
                </span>
                {bridge?.healthLatest && (
                  <span className="text-[10px] px-1.5 py-0.5 bg-[#ff5500] text-white">
                    {bridge.healthLatest.score}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("evidencia")}
                className={`px-3 py-2.5 border border-[#0a0a0c] font-mono text-[11px] font-bold uppercase text-left transition-colors cursor-pointer flex items-center justify-between ${
                  activeTab === "evidencia"
                    ? "bg-[#0a0a0c] text-[#ccff00] hard-shadow-accent"
                    : "bg-white text-[#0a0a0c] hover:bg-[#f6f5f0]"
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <ClipboardList className="w-4 h-4 shrink-0" />
                  3. Evidencia
                </span>
                <span className="text-[10px] px-1.5 py-0.5 bg-[#ff5500] text-white">
                  {activeCase.evidence.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("viernes")}
                className={`px-3 py-2.5 border border-[#0a0a0c] font-mono text-[11px] font-bold uppercase text-left transition-colors cursor-pointer flex items-center justify-between ${
                  activeTab === "viernes"
                    ? "bg-[#0a0a0c] text-[#ccff00] hard-shadow-accent"
                    : "bg-white text-[#0a0a0c] hover:bg-[#f6f5f0]"
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <Bot className="w-4 h-4 shrink-0" />
                  4. Viernes IA
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("cierre")}
                className={`px-3 py-2.5 border border-[#0a0a0c] font-mono text-[11px] font-bold uppercase text-left transition-colors cursor-pointer flex items-center justify-between ${
                  activeTab === "cierre"
                    ? "bg-[#0a0a0c] text-[#ccff00] hard-shadow-accent"
                    : "bg-white text-[#0a0a0c] hover:bg-[#f6f5f0]"
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  5. Cierre
                </span>
              </button>
            </nav>

            {/* TAB 1: INTERACTIVE REMOTE CONTROL + MAINTENANCE + TRANSPARENT CONSOLE */}
            {activeTab === "puente" && (
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                {/* Left 7 cols: Interactive Live Screen + Mouse/Keyboard + Support Console */}
                <div className="xl:col-span-7 space-y-4">
                  <div className="bg-[#0e0e12] text-[#f6f5f0] border border-[#0a0a0c] p-4 hard-shadow-accent space-y-3">
                    {/* Monitor Toolbar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#25252d] pb-3">
                      <div>
                        <div className="font-mono text-xs font-bold uppercase text-[#ccff00] flex items-center gap-2">
                          <Monitor className="w-4 h-4" />
                          ESCRITORIO REMOTO INTERACTIVO
                        </div>
                        <p className="text-[11px] text-[#a1a1aa] mt-0.5">
                          {bridge?.connected
                            ? `${bridge.hostname} · Mouse/Teclado: ${bridge.controlEnabled ? "AUTORIZADO" : "BLOQUEADO POR CLIENTE"}`
                            : "Abre VindorRescue.exe en el PC del cliente para tomar el control."}
                        </p>
                      </div>

                      {bridge?.connected && (
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => void openFullscreenControl()}
                            className="px-3 py-1.5 bg-[#ff5500] text-white font-mono text-[11px] font-bold uppercase hover:bg-[#e04b00] cursor-pointer inline-flex items-center gap-1.5"
                          >
                            <Maximize2 className="w-3.5 h-3.5" />
                            PANTALLA COMPLETA
                          </button>

                          <button
                            type="button"
                            onClick={() => void toggleLiveVideo(!liveVideoOn)}
                            className={`px-3 py-1.5 font-mono text-[11px] font-bold uppercase cursor-pointer inline-flex items-center gap-1.5 ${
                              liveVideoOn
                                ? "bg-[#b91c1c] text-white hover:bg-[#991b1b]"
                                : "bg-[#ccff00] text-[#0a0a0c] hover:bg-[#ff5500] hover:text-white"
                            }`}
                          >
                            {liveVideoOn ? <Square className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                            {liveVideoOn ? "PAUSAR" : "VIDEO EN VIVO"}
                          </button>

                          <button
                            type="button"
                            onClick={() => setInteractiveControl((v) => !v)}
                            className={`px-2.5 py-1.5 border font-mono text-[11px] font-bold uppercase cursor-pointer inline-flex items-center gap-1 ${
                              interactiveControl
                                ? "bg-[#16161c] text-[#ccff00] border-[#ccff00]"
                                : "bg-[#16161c] text-[#a1a1aa] border-[#343440]"
                            }`}
                          >
                            <MousePointerClick className="w-3.5 h-3.5" />
                            {interactiveControl ? "CONTROL ON" : "SOLO VER"}
                          </button>

                          <button
                            type="button"
                            title="Actualizar fotograma manual"
                            onClick={() => void sendRemoteCommand("capture_screen", "Capturar Pantalla")}
                            className="p-1.5 bg-[#16161c] border border-[#343440] text-[#d4d4d8] hover:border-[#ccff00] hover:text-[#ccff00] cursor-pointer"
                          >
                            <Camera className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Interactive Screen Canvas */}
                    {frameSrc && bridge?.connected ? (
                      <div className="space-y-2">
                        <div
                          onClick={handleScreenClick}
                          onDoubleClick={handleScreenDoubleClick}
                          onContextMenu={handleScreenRightClick}
                          onWheel={handleScreenWheel}
                          className={`relative border border-[#343440] bg-black overflow-hidden select-none ${
                            interactiveControl && bridge.controlEnabled ? "cursor-crosshair" : "cursor-default"
                          }`}
                        >
                          <img
                            src={frameSrc}
                            alt={`Escritorio remoto de ${bridge.hostname}`}
                            draggable={false}
                            className="w-full h-auto block pointer-events-none"
                          />
                          {clickPing && (
                            <span
                              style={{ left: `${clickPing.x}%`, top: `${clickPing.y}%` }}
                              className="absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 border-2 border-[#ff5500] bg-[#ccff00]/30 pointer-events-none"
                            />
                          )}
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-[#a1a1aa]">
                          <span>
                            {interactiveControl
                              ? "Clic izq = clic · Doble clic = abrir · Clic der = menú · Rueda = scroll"
                              : "Modo solo lectura (activa CONTROL ON arriba para manejar mouse/teclado)"}
                          </span>
                          {bridge.latestMeta && (
                            <span>
                              {bridge.latestMeta.width}×{bridge.latestMeta.height} · Frame #{bridge.latestMeta.seq}
                            </span>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="border border-dashed border-[#343440] bg-[#14141a] p-6 space-y-4 text-center">
                        <Monitor className="w-10 h-10 text-[#ff5500] mx-auto" />
                        <div className="space-y-1">
                          <div className="font-bold text-sm text-white">
                            {bridge?.connected
                              ? "Puente conectado — pulsa «VIDEO EN VIVO» arriba"
                              : "Esperando equipo remoto"}
                          </div>
                          <p className="text-xs text-[#a1a1aa] max-w-md mx-auto leading-relaxed">
                            Descarga y abre <code className="font-mono text-[#ccff00]">VindorRescue.exe</code> en el computador del cliente y pulsa{" "}
                            <strong className="text-white">«DIAGNOSTICAR Y CONECTAR»</strong>. El caso aparecerá automáticamente en verde arriba a la izquierda.
                          </p>
                        </div>
                        <a
                          href="/api/agent/download"
                          download="VindorRescue.exe"
                          className="px-4 py-2 bg-[#ff5500] text-white font-mono text-xs font-bold uppercase hover:bg-[#e04b00] inline-flex items-center gap-1.5"
                        >
                          <Download className="w-3.5 h-3.5" />
                          DESCARGAR VindorRescue.exe (v1.1)
                        </a>
                      </div>
                    )}

                    {/* Keyboard & Special Keys Bar */}
                    {bridge?.connected && (
                      <div className="pt-2 border-t border-[#25252d] space-y-2">
                        <form onSubmit={handleSendRemoteText} className="flex gap-2">
                          <div className="relative flex-1">
                            <Keyboard className="w-3.5 h-3.5 text-[#71717a] absolute left-2.5 top-1/2 -translate-y-1/2" />
                            <input
                              type="text"
                              value={remoteText}
                              onChange={(e) => setRemoteText(e.target.value)}
                              placeholder="Escribir texto directo en el PC remoto (soporta tildes y @)..."
                              className="w-full bg-[#16161c] border border-[#343440] text-white pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:border-[#ccff00]"
                            />
                          </div>
                          <button
                            type="submit"
                            disabled={!remoteText || !bridge.controlEnabled}
                            className="px-3 py-1.5 bg-[#ccff00] text-[#0a0a0c] font-mono text-[11px] font-bold uppercase hover:bg-[#ff5500] hover:text-white disabled:opacity-40 cursor-pointer"
                          >
                            ESCRIBIR
                          </button>
                        </form>
                        <div className="flex flex-wrap gap-1.5">
                          {SPECIAL_KEYS.map((k) => (
                            <button
                              key={k.id}
                              type="button"
                              disabled={!bridge.controlEnabled}
                              onClick={() => void sendRemoteInput({ type: "key", key: k.id })}
                              className="px-2 py-1 bg-[#16161c] border border-[#343440] text-[#d4d4d8] font-mono text-[10px] hover:border-[#ccff00] hover:text-[#ccff00] disabled:opacity-40 cursor-pointer"
                            >
                              {k.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Transparent Remote Support Console (PowerShell / winget — visible to client) */}
                  <div className="bg-white border border-[#0a0a0c] p-4 space-y-3">
                    <div className="flex items-center justify-between border-b border-[#d6d4cb] pb-2">
                      <span className="font-mono text-xs font-bold uppercase flex items-center gap-1.5">
                        <Terminal className="w-4 h-4 text-[#ff5500]" />
                        CONSOLA REMOTA TRANSPARENTE (INSTALAR / LIMPIAR / REVISAR)
                      </span>
                      <span className="font-mono text-[10px] text-[#52525b]">VISIBLE AL CLIENTE</span>
                    </div>
                    <p className="text-xs text-[#52525b]">
                      Ejecuta comandos PowerShell o <code className="font-mono">winget</code> en el PC del cliente (ej.{" "}
                      <code className="font-mono">winget list</code>, <code className="font-mono">winget install 7zip.7zip</code>,{" "}
                      <code className="font-mono">ipconfig /all</code>). Cada comando aparece en vivo en la pantalla del cliente.
                    </p>
                    <form onSubmit={handleSupportConsoleSubmit} className="flex gap-2">
                      <input
                        type="text"
                        disabled={!bridge?.connected || !bridge.controlEnabled || sendingCmdId === "support_cmd"}
                        value={supportCmd}
                        onChange={(e) => setSupportCmd(e.target.value)}
                        placeholder={
                          bridge?.connected
                            ? "Ej: winget list   ó   Get-Process | Sort CPU -Desc | Select -First 10"
                            : "Conecta VindorRescue.exe para usar la consola remota"
                        }
                        className="flex-1 bg-[#f6f5f0] border border-[#0a0a0c] px-3 py-2 font-mono text-xs focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={!bridge?.connected || !bridge.controlEnabled || !supportCmd.trim() || sendingCmdId === "support_cmd"}
                        className="px-4 py-2 bg-[#0a0a0c] text-[#ccff00] font-mono text-xs font-bold uppercase hover:bg-[#ff5500] hover:text-white disabled:opacity-40 cursor-pointer"
                      >
                        {sendingCmdId === "support_cmd" ? "..." : "EJECUTAR"}
                      </button>
                    </form>

                    {latestJob && (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between font-mono text-[10px] uppercase text-[#52525b]">
                          <span>
                            SALIDA: <strong className="text-[#0a0a0c]">{latestJob.label}</strong> ({latestJob.status})
                          </span>
                          <button
                            type="button"
                            onClick={() => setActiveTab("evidencia")}
                            className="text-[#ff5500] font-bold hover:underline cursor-pointer"
                          >
                            VER EN EVIDENCIA →
                          </button>
                        </div>
                        <pre className="bg-[#0e0e12] text-[#ccff00] p-3 font-mono text-[11px] max-h-56 overflow-auto whitespace-pre-wrap">
                          {latestJob.output ||
                            (latestJob.status === "pending" || latestJob.status === "running"
                              ? "Ejecutando en el computador del cliente..."
                              : "(sin salida)")}
                        </pre>
                      </div>
                    )}
                  </div>
                </div>

                {/* Right 5 cols: 1-Click Maintenance & Diagnostic Actions */}
                <div className="xl:col-span-5 space-y-4">
                  {/* Maintenance & Cleanup */}
                  <div className="bg-white border border-[#0a0a0c] p-4 space-y-2.5">
                    <div className="font-mono text-xs uppercase tracking-[0.08em] text-[#ff5500] font-bold flex items-center gap-1.5 border-b border-[#d6d4cb] pb-2">
                      <Sparkles className="w-3.5 h-3.5" />
                      LIMPIEZA Y MANTENIMIENTO (1 CLIC)
                    </div>
                    <div className="space-y-2">
                      {MAINTENANCE_ACTIONS.map((act) => (
                        <button
                          key={act.id}
                          type="button"
                          disabled={isDemo || !bridge?.connected || sendingCmdId === act.id}
                          onClick={() => void sendRemoteCommand(act.id, act.label)}
                          className="w-full text-left p-2.5 bg-[#fff7ed] border border-[#0a0a0c] hover:bg-[#ff5500] hover:text-white transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed group"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-xs font-bold">{act.label}</span>
                            {sendingCmdId === act.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Wrench className="w-3.5 h-3.5 text-[#ff5500] group-hover:text-white" />
                            )}
                          </div>
                          <div className="text-[11px] text-[#52525b] group-hover:text-white/90 mt-0.5">
                            {act.desc}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Read-Only Diagnostics */}
                  <div className="bg-white border border-[#0a0a0c] p-4 space-y-2.5">
                    <div className="font-mono text-xs uppercase tracking-[0.08em] text-[#0a0a0c] font-bold flex items-center gap-1.5 border-b border-[#d6d4cb] pb-2">
                      <Play className="w-3.5 h-3.5 text-[#ff5500]" />
                      DIAGNÓSTICO Y RESCATE (1 CLIC)
                    </div>
                    <div className="space-y-1.5">
                      {DIAGNOSTIC_ACTIONS.map((pb) => (
                        <button
                          key={pb.id}
                          type="button"
                          disabled={isDemo || !bridge?.connected || sendingCmdId === pb.id}
                          onClick={() => void sendRemoteCommand(pb.id, pb.label)}
                          className="w-full text-left p-2.5 bg-[#f6f5f0] border border-[#0a0a0c] hover:bg-[#0a0a0c] hover:text-[#f6f5f0] transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed group"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-xs font-bold group-hover:text-[#ccff00]">
                              {pb.label}
                            </span>
                            {sendingCmdId === pb.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#ff5500]" />
                            ) : (
                              <Play className="w-3 h-3 text-[#ff5500]" />
                            )}
                          </div>
                          <div className="text-[11px] text-[#52525b] group-hover:text-[#a1a1aa] mt-0.5">
                            {pb.desc}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: PC OPTIMIZER & IMPROVEMENTS (0-100 BEFORE/AFTER) */}
            {activeTab === "optimizador" && (
              <PcOptimizerPanel
                connected={Boolean(bridge?.connected)}
                controlEnabled={Boolean(bridge?.controlEnabled)}
                hostname={bridge?.hostname || ""}
                isDemo={isDemo}
                healthInitial={bridge?.healthInitial || null}
                healthLatest={bridge?.healthLatest || null}
                sendingCmdId={sendingCmdId}
                latestOptimizerJob={latestOptimizerJob}
                onRunCommand={(cmd, label, args) => void sendRemoteCommand(cmd, label, args)}
                onPublishSummary={(summaryText) =>
                  void patchCase(
                    "apply_verdict",
                    { aiSummary: summaryText },
                    "Reporte de mejoras Antes/Después publicado en el Portal del Cliente.",
                  )
                }
              />
            )}

            {/* TAB 3: LIVE EVIDENCE + VERDICT + IMPORT */}
            {activeTab === "evidencia" && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                  <div className="md:col-span-8 bg-white border border-[#0a0a0c] p-5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#52525b] font-bold">
                        VEREDICTO VISIBLE AL CLIENTE
                      </span>
                      {!isDemo && (
                        <button
                          type="button"
                          onClick={() => setActiveTab("viernes")}
                          className="font-mono text-[10px] font-bold uppercase text-[#ff5500] hover:underline cursor-pointer"
                        >
                          REDACTAR CON VIERNES IA →
                        </button>
                      )}
                    </div>
                    <p className="text-sm text-[#18181b] leading-relaxed">{activeCase.aiSummary}</p>
                  </div>

                  <div className="md:col-span-4 bg-[#0e0e12] text-[#f6f5f0] border border-[#0a0a0c] p-5 flex flex-col justify-between gap-3">
                    <div className="font-mono text-[11px] uppercase text-[#a1a1aa]">
                      BALANCE DE EVIDENCIA
                    </div>
                    <div className="grid grid-cols-2 gap-3 font-mono">
                      <div>
                        <div className="text-2xl font-bold text-[#ccff00]">{cleanCount}</div>
                        <div className="text-[10px] text-[#a1a1aa]">LIMPIOS / OK</div>
                      </div>
                      <div>
                        <div className="text-2xl font-bold text-[#ff5500]">{attentionCount}</div>
                        <div className="text-[10px] text-[#a1a1aa]">CON ATENCIÓN</div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="bg-white border border-[#0a0a0c] p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#d6d4cb] pb-3">
                    <h2 className="font-mono text-xs font-bold uppercase tracking-[0.1em]">
                      EVIDENCIA VERIFICADA ({activeCase.evidence.length})
                    </h2>
                    {!isDemo && (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setShowAddEvidence((v) => !v);
                            setShowImportTxt(false);
                          }}
                          className="px-3 py-1.5 bg-[#f6f5f0] border border-[#0a0a0c] font-mono text-[11px] font-bold uppercase hover:bg-[#0a0a0c] hover:text-white cursor-pointer inline-flex items-center gap-1"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          AGREGAR NOTA
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowImportTxt((v) => !v);
                            setShowAddEvidence(false);
                          }}
                          className="px-3 py-1.5 bg-[#f6f5f0] border border-[#0a0a0c] font-mono text-[11px] font-bold uppercase hover:bg-[#0a0a0c] hover:text-white cursor-pointer inline-flex items-center gap-1"
                        >
                          <FileUp className="w-3.5 h-3.5" />
                          IMPORTAR .TXT
                        </button>
                      </div>
                    )}
                  </div>

                  {!isDemo && showAddEvidence && (
                    <form onSubmit={handleEvidenceSubmit} className="p-4 bg-[#f6f5f0] border border-[#0a0a0c] space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={evCategory}
                          onChange={(e) => setEvCategory(e.target.value)}
                          placeholder="Área (ej. Rescate OneDrive)"
                          className="bg-white border border-[#d6d4cb] px-3 py-2 text-xs focus:outline-none focus:border-[#0a0a0c]"
                        />
                        <select
                          value={evVerdict}
                          onChange={(e) => setEvVerdict(e.target.value as EvidenceRecord["verdict"])}
                          className="bg-white border border-[#d6d4cb] px-3 py-2 font-mono text-xs focus:outline-none focus:border-[#0a0a0c]"
                        >
                          <option value="clean">Limpio (clean)</option>
                          <option value="remediated">Rescatado (remediated)</option>
                          <option value="attention">Atención (attention)</option>
                        </select>
                      </div>
                      <textarea
                        rows={2}
                        value={evDetail}
                        onChange={(e) => setEvDetail(e.target.value)}
                        placeholder="Describe qué se verificó o recuperó..."
                        className="w-full bg-white border border-[#d6d4cb] p-2.5 text-xs focus:outline-none focus:border-[#0a0a0c]"
                      />
                      <button
                        type="submit"
                        disabled={busy !== null || !evCategory.trim() || !evDetail.trim()}
                        className="px-4 py-2 bg-[#0a0a0c] text-[#ccff00] font-mono text-xs font-bold uppercase hover:bg-[#ff5500] hover:text-white disabled:opacity-50 cursor-pointer"
                      >
                        GUARDAR EN EXPEDIENTE
                      </button>
                    </form>
                  )}

                  {!isDemo && showImportTxt && (
                    <form onSubmit={handleImportSubmit} className="p-4 bg-[#f6f5f0] border border-[#0a0a0c] space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-bold uppercase text-[#ff5500]">
                          IMPORTAR REPORTE VINDOR_TRIAJE_*.TXT
                        </span>
                        <label className="px-3 py-1 bg-white border border-[#0a0a0c] font-mono text-[11px] font-bold uppercase cursor-pointer hover:bg-[#0a0a0c] hover:text-white">
                          SELECCIONAR ARCHIVO .TXT
                          <input type="file" accept=".txt,.log" onChange={handleFileUpload} className="hidden" />
                        </label>
                      </div>
                      <textarea
                        rows={4}
                        value={triageText}
                        onChange={(e) => setTriageText(e.target.value)}
                        placeholder="Pega aquí el contenido del archivo .txt..."
                        className="w-full bg-white border border-[#d6d4cb] p-2.5 font-mono text-xs focus:outline-none focus:border-[#0a0a0c]"
                      />
                      <button
                        type="submit"
                        disabled={busy !== null || !triageText.trim()}
                        className="px-4 py-2 bg-[#0a0a0c] text-[#ccff00] font-mono text-xs font-bold uppercase hover:bg-[#ff5500] hover:text-white disabled:opacity-50 cursor-pointer"
                      >
                        {busy === "import" ? "IMPORTANDO..." : "ANALIZAR E IMPORTAR"}
                      </button>
                    </form>
                  )}

                  <div className="divide-y divide-[#e4e2d9]">
                    {activeCase.evidence.map((ev) => {
                      const meta = verdictMeta(ev.verdict);
                      return (
                        <div key={ev.id} className="py-3 flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[11px] font-bold text-[#0a0a0c]">{ev.category}</span>
                              <span className="font-mono text-[10px] text-[#71717a]">{ev.id}</span>
                            </div>
                            <p className="text-xs sm:text-sm text-[#27272a] leading-relaxed">{ev.detail}</p>
                          </div>
                          <span className={`shrink-0 self-start font-mono text-[10px] font-bold uppercase px-2 py-0.5 border ${meta.cls}`}>
                            {meta.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: VIERNES IA COPILOT */}
            {activeTab === "viernes" && (
              <div className="bg-[#0e0e12] text-[#f6f5f0] border border-[#0a0a0c] p-6 hard-shadow-accent space-y-4">
                <div className="flex items-center justify-between border-b border-[#25252d] pb-3">
                  <div>
                    <div className="font-mono text-xs uppercase tracking-[0.1em] text-[#ccff00] font-bold flex items-center gap-2">
                      <Bot className="w-4 h-4" />
                      VIERNES COPILOTO IA (OLLAMA GPU · $0)
                    </div>
                    <p className="text-xs text-[#a1a1aa] mt-0.5">
                      Analiza toda la evidencia real del equipo remoto y te sugiere los pasos de solución.
                    </p>
                  </div>
                  <span className="font-mono text-[10px] px-2 py-0.5 bg-[#1b1b22] border border-[#343440] text-[#ccff00]">
                    EN LÍNEA
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {COPILOT_SHORTCUTS.map((sc) => (
                    <button
                      key={sc.label}
                      type="button"
                      disabled={busy !== null || isDemo}
                      onClick={() => void askViernesCopilot(sc.prompt)}
                      className="p-3 bg-[#16161c] border border-[#343440] text-left text-xs text-[#f4f4f0] hover:border-[#ccff00] hover:text-[#ccff00] transition-colors cursor-pointer disabled:opacity-40"
                    >
                      {sc.label}
                    </button>
                  ))}
                </div>

                <div className="bg-[#14141a] border border-[#25252d] p-4 min-h-[240px] max-h-[380px] overflow-y-auto space-y-3">
                  {chatHistory.length === 0 ? (
                    <div className="text-xs text-[#8e8e9c] space-y-2 py-8 text-center">
                      <p className="font-mono text-[#ccff00]">Viernes conectado al caso {activeCase.id}.</p>
                      <p>Haz clic en un botón arriba o pregúntale qué hacer a continuación.</p>
                    </div>
                  ) : (
                    chatHistory.map((turn, idx) => (
                      <div
                        key={idx}
                        className={`p-3.5 text-xs leading-relaxed ${
                          turn.role === "user"
                            ? "bg-[#1f1f29] border border-[#343440] text-[#e4e4e7] ml-8"
                            : "bg-[#0a0a0c] border border-[#ccff00]/40 text-[#f6f5f0] mr-4 space-y-2.5"
                        }`}
                      >
                        <div className="font-mono text-[10px] uppercase text-[#a1a1aa] flex items-center justify-between">
                          <span>{turn.role === "user" ? "TÚ" : "VIERNES IA"}</span>
                          {turn.engine && (
                            <span className="text-[#ccff00]">
                              {turn.engine === "ollama-local" ? "GPU LOCAL" : "REGLAS"}
                            </span>
                          )}
                        </div>
                        <div className="whitespace-pre-wrap">{turn.text}</div>
                        {turn.role === "viernes" && !isDemo && (
                          <button
                            type="button"
                            disabled={busy !== null}
                            onClick={() =>
                              patchCase(
                                "apply_verdict",
                                { aiSummary: turn.text },
                                "Veredicto publicado en el portal del cliente.",
                              )
                            }
                            className="px-3 py-1.5 bg-[#ccff00] text-[#0a0a0c] font-mono text-[10px] font-bold uppercase hover:bg-[#ff5500] hover:text-white transition-colors cursor-pointer"
                          >
                            PUBLICAR COMO VEREDICTO DEL CLIENTE
                          </button>
                        )}
                      </div>
                    ))
                  )}
                  {busy === "copilot" && (
                    <div className="flex items-center gap-2 font-mono text-xs text-[#ccff00] p-2">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Viernes está analizando el caso...
                    </div>
                  )}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void askViernesCopilot();
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    disabled={isDemo || busy !== null}
                    value={copilotPrompt}
                    onChange={(e) => setCopilotPrompt(e.target.value)}
                    placeholder="Pregúntale a Viernes sobre el equipo remoto..."
                    className="flex-1 bg-[#16161c] border border-[#343440] text-white px-3 py-2.5 text-xs focus:outline-none focus:border-[#ff5500]"
                  />
                  <button
                    type="submit"
                    disabled={isDemo || busy !== null || !copilotPrompt.trim()}
                    className="px-4 py-2.5 bg-[#ff5500] text-white font-mono text-xs font-bold uppercase hover:bg-[#e04b00] disabled:opacity-40 cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    ENVIAR
                  </button>
                </form>
              </div>
            )}

            {/* TAB 4: OSINT + ZERO-TRACE CLOSURE */}
            {activeTab === "cierre" && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
                  <form onSubmit={handleOsintSubmit} className="md:col-span-6 bg-white border border-[#0a0a0c] p-5 space-y-3.5">
                    <div className="font-mono text-xs uppercase tracking-[0.1em] text-[#ff5500] font-bold flex items-center gap-2">
                      <Globe className="w-4 h-4" />
                      REVISAR FILTRACIONES (OSINT · $0)
                    </div>
                    <p className="text-xs text-[#52525b] leading-relaxed">
                      Verifica en vivo en <strong>XposedOrNot</strong> si el correo del cliente apareció en brechas públicas.
                    </p>
                    <input
                      type="email"
                      required
                      disabled={isDemo}
                      value={osintEmail}
                      onChange={(e) => setOsintEmail(e.target.value)}
                      placeholder="ejemplo@correo.com"
                      className="w-full bg-[#f6f5f0] border border-[#d6d4cb] focus:border-[#0a0a0c] px-3 py-2.5 font-mono text-xs focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={isDemo || busy !== null || !osintEmail.trim()}
                      className="w-full py-2.5 px-3 bg-[#0a0a0c] text-[#ccff00] font-mono text-xs font-bold uppercase hover:bg-[#ff5500] hover:text-white disabled:opacity-40 cursor-pointer inline-flex items-center justify-center gap-2"
                    >
                      {busy === "osint" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Globe className="w-4 h-4" />}
                      {busy === "osint" ? "CONSULTANDO..." : "VERIFICAR CORREO EN VIVO"}
                    </button>
                  </form>

                  <div className="md:col-span-6 bg-[#0e0e12] text-[#f6f5f0] border border-[#0a0a0c] p-5 hard-shadow-accent space-y-3.5">
                    <div className="font-mono text-xs uppercase tracking-[0.1em] text-[#ccff00] font-bold flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4" />
                      SELLAR CERTIFICADO CERO HUELLA
                    </div>
                    <p className="text-xs text-[#a1a1aa] leading-relaxed">
                      Marca las 5 fases completadas y publica el sello criptográfico SHA-256 para el cliente.
                    </p>
                    <label className="block font-mono text-[10px] text-[#a1a1aa] uppercase">
                      Archivos temporales removidos
                      <input
                        type="number"
                        min={0}
                        max={999}
                        disabled={isDemo}
                        value={removedCount}
                        onChange={(e) => setRemovedCount(e.target.value)}
                        className="mt-1 w-full bg-[#16161c] border border-[#343440] px-3 py-2 text-xs text-white font-mono"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={isDemo || busy !== null}
                      onClick={() =>
                        patchCase(
                          "cert",
                          { action: "issue_certificate", removedArtifactsCount: Number(removedCount) || 0 },
                          "Certificado Cero Huella SHA-256 emitido.",
                        )
                      }
                      className="w-full py-2.5 px-4 bg-[#ccff00] text-[#0a0a0c] font-mono text-xs font-bold uppercase hover:bg-[#ff5500] hover:text-white transition-colors cursor-pointer disabled:opacity-40"
                    >
                      {busy === "cert" ? "SELLANDO..." : "EMITIR CERTIFICADO SHA-256"}
                    </button>
                    <div className="bg-[#16161c] border border-[#25252d] p-2.5 font-mono text-[10px] break-all text-[#ccff00]">
                      {activeCase.zeroTraceCertificate.sha256}
                    </div>
                  </div>
                </div>

                <details className="bg-white border border-[#0a0a0c] p-4">
                  <summary className="font-mono text-xs font-bold uppercase cursor-pointer flex items-center gap-2">
                    <Terminal className="w-4 h-4 text-[#ff5500]" />
                    Avanzado: Generar comando SSH adicional vía Tailscale tsnet (opcional)
                  </summary>
                  <div className="mt-3 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="password"
                        value={tsAuthKey}
                        onChange={(e) => setTsAuthKey(e.target.value)}
                        placeholder="tskey-auth-efimera..."
                        className="bg-[#f6f5f0] border border-[#d6d4cb] px-3 py-2 font-mono text-xs focus:outline-none focus:border-[#0a0a0c]"
                      />
                      <input
                        type="text"
                        value={operatorPubKey}
                        onChange={(e) => setOperatorPubKey(e.target.value)}
                        placeholder="ssh-ed25519 AAAA..."
                        className="bg-[#f6f5f0] border border-[#d6d4cb] px-3 py-2 font-mono text-xs focus:outline-none focus:border-[#0a0a0c]"
                      />
                    </div>
                    <pre className="bg-[#0e0e12] text-[#ccff00] p-3 font-mono text-[11px] overflow-x-auto whitespace-pre-wrap break-all">
                      {buildTsnetCommand()}
                    </pre>
                    <button
                      type="button"
                      onClick={() => void handleCopyTsnetCmd()}
                      className="px-4 py-2 bg-[#f6f5f0] border border-[#0a0a0c] font-mono text-xs font-bold uppercase hover:bg-[#0a0a0c] hover:text-white transition-colors cursor-pointer inline-flex items-center gap-2"
                    >
                      {copiedCmd ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                      {copiedCmd ? "COMANDO COPIADO" : "COPIAR COMANDO"}
                    </button>
                  </div>
                </details>
              </div>
            )}
          </section>
        )}
      </div>

      {/* True Fullscreen Remote Desktop Overlay (Direct Mouse + Keyboard Capture) */}
      {activeCase && bridge?.connected && (
        <FullscreenRemoteModal
          open={fullscreenOpen}
          caseId={activeCase.id}
          hostname={bridge.hostname}
          username={bridge.username}
          controlEnabledByClient={bridge.controlEnabled}
          frameSrc={frameSrc}
          width={bridge.latestMeta?.width}
          height={bridge.latestMeta?.height}
          seq={bridge.latestMeta?.seq}
          onSendInput={sendRemoteInput}
          onClose={closeFullscreenControl}
        />
      )}
    </div>
  );
}
