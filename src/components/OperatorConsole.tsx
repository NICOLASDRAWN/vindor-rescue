"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Bot,
  Check,
  CheckCircle2,
  Copy,
  FastForward,
  FileUp,
  Globe,
  Loader2,
  Play,
  Plus,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import type { EvidenceRecord, RescueCase } from "@/lib/types";

type ActionKey = "advance" | "import" | "evidence" | "osint" | "copilot" | "playbook" | "apply_verdict" | "cert" | null;

const SAFE_PLAYBOOKS = [
  { id: "check_defender", label: "Defender" },
  { id: "check_onedrive_paths", label: "Rutas OneDrive KFM" },
  { id: "check_disk_health", label: "Salud Disco C:" },
  { id: "list_startup_apps", label: "Inicio HKCU/Run" },
  { id: "check_vss_status", label: "Estado VSS" },
] as const;

const COPILOT_CHIPS = [
  "Analiza la evidencia real de este caso y dime qué revisar primero.",
  "Redacta un veredicto ejecutivo claro y tranquilizador para el cliente.",
  "Dame los pasos seguros para recuperar carpetas si fue OneDrive KFM o VSS.",
];

export function OperatorConsole({ initialCases }: { initialCases: RescueCase[] }) {
  const [cases, setCases] = useState<RescueCase[]>(initialCases);
  const [selectedId, setSelectedId] = useState<string>(
    initialCases.find((c) => c.id !== "VR-2026-DEMO")?.id || initialCases[0]?.id || "VR-2026-DEMO",
  );
  const [busy, setBusy] = useState<ActionKey>(null);
  const [okBanner, setOkBanner] = useState("");
  const [errBanner, setErrBanner] = useState("");

  // Import triage form
  const [triageText, setTriageText] = useState("");

  // Add manual evidence form
  const [evCategory, setEvCategory] = useState("");
  const [evVerdict, setEvVerdict] = useState<EvidenceRecord["verdict"]>("clean");
  const [evDetail, setEvDetail] = useState("");
  const [removedCount, setRemovedCount] = useState("12");

  // OSINT XposedOrNot ($0) check
  const [osintEmail, setOsintEmail] = useState("");

  // 1-click tsnet remote session generator (kept in browser RAM only, never saved to disk)
  const [tsAuthKey, setTsAuthKey] = useState("");
  const [operatorPubKey, setOperatorPubKey] = useState("");
  const [copiedCmd, setCopiedCmd] = useState(false);

  // Viernes AI Copilot inside /operador
  const [copilotPrompt, setCopilotPrompt] = useState("");
  const [copilotReply, setCopilotReply] = useState("");
  const [copilotEngine, setCopilotEngine] = useState("");

  // Safe allowlisted playbooks output
  const [playbookOutput, setPlaybookOutput] = useState("");
  const [lastPlaybook, setLastPlaybook] = useState("");

  const activeCase = cases.find((c) => c.id === selectedId) || cases[0];
  const isDemo = activeCase?.id === "VR-2026-DEMO";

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
      setOkBanner(successMsg);
      setTimeout(() => setOkBanner(""), 3500);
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
    reader.onload = () => {
      setTriageText(String(reader.result || ""));
    };
    reader.readAsText(file);
  }

  async function handleImportSubmit(ev: FormEvent) {
    ev.preventDefault();
    if (!triageText.trim()) return;
    await patchCase(
      "import",
      { action: "import_triage", triageText },
      "Reporte solo-lectura analizado e importado al Libro de Evidencia.",
    );
    setTriageText("");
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
      "Evidencia agregada al expediente del caso.",
    );
    setEvCategory("");
    setEvDetail("");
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
      setOkBanner(
        data.breachCount === 0
          ? "OSINT completado: 0 brechas públicas encontradas (guardado en EV-OSINT)."
          : `OSINT completado: ${data.breachCount} brecha(s) registrada(s) en EV-OSINT.`,
      );
      setOsintEmail("");
      setTimeout(() => setOkBanner(""), 4500);
    } catch (err) {
      setErrBanner(err instanceof Error ? err.message : "Error consultando brechas.");
    } finally {
      setBusy(null);
    }
  }

  function buildTsnetCommand(): string {
    if (!activeCase) return "";
    const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost:3010";
    const ak = tsAuthKey.trim() || "PEGA_AQUI_TU_TSKEY_EFIMERA";
    const pk = operatorPubKey.trim() || "PEGA_AQUI_TU_SSH_ED25519_PUB";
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
      setCopilotReply(data.reply);
      setCopilotEngine(data.engine || "ollama-local");
      if (!customPrompt) setCopilotPrompt("");
    } catch (err) {
      setErrBanner(err instanceof Error ? err.message : "Error conectando con Viernes.");
    } finally {
      setBusy(null);
    }
  }

  async function runSafePlaybook(playbookId: string, label: string) {
    if (!activeCase || busy) return;
    setBusy("playbook");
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
        throw new Error(data.error || "No se pudo ejecutar el playbook.");
      }
      const next = data.rescueCase;
      setCases((prev) => prev.map((c) => (c.id === next.id ? next : c)));
      setLastPlaybook(label);
      setPlaybookOutput(data.output || "(sin salida)");
      setOkBanner(`Playbook "${label}" verificado y guardado en el Libro de Evidencia.`);
      setTimeout(() => setOkBanner(""), 3500);
    } catch (err) {
      setErrBanner(err instanceof Error ? err.message : "Error ejecutando playbook.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left 4 cols: Case Queue */}
      <aside className="lg:col-span-4 bg-white border border-[#0a0a0c] hard-shadow">
        <div className="p-4 border-b border-[#0a0a0c] bg-[#0e0e12] text-[#f6f5f0] flex items-center justify-between">
          <span className="font-mono text-xs font-bold uppercase tracking-[0.1em]">
            CASOS ACTIVOS ({cases.length})
          </span>
          <Link
            href="/#triaje"
            className="font-mono text-[10px] px-2 py-0.5 bg-[#ff5500] text-white font-bold uppercase"
          >
            + NUEVO
          </Link>
        </div>
        <div className="divide-y divide-[#e4e2d9] max-h-[640px] overflow-y-auto">
          {cases.map((c) => {
            const done = c.phases.filter((p) => p.status === "completed").length;
            const selected = c.id === activeCase?.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setSelectedId(c.id);
                  setOkBanner("");
                  setErrBanner("");
                }}
                className={`w-full text-left p-4 transition-colors cursor-pointer ${
                  selected ? "bg-[#0a0a0c] text-[#f6f5f0]" : "bg-white hover:bg-[#f6f5f0]"
                }`}
              >
                <div className="flex items-center justify-between font-mono text-xs mb-1">
                  <span className={selected ? "text-[#ccff00] font-bold" : "font-bold text-[#0a0a0c]"}>
                    {c.id}
                  </span>
                  <span className={selected ? "text-[#ff5500]" : "text-[#52525b]"}>
                    {done}/5 FASES
                  </span>
                </div>
                <div className="text-sm font-bold leading-snug">{c.categoryLabel}</div>
                <div
                  className={`font-mono text-[11px] mt-1 ${
                    selected ? "text-[#a1a1aa]" : "text-[#52525b]"
                  }`}
                >
                  {c.clientAlias}
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Right 8 cols: Active Case Controls */}
      {activeCase && (
        <section className="lg:col-span-8 space-y-6">
          <div className="bg-white border border-[#0a0a0c] p-6 hard-shadow space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#d6d4cb] pb-4">
              <div>
                <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#ff5500] font-bold">
                  PANEL DE OPERACIÓN EN VIVO // {activeCase.id}
                </div>
                <h2 className="text-2xl font-bold tracking-[-0.03em] mt-1">
                  {activeCase.categoryLabel}
                </h2>
                <p className="font-mono text-xs text-[#52525b] mt-1">
                  {activeCase.clientAlias} · {activeCase.os.toUpperCase()} ·{" "}
                  {activeCase.evidence.length} evidencias
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link
                  href={`/caso/${activeCase.id}`}
                  target="_blank"
                  className="px-3.5 py-2 border border-[#0a0a0c] bg-[#f6f5f0] font-mono text-xs font-bold uppercase inline-flex items-center gap-1.5 hover:bg-[#0a0a0c] hover:text-white transition-colors"
                >
                  VER PORTAL CLIENTE
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
                {!isDemo && (
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() =>
                      patchCase("advance", { action: "advance_phase" }, "Fase avanzada en tiempo real.")
                    }
                    className="px-3.5 py-2 bg-[#ff5500] text-white border border-[#0a0a0c] font-mono text-xs font-bold uppercase inline-flex items-center gap-1.5 hover:bg-[#e04b00] disabled:opacity-60 cursor-pointer"
                  >
                    {busy === "advance" ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <FastForward className="w-3.5 h-3.5" />
                    )}
                    AVANZAR FASE
                  </button>
                )}
              </div>
            </div>

            {okBanner && (
              <div className="p-3 bg-[#dcfce7] border border-[#15803d] font-mono text-xs text-[#166534] flex items-center gap-2">
                <Check className="w-4 h-4" />
                {okBanner}
              </div>
            )}
            {errBanner && (
              <div className="p-3 bg-[#fef2f2] border border-[#b91c1c] font-mono text-xs text-[#b91c1c]">
                {errBanner}
              </div>
            )}
            {isDemo && (
              <div className="p-3 bg-[#f6f5f0] border border-[#d6d4cb] font-mono text-xs text-[#52525b]">
                El caso <strong className="text-[#0a0a0c]">VR-2026-DEMO</strong> es de demostración
                (solo lectura). Selecciona cualquiera de tus casos creados en la izquierda para
                editar fases, importar reportes `.ps1` y emitir el Certificado Cero Huella.
              </div>
            )}

            {/* Mini 5-phase strip */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {activeCase.phases.map((p) => (
                <div
                  key={p.code}
                  className={`p-2.5 border font-mono text-[11px] ${
                    p.status === "completed"
                      ? "bg-[#0e0e12] text-[#ccff00] border-[#0a0a0c]"
                      : p.status === "active"
                        ? "bg-[#fff7ed] text-[#ff5500] border-[#ff5500] font-bold"
                        : "bg-[#f6f5f0] text-[#71717a] border-[#d6d4cb]"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span>0{p.index}</span>
                    {p.status === "completed" && <CheckCircle2 className="w-3.5 h-3.5" />}
                  </div>
                  <div className="mt-1 truncate">{p.code}</div>
                </div>
              ))}
            </div>
          </div>

          {!isDemo && (
            <>
              {/* VIERNES AI COPILOT + SAFE ALLOWLISTED PLAYBOOKS (CONTROLLED FROM OPERATOR PANEL) */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
                <div className="md:col-span-7 bg-[#0e0e12] text-[#f6f5f0] border border-[#0a0a0c] p-5 hard-shadow-accent space-y-3.5">
                  <div className="flex items-center justify-between border-b border-[#25252d] pb-2.5">
                    <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#ccff00] font-bold flex items-center gap-1.5">
                      <Bot className="w-4 h-4" />
                      VIERNES COPILOTO IA (EN TU PANEL)
                    </span>
                    <span className="font-mono text-[10px] text-[#8e8e9c]">
                      {copilotEngine === "ollama-local" ? "OLLAMA GPU $0" : "LISTO"}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {COPILOT_CHIPS.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        disabled={busy !== null}
                        onClick={() => askViernesCopilot(chip)}
                        className="px-2.5 py-1 bg-[#16161c] border border-[#343440] text-[11px] text-[#d4d4d8] hover:border-[#ccff00] hover:text-[#ccff00] transition-colors cursor-pointer disabled:opacity-50 text-left"
                      >
                        {chip.slice(0, 44)}...
                      </button>
                    ))}
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      askViernesCopilot();
                    }}
                    className="flex gap-2"
                  >
                    <input
                      type="text"
                      value={copilotPrompt}
                      onChange={(e) => setCopilotPrompt(e.target.value)}
                      placeholder="Pregúntale a Viernes sobre este caso..."
                      className="flex-1 bg-[#16161c] border border-[#343440] text-white px-3 py-2 text-xs focus:outline-none focus:border-[#ff5500]"
                    />
                    <button
                      type="submit"
                      disabled={busy !== null || !copilotPrompt.trim()}
                      className="px-3.5 py-2 bg-[#ff5500] text-white font-mono text-xs font-bold uppercase hover:bg-[#e04b00] disabled:opacity-50 cursor-pointer"
                    >
                      {busy === "copilot" ? "..." : "CONSULTAR"}
                    </button>
                  </form>

                  {copilotReply && (
                    <div className="bg-[#16161c] border border-[#2d2d38] p-3.5 space-y-3">
                      <p className="text-xs text-[#f4f4f0] leading-relaxed whitespace-pre-wrap">
                        {copilotReply}
                      </p>
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() =>
                          patchCase(
                            "apply_verdict",
                            { aiSummary: copilotReply },
                            "Resumen de Viernes guardado como veredicto visible en el Portal del Cliente.",
                          )
                        }
                        className="px-3 py-1.5 bg-[#ccff00] text-[#0a0a0c] font-mono text-[10px] font-bold uppercase hover:bg-[#ff5500] hover:text-white transition-colors cursor-pointer"
                      >
                        APLICAR COMO VEREDICTO DEL CLIENTE
                      </button>
                    </div>
                  )}
                </div>

                <div className="md:col-span-5 bg-white border border-[#0a0a0c] p-5 space-y-3">
                  <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#ff5500] font-bold flex items-center gap-1.5">
                    <Play className="w-3.5 h-3.5" />
                    PLAYBOOKS SEGUROS (LISTA BLANCA)
                  </div>
                  <p className="text-xs text-[#52525b] leading-relaxed">
                    Ejecuta diagnósticos defensivos pre-aprobados de solo lectura y guarda la evidencia directo en este caso.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {SAFE_PLAYBOOKS.map((pb) => (
                      <button
                        key={pb.id}
                        type="button"
                        disabled={busy !== null}
                        onClick={() => runSafePlaybook(pb.id, pb.label)}
                        className="px-2.5 py-1.5 bg-[#f6f5f0] border border-[#0a0a0c] font-mono text-[11px] font-bold hover:bg-[#0a0a0c] hover:text-[#ccff00] transition-colors cursor-pointer disabled:opacity-50"
                      >
                        ▶ {pb.label}
                      </button>
                    ))}
                  </div>
                  {playbookOutput && (
                    <div className="space-y-1">
                      <div className="font-mono text-[10px] uppercase text-[#52525b]">
                        SALIDA: {lastPlaybook}
                      </div>
                      <pre className="bg-[#0e0e12] text-[#e4e4e7] p-2.5 font-mono text-[10px] max-h-36 overflow-auto whitespace-pre-wrap">
                        {playbookOutput}
                      </pre>
                    </div>
                  )}
                </div>
              </div>

              {/* Auto-Import Read-Only .ps1 Report */}
              <form
                onSubmit={handleImportSubmit}
                className="bg-white border border-[#0a0a0c] p-6 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#ff5500] font-bold">
                      IMPORTADOR AUTOMÁTICO DE TRIAJE (.TXT)
                    </div>
                    <p className="text-xs text-[#52525b] mt-0.5">
                      Carga o pega el archivo <code className="font-mono">VINDOR_TRIAJE_*.txt</code>{" "}
                      generado por el kit solo-lectura para poblar Defender, VSS, tareas y red al instante.
                    </p>
                  </div>
                  <label className="px-3 py-1.5 bg-[#f6f5f0] border border-[#0a0a0c] font-mono text-[11px] font-bold uppercase cursor-pointer hover:bg-[#0a0a0c] hover:text-white transition-colors inline-flex items-center gap-1.5">
                    <FileUp className="w-3.5 h-3.5" />
                    CARGAR .TXT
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
                  placeholder="Pega aquí el contenido del reporte VINDOR_TRIAJE_*.txt..."
                  className="w-full bg-[#f6f5f0] border border-[#d6d4cb] focus:border-[#0a0a0c] p-3 font-mono text-xs focus:outline-none"
                />

                <button
                  type="submit"
                  disabled={busy !== null || !triageText.trim()}
                  className="px-4 py-2.5 bg-[#0a0a0c] text-[#f6f5f0] font-mono text-xs font-bold uppercase tracking-[0.06em] hover:bg-[#ff5500] disabled:opacity-50 cursor-pointer inline-flex items-center gap-2"
                >
                  {busy === "import" ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <FileUp className="w-4 h-4" />
                  )}
                  ANALIZAR E IMPORTAR AL EXPEDIENTE
                </button>
              </form>

              {/* OSINT Live Email Breach Check ($0 XposedOrNot) + 1-Click tsnet Session Generator */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
                <form
                  onSubmit={handleOsintSubmit}
                  className="md:col-span-5 bg-white border border-[#0a0a0c] p-5 space-y-3"
                >
                  <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#ff5500] font-bold flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5" />
                    CHEQUEO BRECHAS OSINT ($0)
                  </div>
                  <p className="text-xs text-[#52525b] leading-relaxed">
                    Consulta un correo en vivo contra <strong>XposedOrNot</strong> y guarda el resultado
                    automáticamente en <code className="font-mono">EV-OSINT</code> (Fase 4).
                  </p>
                  <input
                    type="email"
                    required
                    value={osintEmail}
                    onChange={(e) => setOsintEmail(e.target.value)}
                    placeholder="correo-del-cliente@gmail.com"
                    className="w-full bg-[#f6f5f0] border border-[#d6d4cb] focus:border-[#0a0a0c] px-2.5 py-2 font-mono text-xs focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={busy !== null || !osintEmail.trim()}
                    className="w-full py-2 px-3 bg-[#0a0a0c] text-[#ccff00] font-mono text-xs font-bold uppercase hover:bg-[#ff5500] hover:text-white disabled:opacity-50 cursor-pointer inline-flex items-center justify-center gap-2"
                  >
                    {busy === "osint" ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Globe className="w-3.5 h-3.5" />
                    )}
                    {busy === "osint" ? "CONSULTANDO..." : "VERIFICAR BRECHAS EN VIVO"}
                  </button>
                </form>

                <div className="md:col-span-7 bg-white border border-[#0a0a0c] p-5 space-y-3">
                  <div className="font-mono text-[11px] uppercase tracking-[0.12em] font-bold flex items-center gap-1.5">
                    <Terminal className="w-3.5 h-3.5 text-[#ff5500]" />
                    GENERADOR 1-CLIC SESIÓN REMOTA (TSNET + SSH)
                  </div>
                  <p className="text-xs text-[#52525b]">
                    Pega una AuthKey efímera de un solo uso de Tailscale + tu llave pública Ed25519
                    (solo vive en RAM del navegador, nunca se guarda).
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="password"
                      value={tsAuthKey}
                      onChange={(e) => setTsAuthKey(e.target.value)}
                      placeholder="tskey-auth-efimera..."
                      className="bg-[#f6f5f0] border border-[#d6d4cb] px-2.5 py-1.5 font-mono text-[11px] focus:outline-none focus:border-[#0a0a0c]"
                    />
                    <input
                      type="text"
                      value={operatorPubKey}
                      onChange={(e) => setOperatorPubKey(e.target.value)}
                      placeholder="ssh-ed25519 AAAA..."
                      className="bg-[#f6f5f0] border border-[#d6d4cb] px-2.5 py-1.5 font-mono text-[11px] focus:outline-none focus:border-[#0a0a0c]"
                    />
                  </div>
                  <pre className="bg-[#0e0e12] text-[#ccff00] p-2.5 font-mono text-[10px] overflow-x-auto whitespace-pre-wrap break-all">
                    {buildTsnetCommand()}
                  </pre>
                  <button
                    type="button"
                    onClick={handleCopyTsnetCmd}
                    className="px-3.5 py-1.5 bg-[#f6f5f0] border border-[#0a0a0c] font-mono text-[11px] font-bold uppercase hover:bg-[#0a0a0c] hover:text-white transition-colors cursor-pointer inline-flex items-center gap-1.5"
                  >
                    {copiedCmd ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedCmd ? "COMANDO COPIADO" : "COPIAR COMANDO TSNET"}
                  </button>
                </div>
              </div>

              {/* Add Manual Evidence + Issue Zero-Trace Certificate */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
                <form
                  onSubmit={handleEvidenceSubmit}
                  className="md:col-span-7 bg-white border border-[#0a0a0c] p-5 space-y-3"
                >
                  <div className="font-mono text-[11px] uppercase tracking-[0.12em] font-bold">
                    AGREGAR EVIDENCIA MANUAL
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={evCategory}
                      onChange={(e) => setEvCategory(e.target.value)}
                      placeholder="Área (ej. Dark Web OSINT)"
                      className="bg-[#f6f5f0] border border-[#d6d4cb] px-2.5 py-2 text-xs focus:outline-none focus:border-[#0a0a0c]"
                    />
                    <select
                      value={evVerdict}
                      onChange={(e) => setEvVerdict(e.target.value as EvidenceRecord["verdict"])}
                      className="bg-[#f6f5f0] border border-[#d6d4cb] px-2.5 py-2 font-mono text-xs focus:outline-none focus:border-[#0a0a0c]"
                    >
                      <option value="clean">clean (Limpio)</option>
                      <option value="remediated">remediated (Rescatado)</option>
                      <option value="attention">attention (Atención)</option>
                    </select>
                  </div>
                  <textarea
                    rows={2}
                    value={evDetail}
                    onChange={(e) => setEvDetail(e.target.value)}
                    placeholder="Detalle verificado (ej. 152 archivos restaurados desde ShadowCopy1)..."
                    className="w-full bg-[#f6f5f0] border border-[#d6d4cb] p-2.5 text-xs focus:outline-none focus:border-[#0a0a0c]"
                  />
                  <button
                    type="submit"
                    disabled={busy !== null || !evCategory.trim() || !evDetail.trim()}
                    className="px-3.5 py-2 bg-[#f6f5f0] border border-[#0a0a0c] font-mono text-xs font-bold uppercase hover:bg-[#0a0a0c] hover:text-white disabled:opacity-50 cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    REGISTRAR EVIDENCIA
                  </button>
                </form>

                <div className="md:col-span-5 bg-[#0e0e12] text-[#f6f5f0] border border-[#0a0a0c] p-5 hard-shadow-accent flex flex-col justify-between gap-4">
                  <div>
                    <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#ccff00] font-bold flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4" />
                      CIERRE CERO HUELLA
                    </div>
                    <p className="text-xs text-[#a1a1aa] mt-2 leading-relaxed">
                      Marca las 5 fases como completadas y sella el certificado criptográfico SHA-256 visible para el cliente.
                    </p>
                  </div>
                  <div className="space-y-2.5">
                    <label className="block font-mono text-[10px] text-[#8e8e9c] uppercase">
                      Archivos / artefactos removidos
                      <input
                        type="number"
                        min={0}
                        max={999}
                        value={removedCount}
                        onChange={(e) => setRemovedCount(e.target.value)}
                        className="mt-1 w-full bg-[#16161c] border border-[#343440] px-2.5 py-1.5 text-xs text-white font-mono"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() =>
                        patchCase(
                          "cert",
                          {
                            action: "issue_certificate",
                            removedArtifactsCount: Number(removedCount) || 0,
                          },
                          "Certificado Cero Huella SHA-256 emitido y publicado en el portal del caso.",
                        )
                      }
                      className="w-full py-2.5 px-3 bg-[#ccff00] text-[#0a0a0c] font-mono text-xs font-bold uppercase hover:bg-[#ff5500] hover:text-white transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {busy === "cert" ? "SELLANDO..." : "EMITIR CERTIFICADO SHA-256"}
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
