"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Bot,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  FastForward,
  FileUp,
  Globe,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import type { EvidenceRecord, RescueCase } from "@/lib/types";

type ActionKey =
  | "refresh"
  | "advance"
  | "import"
  | "evidence"
  | "osint"
  | "copilot"
  | "playbook"
  | "apply_verdict"
  | "cert"
  | null;

type WorkspaceTab = "evidencia" | "viernes" | "remoto" | "cierre";

interface ChatTurn {
  role: "user" | "viernes";
  text: string;
  engine?: string;
}

const SAFE_PLAYBOOKS = [
  {
    id: "check_defender",
    label: "Revisar Microsoft Defender",
    desc: "Verifica antivirus activo, protección en tiempo real y exclusiones.",
  },
  {
    id: "check_onedrive_paths",
    label: "Revisar Rutas OneDrive",
    desc: "Detecta si el Escritorio o Documentos fueron movidos por OneDrive KFM.",
  },
  {
    id: "check_disk_health",
    label: "Salud y Espacio Disco C:",
    desc: "Revisa espacio libre para proteger sectores antes de recuperar archivos.",
  },
  {
    id: "list_startup_apps",
    label: "Programas de Inicio",
    desc: "Lista aplicaciones configuradas para arrancar con Windows (HKCU\\Run).",
  },
  {
    id: "check_vss_status",
    label: "Copias de Seguridad (VSS)",
    desc: "Comprueba si existen puntos de restauración / Shadow Copies disponibles.",
  },
] as const;

const COPILOT_SHORTCUTS = [
  {
    label: "¿Qué encontró el diagnóstico?",
    prompt: "Analiza las evidencias reales de este caso y dime qué debemos atender primero.",
  },
  {
    label: "Redactar veredicto para el cliente",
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
  const [searchTerm, setSearchTerm] = useState("");

  const normalizedInitial = initialCaseId?.trim().toUpperCase();
  const initialSelected =
    (normalizedInitial && initialCases.find((c) => c.id.toUpperCase() === normalizedInitial)?.id) ||
    initialCases.find((c) => c.id !== "VR-2026-DEMO")?.id ||
    initialCases[0]?.id ||
    "VR-2026-DEMO";

  const [selectedId, setSelectedId] = useState<string>(initialSelected);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("evidencia");
  const [busy, setBusy] = useState<ActionKey>(null);
  const [okBanner, setOkBanner] = useState("");
  const [errBanner, setErrBanner] = useState("");

  // Evidence / Import collapsible drawers
  const [showAddEvidence, setShowAddEvidence] = useState(false);
  const [showImportTxt, setShowImportTxt] = useState(false);
  const [triageText, setTriageText] = useState("");
  const [evCategory, setEvCategory] = useState("");
  const [evVerdict, setEvVerdict] = useState<EvidenceRecord["verdict"]>("clean");
  const [evDetail, setEvDetail] = useState("");

  // Viernes AI Copilot thread per session
  const [copilotPrompt, setCopilotPrompt] = useState("");
  const [chatHistory, setChatHistory] = useState<ChatTurn[]>([]);
  const [runningPlaybookId, setRunningPlaybookId] = useState<string | null>(null);
  const [playbookOutput, setPlaybookOutput] = useState("");
  const [lastPlaybook, setLastPlaybook] = useState("");

  // OSINT & Remote tsnet
  const [osintEmail, setOsintEmail] = useState("");
  const [tsAuthKey, setTsAuthKey] = useState("");
  const [operatorPubKey, setOperatorPubKey] = useState("");
  const [copiedCmd, setCopiedCmd] = useState(false);

  // Zero-trace closure
  const [removedCount, setRemovedCount] = useState("12");

  const activeCase = cases.find((c) => c.id === selectedId) || cases[0];
  const isDemo = activeCase?.id === "VR-2026-DEMO";

  const filteredCases = cases.filter((c) => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    return (
      c.id.toLowerCase().includes(q) ||
      c.clientAlias.toLowerCase().includes(q) ||
      c.categoryLabel.toLowerCase().includes(q)
    );
  });

  function flashSuccess(msg: string) {
    setOkBanner(msg);
    setTimeout(() => setOkBanner(""), 4000);
  }

  async function refreshCases() {
    if (busy) return;
    setBusy("refresh");
    setErrBanner("");
    try {
      const res = await fetch("/api/cases", { cache: "no-store" });
      const data = (await res.json()) as { ok?: boolean; cases?: RescueCase[] };
      if (!res.ok || !data.ok || !data.cases) {
        throw new Error("No se pudo actualizar la lista de casos.");
      }
      setCases(data.cases);
      flashSuccess(`Casos sincronizados (${data.cases.length} activos).`);
    } catch (err) {
      setErrBanner(err instanceof Error ? err.message : "Error de red al actualizar.");
    } finally {
      setBusy(null);
    }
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
          ? "OSINT listo: 0 brechas públicas encontradas (guardado en Evidencia)."
          : `OSINT listo: ${data.breachCount} brecha(s) detectada(s) y guardada(s) en Evidencia.`,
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
      // Clipboard fallback ignored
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

  async function runSafePlaybook(playbookId: string, label: string) {
    if (!activeCase || busy) return;
    setBusy("playbook");
    setRunningPlaybookId(playbookId);
    setErrBanner("");
    setOkBanner("");
    try {
      const res = await fetch(`/api/cases/${encodeURIComponent(activeCase.id)}/playbook`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playbookId }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        output?: string;
        rescueCase?: RescueCase;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.rescueCase) {
        throw new Error(data.error || "No se pudo ejecutar el diagnóstico.");
      }
      const next = data.rescueCase;
      setCases((prev) => prev.map((c) => (c.id === next.id ? next : c)));
      setLastPlaybook(label);
      setPlaybookOutput(data.output || "(sin salida)");
      flashSuccess(`"${label}" ejecutado y guardado en la pestaña Evidencia.`);
    } catch (err) {
      setErrBanner(err instanceof Error ? err.message : "Error ejecutando diagnóstico.");
    } finally {
      setBusy(null);
      setRunningPlaybookId(null);
    }
  }

  const attentionCount = activeCase
    ? activeCase.evidence.filter((e) => e.verdict === "attention").length
    : 0;
  const cleanCount = activeCase
    ? activeCase.evidence.filter((e) => e.verdict === "clean" || e.verdict === "remediated").length
    : 0;
  const completedPhases = activeCase
    ? activeCase.phases.filter((p) => p.status === "completed").length
    : 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* LEFT SIDEBAR (3 cols): Compact Case Queue + Live Sync */}
      <aside className="lg:col-span-3 bg-white border border-[#0a0a0c] hard-shadow">
        <div className="p-3.5 border-b border-[#0a0a0c] bg-[#0e0e12] text-[#f6f5f0] flex items-center justify-between gap-2">
          <span className="font-mono text-xs font-bold uppercase tracking-[0.08em]">
            CASOS ({cases.length})
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={refreshCases}
              disabled={busy !== null}
              title="Actualizar casos en vivo"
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
              placeholder="Buscar código o cliente..."
              className="w-full bg-white border border-[#d6d4cb] pl-8 pr-2.5 py-1.5 text-xs focus:outline-none focus:border-[#0a0a0c]"
            />
          </div>
        </div>

        <div className="divide-y divide-[#e4e2d9] max-h-[620px] overflow-y-auto">
          {filteredCases.map((c) => {
            const done = c.phases.filter((p) => p.status === "completed").length;
            const alerts = c.evidence.filter((e) => e.verdict === "attention").length;
            const selected = c.id === activeCase?.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setSelectedId(c.id);
                  setChatHistory([]);
                  setPlaybookOutput("");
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
                      c.zeroTraceCertificate.status === "issued"
                        ? "bg-[#15803d] text-white"
                        : alerts > 0
                          ? "bg-[#ff5500] text-white"
                          : selected
                            ? "bg-[#27272a] text-[#d4d4d8]"
                            : "bg-[#f4f4f5] text-[#52525b]"
                    }`}
                  >
                    {c.zeroTraceCertificate.status === "issued"
                      ? "SELLADO"
                      : alerts > 0
                        ? `${alerts} ALERTA`
                        : `${done}/5`}
                  </span>
                </div>
                <div className="text-xs font-bold leading-snug line-clamp-1">{c.categoryLabel}</div>
                <div className={`font-mono text-[10px] mt-1 ${selected ? "text-[#a1a1aa]" : "text-[#71717a]"}`}>
                  {c.clientAlias} · {c.evidence.length} ev.
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* RIGHT MAIN WORKSPACE (9 cols) */}
      {activeCase && (
        <section className="lg:col-span-9 space-y-4">
          {/* Top Compact Case Summary + Phase Strip */}
          <div className="bg-white border border-[#0a0a0c] p-5 hard-shadow space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                  <span className="px-2 py-0.5 bg-[#0a0a0c] text-[#ccff00] font-bold">
                    {activeCase.id}
                  </span>
                  <span className="px-2 py-0.5 bg-[#ff5500] text-white font-bold">
                    {completedPhases}/5 FASES
                  </span>
                  <span className="text-[#52525b]">
                    {activeCase.clientAlias} · {activeCase.os.toUpperCase()}
                  </span>
                </div>
                <h1 className="text-xl sm:text-2xl font-bold tracking-[-0.03em] mt-1.5">
                  {activeCase.categoryLabel}
                </h1>
              </div>

              <div className="flex flex-wrap gap-2">
                <Link
                  href={`/caso/${activeCase.id}`}
                  target="_blank"
                  className="px-3 py-2 border border-[#0a0a0c] bg-[#f6f5f0] font-mono text-xs font-bold uppercase inline-flex items-center gap-1.5 hover:bg-[#0a0a0c] hover:text-white transition-colors"
                >
                  VER COMO CLIENTE
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
                {!isDemo && completedPhases < 5 && (
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() =>
                      patchCase("advance", { action: "advance_phase" }, "Fase avanzada correctamente.")
                    }
                    className="px-3.5 py-2 bg-[#ff5500] text-white border border-[#0a0a0c] font-mono text-xs font-bold uppercase inline-flex items-center gap-1.5 hover:bg-[#e04b00] disabled:opacity-60 cursor-pointer"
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

            {/* 5-Phase visual bar */}
            <div className="grid grid-cols-5 gap-1.5">
              {activeCase.phases.map((p) => (
                <div
                  key={p.code}
                  className={`px-2.5 py-2 border font-mono text-[10px] sm:text-[11px] ${
                    p.status === "completed"
                      ? "bg-[#0e0e12] text-[#ccff00] border-[#0a0a0c]"
                      : p.status === "active"
                        ? "bg-[#fff7ed] text-[#ff5500] border-[#ff5500] font-bold"
                        : "bg-[#f6f5f0] text-[#71717a] border-[#d6d4cb]"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span>0{p.index}</span>
                    {p.status === "completed" && <CheckCircle2 className="w-3 h-3" />}
                  </div>
                  <div className="truncate mt-0.5">{p.code}</div>
                </div>
              ))}
            </div>

            {/* Feedback Banners */}
            {okBanner && (
              <div className="p-3 bg-[#dcfce7] border border-[#15803d] font-mono text-xs text-[#166534] flex items-center gap-2">
                <Check className="w-4 h-4 shrink-0" />
                {okBanner}
              </div>
            )}
            {errBanner && (
              <div className="p-3 bg-[#fef2f2] border border-[#b91c1c] font-mono text-xs text-[#b91c1c] flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                {errBanner}
              </div>
            )}
            {isDemo && (
              <div className="p-3 bg-[#f6f5f0] border border-[#d6d4cb] text-xs text-[#52525b]">
                Estás viendo el caso de ejemplo <strong className="text-[#0a0a0c]">VR-2026-DEMO</strong> (solo lectura). Selecciona cualquier otro caso a la izquierda para usar Viernes IA y los Comandos.
              </div>
            )}
          </div>

          {/* 4-TAB NAVIGATION BAR */}
          <nav className="grid grid-cols-2 sm:grid-cols-4 gap-2" aria-label="Secciones del operador">
            <button
              type="button"
              onClick={() => setActiveTab("evidencia")}
              className={`px-3 py-3 border border-[#0a0a0c] font-mono text-xs font-bold uppercase text-left transition-colors cursor-pointer flex items-center justify-between ${
                activeTab === "evidencia"
                  ? "bg-[#0a0a0c] text-[#ccff00] hard-shadow-accent"
                  : "bg-white text-[#0a0a0c] hover:bg-[#f6f5f0]"
              }`}
            >
              <span className="flex items-center gap-2">
                <ClipboardList className="w-4 h-4 shrink-0" />
                1. Evidencia
              </span>
              <span className="text-[10px] px-1.5 py-0.5 bg-[#ff5500] text-white">
                {activeCase.evidence.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("viernes")}
              className={`px-3 py-3 border border-[#0a0a0c] font-mono text-xs font-bold uppercase text-left transition-colors cursor-pointer flex items-center justify-between ${
                activeTab === "viernes"
                  ? "bg-[#0a0a0c] text-[#ccff00] hard-shadow-accent"
                  : "bg-white text-[#0a0a0c] hover:bg-[#f6f5f0]"
              }`}
            >
              <span className="flex items-center gap-2">
                <Bot className="w-4 h-4 shrink-0" />
                2. Viernes + Comandos
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("remoto")}
              className={`px-3 py-3 border border-[#0a0a0c] font-mono text-xs font-bold uppercase text-left transition-colors cursor-pointer flex items-center justify-between ${
                activeTab === "remoto"
                  ? "bg-[#0a0a0c] text-[#ccff00] hard-shadow-accent"
                  : "bg-white text-[#0a0a0c] hover:bg-[#f6f5f0]"
              }`}
            >
              <span className="flex items-center gap-2">
                <Globe className="w-4 h-4 shrink-0" />
                3. Remoto y OSINT
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("cierre")}
              className={`px-3 py-3 border border-[#0a0a0c] font-mono text-xs font-bold uppercase text-left transition-colors cursor-pointer flex items-center justify-between ${
                activeTab === "cierre"
                  ? "bg-[#0a0a0c] text-[#ccff00] hard-shadow-accent"
                  : "bg-white text-[#0a0a0c] hover:bg-[#f6f5f0]"
              }`}
            >
              <span className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                4. Cerrar Caso
              </span>
              {activeCase.zeroTraceCertificate.status === "issued" && (
                <CheckCircle2 className="w-4 h-4 text-[#15803d]" />
              )}
            </button>
          </nav>

          {/* TAB 1: LIVE EVIDENCE + VERDICT + QUICK ACTIONS */}
          {activeTab === "evidencia" && (
            <div className="space-y-4">
              {/* Executive Verdict + Quick Stats */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                <div className="md:col-span-8 bg-white border border-[#0a0a0c] p-5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#52525b] font-bold">
                      VEREDICTO ACTUAL VISIBLE AL CLIENTE
                    </span>
                    {!isDemo && (
                      <button
                        type="button"
                        onClick={() => setActiveTab("viernes")}
                        className="font-mono text-[10px] font-bold uppercase text-[#ff5500] hover:underline cursor-pointer"
                      >
                        MEJORAR CON VIERNES IA →
                      </button>
                    )}
                  </div>
                  <p className="text-sm text-[#18181b] leading-relaxed">{activeCase.aiSummary}</p>
                </div>

                <div className="md:col-span-4 bg-[#0e0e12] text-[#f6f5f0] border border-[#0a0a0c] p-5 flex flex-col justify-between gap-3">
                  <div className="font-mono text-[11px] uppercase text-[#a1a1aa]">
                    RESUMEN DEL EXPEDIENTE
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
                  {!isDemo && (
                    <button
                      type="button"
                      onClick={() => setActiveTab("viernes")}
                      className="w-full py-2 bg-[#ff5500] text-white font-mono text-[11px] font-bold uppercase hover:bg-[#e04b00] cursor-pointer"
                    >
                      EJECUTAR COMANDOS / VIERNES →
                    </button>
                  )}
                </div>
              </div>

              {/* Full Live Evidence Ledger */}
              <div className="bg-white border border-[#0a0a0c] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#d6d4cb] pb-3">
                  <div>
                    <h2 className="font-mono text-xs font-bold uppercase tracking-[0.1em]">
                      EVIDENCIA VERIFICADA EN VIVO ({activeCase.evidence.length})
                    </h2>
                    <p className="text-xs text-[#52525b] mt-0.5">
                      Todo lo que envía VindorRescue.exe, los comandos o OSINT aparece aquí al instante.
                    </p>
                  </div>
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

                {/* Collapsible Manual Evidence Form */}
                {!isDemo && showAddEvidence && (
                  <form
                    onSubmit={handleEvidenceSubmit}
                    className="p-4 bg-[#f6f5f0] border border-[#0a0a0c] space-y-3"
                  >
                    <div className="font-mono text-[11px] font-bold uppercase text-[#ff5500]">
                      NUEVA EVIDENCIA MANUAL
                    </div>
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

                {/* Collapsible Import .txt Form */}
                {!isDemo && showImportTxt && (
                  <form
                    onSubmit={handleImportSubmit}
                    className="p-4 bg-[#f6f5f0] border border-[#0a0a0c] space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold uppercase text-[#ff5500]">
                        IMPORTAR REPORTE VINDOR_TRIAJE_*.TXT
                      </span>
                      <label className="px-3 py-1 bg-white border border-[#0a0a0c] font-mono text-[11px] font-bold uppercase cursor-pointer hover:bg-[#0a0a0c] hover:text-white">
                        SELECCIONAR ARCHIVO .TXT
                        <input
                          type="file"
                          accept=".txt,.log"
                          onChange={handleFileUpload}
                          className="hidden"
                        />
                      </label>
                    </div>
                    <textarea
                      rows={4}
                      value={triageText}
                      onChange={(e) => setTriageText(e.target.value)}
                      placeholder="Pega aquí el contenido del archivo .txt generado por el kit..."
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

                {/* Evidence Rows */}
                <div className="divide-y divide-[#e4e2d9]">
                  {activeCase.evidence.map((ev) => {
                    const meta = verdictMeta(ev.verdict);
                    return (
                      <div key={ev.id} className="py-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] font-bold text-[#0a0a0c]">
                              {ev.category}
                            </span>
                            <span className="font-mono text-[10px] text-[#71717a]">{ev.id}</span>
                          </div>
                          <p className="text-xs sm:text-sm text-[#27272a] leading-relaxed">
                            {ev.detail}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 self-start font-mono text-[10px] font-bold uppercase px-2 py-0.5 border ${meta.cls}`}
                        >
                          {meta.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: VIERNES IA COPILOT + SAFE ALLOWLISTED COMMANDS */}
          {activeTab === "viernes" && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Left 7 cols: Conversational Viernes Copilot */}
              <div className="lg:col-span-7 bg-[#0e0e12] text-[#f6f5f0] border border-[#0a0a0c] p-5 hard-shadow-accent space-y-4">
                <div className="flex items-center justify-between border-b border-[#25252d] pb-3">
                  <div>
                    <div className="font-mono text-xs uppercase tracking-[0.1em] text-[#ccff00] font-bold flex items-center gap-2">
                      <Bot className="w-4 h-4" />
                      VIERNES COPILOTO IA
                    </div>
                    <p className="text-xs text-[#a1a1aa] mt-0.5">
                      Analiza este caso en vivo usando tu GPU local (Ollama · $0).
                    </p>
                  </div>
                  <span className="font-mono text-[10px] px-2 py-0.5 bg-[#1b1b22] border border-[#343440] text-[#ccff00]">
                    CONECTADO
                  </span>
                </div>

                {/* 3 Plain-Spanish 1-Click Shortcuts */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {COPILOT_SHORTCUTS.map((sc) => (
                    <button
                      key={sc.label}
                      type="button"
                      disabled={busy !== null || isDemo}
                      onClick={() => askViernesCopilot(sc.prompt)}
                      className="p-2.5 bg-[#16161c] border border-[#343440] text-left text-xs text-[#f4f4f0] hover:border-[#ccff00] hover:text-[#ccff00] transition-colors cursor-pointer disabled:opacity-40"
                    >
                      {sc.label}
                    </button>
                  ))}
                </div>

                {/* Chat Thread */}
                <div className="bg-[#14141a] border border-[#25252d] p-4 min-h-[220px] max-h-[360px] overflow-y-auto space-y-3">
                  {chatHistory.length === 0 ? (
                    <div className="text-xs text-[#8e8e9c] space-y-2 py-6 text-center">
                      <p className="font-mono text-[#ccff00]">
                        Viernes está listo para ayudarte con {activeCase.id}.
                      </p>
                      <p>
                        Haz clic en uno de los 3 botones de arriba o escribe una pregunta abajo.
                      </p>
                    </div>
                  ) : (
                    chatHistory.map((turn, idx) => (
                      <div
                        key={idx}
                        className={`p-3 text-xs leading-relaxed ${
                          turn.role === "user"
                            ? "bg-[#1f1f29] border border-[#343440] text-[#e4e4e7] ml-6"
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
                                "Veredicto actualizado y visible para el cliente en /caso.",
                              )
                            }
                            className="px-2.5 py-1 bg-[#ccff00] text-[#0a0a0c] font-mono text-[10px] font-bold uppercase hover:bg-[#ff5500] hover:text-white transition-colors cursor-pointer"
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
                      Viernes está analizando la evidencia del caso...
                    </div>
                  )}
                </div>

                {/* Chat Input */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    askViernesCopilot();
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    disabled={isDemo || busy !== null}
                    value={copilotPrompt}
                    onChange={(e) => setCopilotPrompt(e.target.value)}
                    placeholder={
                      isDemo
                        ? "Selecciona un caso real para consultar a Viernes"
                        : "Escríbele a Viernes (ej. ¿Es seguro cerrar este caso?)..."
                    }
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

              {/* Right 5 cols: Safe Diagnostic Playbooks (1-Click Cards) */}
              <div className="lg:col-span-5 bg-white border border-[#0a0a0c] p-5 space-y-3.5">
                <div className="border-b border-[#d6d4cb] pb-3">
                  <div className="font-mono text-xs uppercase tracking-[0.1em] text-[#ff5500] font-bold flex items-center gap-1.5">
                    <Play className="w-3.5 h-3.5" />
                    COMANDOS SEGUROS (1 CLIC)
                  </div>
                  <p className="text-xs text-[#52525b] mt-1">
                    Diagnósticos de solo lectura aprobados. El resultado se guarda directo en la Evidencia del caso.
                  </p>
                </div>

                <div className="space-y-2">
                  {SAFE_PLAYBOOKS.map((pb) => {
                    const isThisRunning = runningPlaybookId === pb.id;
                    return (
                      <button
                        key={pb.id}
                        type="button"
                        disabled={isDemo || busy !== null}
                        onClick={() => runSafePlaybook(pb.id, pb.label)}
                        className="w-full text-left p-3 bg-[#f6f5f0] border border-[#0a0a0c] hover:bg-[#0a0a0c] hover:text-[#f6f5f0] transition-colors cursor-pointer disabled:opacity-40 group"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-bold group-hover:text-[#ccff00]">
                            {pb.label}
                          </span>
                          {isThisRunning ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#ff5500]" />
                          ) : (
                            <Play className="w-3.5 h-3.5 text-[#ff5500]" />
                          )}
                        </div>
                        <div className="text-[11px] text-[#52525b] group-hover:text-[#a1a1aa] mt-0.5">
                          {pb.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {playbookOutput && (
                  <div className="pt-2 space-y-1.5">
                    <div className="flex items-center justify-between font-mono text-[10px] uppercase text-[#52525b]">
                      <span>RESULTADO: {lastPlaybook}</span>
                      <button
                        type="button"
                        onClick={() => setActiveTab("evidencia")}
                        className="text-[#ff5500] font-bold hover:underline cursor-pointer"
                      >
                        VER EN EVIDENCIA →
                      </button>
                    </div>
                    <pre className="bg-[#0e0e12] text-[#ccff00] p-3 font-mono text-[11px] max-h-48 overflow-auto whitespace-pre-wrap">
                      {playbookOutput}
                    </pre>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: REMOTE TSNET + LIVE OSINT BREACH CHECK */}
          {activeTab === "remoto" && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
              <form
                onSubmit={handleOsintSubmit}
                className="md:col-span-5 bg-white border border-[#0a0a0c] p-5 space-y-3.5"
              >
                <div className="font-mono text-xs uppercase tracking-[0.1em] text-[#ff5500] font-bold flex items-center gap-2">
                  <Globe className="w-4 h-4" />
                  REVISAR FILTRACIONES (OSINT · $0)
                </div>
                <p className="text-xs text-[#52525b] leading-relaxed">
                  Escribe el correo del cliente para verificar en vivo en <strong>XposedOrNot</strong> si estuvo expuesto en brechas públicas. Se guarda automáticamente en Evidencia.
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
                  {busy === "osint" ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Globe className="w-4 h-4" />
                  )}
                  {busy === "osint" ? "CONSULTANDO..." : "VERIFICAR CORREO EN VIVO"}
                </button>
              </form>

              <div className="md:col-span-7 bg-white border border-[#0a0a0c] p-5 space-y-3.5">
                <div className="font-mono text-xs uppercase tracking-[0.1em] font-bold flex items-center gap-2">
                  <Terminal className="w-4 h-4 text-[#ff5500]" />
                  TÚNEL REMOTO CIFRADO (TSNET + SSH)
                </div>
                <p className="text-xs text-[#52525b] leading-relaxed">
                  Si necesitas conectarte al equipo del cliente sin instalar TeamViewer ni OpenSSH:
                  1) Genera una AuthKey efímera en Tailscale, 2) Pégala abajo con tu llave SSH pública (no se guarda en disco), 3) Copia y pásale el comando o pégalo en <code className="font-mono">VindorRescue.exe</code>.
                </p>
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
                  onClick={handleCopyTsnetCmd}
                  className="px-4 py-2 bg-[#f6f5f0] border border-[#0a0a0c] font-mono text-xs font-bold uppercase hover:bg-[#0a0a0c] hover:text-white transition-colors cursor-pointer inline-flex items-center gap-2"
                >
                  {copiedCmd ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  {copiedCmd ? "COMANDO COPIADO" : "COPIAR COMANDO"}
                </button>
              </div>
            </div>
          )}

          {/* TAB 4: ZERO-TRACE CLOSURE & SHA-256 CERTIFICATE */}
          {activeTab === "cierre" && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
              <div className="md:col-span-7 bg-white border border-[#0a0a0c] p-6 space-y-4">
                <div className="font-mono text-xs uppercase tracking-[0.1em] font-bold">
                  CHECKLIST ANTES DE CERRAR ({activeCase.id})
                </div>
                <ul className="space-y-2.5 text-sm">
                  <li className="flex items-center justify-between p-3 bg-[#f6f5f0] border border-[#d6d4cb]">
                    <span>Evidencias registradas en el caso</span>
                    <span className="font-mono text-xs font-bold">{activeCase.evidence.length} registros</span>
                  </li>
                  <li className="flex items-center justify-between p-3 bg-[#f6f5f0] border border-[#d6d4cb]">
                    <span>Alertas pendientes por revisar</span>
                    <span
                      className={`font-mono text-xs font-bold ${
                        attentionCount > 0 ? "text-[#ff5500]" : "text-[#15803d]"
                      }`}
                    >
                      {attentionCount} alertas
                    </span>
                  </li>
                  <li className="flex items-center justify-between p-3 bg-[#f6f5f0] border border-[#d6d4cb]">
                    <span>Estado actual del certificado</span>
                    <span className="font-mono text-xs font-bold uppercase">
                      {activeCase.zeroTraceCertificate.status === "issued" ? "EMITIDO" : "PENDIENTE"}
                    </span>
                  </li>
                </ul>
                <Link
                  href={`/caso/${activeCase.id}`}
                  target="_blank"
                  className="inline-flex items-center gap-2 px-4 py-2.5 border border-[#0a0a0c] bg-[#f6f5f0] font-mono text-xs font-bold uppercase hover:bg-[#0a0a0c] hover:text-white"
                >
                  ABRIR PORTAL DEL CLIENTE / EXPORTAR PDF
                  <ArrowUpRight className="w-4 h-4" />
                </Link>
              </div>

              <div className="md:col-span-5 bg-[#0e0e12] text-[#f6f5f0] border border-[#0a0a0c] p-6 hard-shadow-accent space-y-4">
                <div className="font-mono text-xs uppercase tracking-[0.1em] text-[#ccff00] font-bold flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4" />
                  SELLAR CERTIFICADO CERO HUELLA
                </div>
                <p className="text-xs text-[#a1a1aa] leading-relaxed">
                  Al emitir el certificado, las 5 fases se marcan como completadas y el cliente ve el sello SHA-256 definitivo en su portal.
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
                    className="mt-1.5 w-full bg-[#16161c] border border-[#343440] px-3 py-2 text-xs text-white font-mono"
                  />
                </label>
                <button
                  type="button"
                  disabled={isDemo || busy !== null}
                  onClick={() =>
                    patchCase(
                      "cert",
                      {
                        action: "issue_certificate",
                        removedArtifactsCount: Number(removedCount) || 0,
                      },
                      "Certificado Cero Huella SHA-256 emitido y publicado.",
                    )
                  }
                  className="w-full py-3 px-4 bg-[#ccff00] text-[#0a0a0c] font-mono text-xs font-bold uppercase hover:bg-[#ff5500] hover:text-white transition-colors cursor-pointer disabled:opacity-40"
                >
                  {busy === "cert" ? "SELLANDO..." : "EMITIR CERTIFICADO SHA-256"}
                </button>
                <div className="bg-[#16161c] border border-[#25252d] p-3 font-mono text-[10px] space-y-1">
                  <div className="text-[#8e8e9c]">SELLO ACTUAL</div>
                  <div className="text-[#ccff00] break-all">
                    {activeCase.zeroTraceCertificate.sha256}
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
