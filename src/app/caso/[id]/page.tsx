import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Lock,
  MessageCircle,
  ShieldCheck,
} from "lucide-react";
import { CaseActionsBar } from "@/components/CaseActionsBar";
import { getCaseById } from "@/lib/case-store";

export const dynamic = "force-dynamic";

export default async function CasePortalPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const rescueCase = await getCaseById(id);

  if (!rescueCase) {
    return (
      <main className="min-h-screen bg-[#f6f5f0] text-[#0a0a0c] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#0a0a0c] p-8 hard-shadow space-y-5">
          <div className="font-mono text-xs text-[#b91c1c] uppercase font-bold">
            CASO NO ENCONTRADO // 404
          </div>
          <h1 className="text-2xl font-bold tracking-[-0.03em]">
            No encontramos el código <span className="font-mono">{id.toUpperCase()}</span>.
          </h1>
          <p className="text-sm text-[#52525b]">
            Verifica que el código esté bien escrito o explora el caso de demostración{" "}
            <span className="font-mono font-bold text-[#0a0a0c]">VR-2026-DEMO</span>.
          </p>
          <div className="flex gap-3 pt-2">
            <Link
              href="/caso/VR-2026-DEMO"
              className="px-4 py-2.5 bg-[#ff5500] text-white font-mono text-xs font-bold uppercase border border-[#0a0a0c]"
            >
              VER CASO DEMO
            </Link>
            <Link
              href="/"
              className="px-4 py-2.5 bg-[#f6f5f0] text-[#0a0a0c] font-mono text-xs font-bold uppercase border border-[#0a0a0c]"
            >
              VOLVER AL INICIO
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const completedCount = rescueCase.phases.filter((p) => p.status === "completed").length;

  return (
    <div className="min-h-screen bg-[#f6f5f0] text-[#0a0a0c]">
      <header className="bg-white border-b border-[#d6d4cb] no-print">
        <div className="max-w-5xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <Link
            href="/"
            className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-[0.06em] text-[#52525b] hover:text-[#0a0a0c]"
          >
            <ArrowLeft className="w-4 h-4" />
            VINDOR RESCUE
          </Link>
          <div className="flex items-center gap-2.5">
            <span className="font-mono text-xs font-bold px-2.5 py-1 bg-[#0a0a0c] text-[#ccff00]">
              {rescueCase.id}
            </span>
            <Link
              href={`/operador?case=${encodeURIComponent(rescueCase.id)}`}
              className="px-3 py-1.5 bg-[#ff5500] text-white border border-[#0a0a0c] font-mono text-[11px] font-bold uppercase tracking-[0.06em] hover:bg-[#0a0a0c] transition-colors"
            >
              PANEL OPERADOR →
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-5 sm:px-8 py-10 space-y-8">
        {/* Case Header */}
        <section className="bg-white border border-[#0a0a0c] p-6 sm:p-8 hard-shadow space-y-6">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 border-b border-[#d6d4cb] pb-6">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                <span className="px-2 py-0.5 bg-[#ff5500] text-white font-bold">
                  SEVERIDAD {rescueCase.severity}
                </span>
                <span className="px-2 py-0.5 border border-[#0a0a0c]">
                  {completedCount}/{rescueCase.phases.length} FASES COMPLETADAS
                </span>
                <span className="text-[#52525b]">
                  APERTURA: {new Date(rescueCase.createdAt).toLocaleString("es-CO")}
                </span>
              </div>
              <h1 className="text-2xl sm:text-4xl font-bold tracking-[-0.04em]">
                {rescueCase.categoryLabel}
              </h1>
              <p className="font-mono text-xs text-[#52525b]">
                SOLICITANTE: {rescueCase.clientAlias} · SISTEMA: {rescueCase.os.toUpperCase()}
              </p>
            </div>

            <a
              href={rescueCase.whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="no-print shrink-0 px-4 py-3 bg-[#0a0a0c] text-[#ccff00] font-mono text-xs font-bold uppercase tracking-[0.06em] inline-flex items-center gap-2 hover:bg-[#ff5500] hover:text-white transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              CONTINUAR POR WHATSAPP
            </a>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-3">
              <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#52525b]">
                DIAGNÓSTICO EJECUTIVO ({rescueCase.aiEngine === "ollama-local" ? "IA LOCAL GPU" : "MOTOR FORENSE"})
              </div>
              <p className="text-sm sm:text-base leading-relaxed text-[#18181b]">
                {rescueCase.aiSummary}
              </p>
              <p className="text-xs sm:text-sm text-[#52525b] leading-relaxed">
                <strong>Pronóstico:</strong> {rescueCase.recoveryOutlook}
              </p>
            </div>

            <div className="lg:col-span-5 bg-[#fef2f2] border border-[#b91c1c] p-4 space-y-2">
              <div className="flex items-center gap-2 font-mono text-[11px] font-bold uppercase text-[#b91c1c]">
                <AlertTriangle className="w-4 h-4" />
                REGLAS DE PROTECCIÓN (QUÉ NO HACER)
              </div>
              <ul className="space-y-1.5 text-xs text-[#18181b] leading-relaxed">
                {rescueCase.doNotDo.map((rule) => (
                  <li key={rule}>• {rule}</li>
                ))}
              </ul>
            </div>
          </div>

          <div className="pt-2 border-t border-[#d6d4cb] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <CaseActionsBar caseId={rescueCase.id} />
            <span className="font-mono text-[11px] text-[#52525b]">
              Modo prueba gratuito ($0) · Kit transparente solo-lectura
            </span>
          </div>
        </section>

        {/* 5-Phase Live Timeline */}
        <section className="space-y-4">
          <h2 className="font-mono text-xs uppercase tracking-[0.14em] text-[#52525b] font-bold">
            LÍNEA DE TIEMPO TRANSPARENTE (5 FASES)
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
            {rescueCase.phases.map((phase) => {
              const isDone = phase.status === "completed";
              const isActive = phase.status === "active";
              return (
                <div
                  key={phase.code}
                  className={`p-4 border flex flex-col justify-between gap-3 ${
                    isDone
                      ? "bg-[#0e0e12] text-[#f6f5f0] border-[#0a0a0c]"
                      : isActive
                        ? "bg-white text-[#0a0a0c] border-[#ff5500] hard-shadow-accent"
                        : "bg-white text-[#52525b] border-[#d6d4cb]"
                  }`}
                >
                  <div className="flex items-center justify-between font-mono text-[11px]">
                    <span className={isDone ? "text-[#ccff00] font-bold" : "text-[#ff5500] font-bold"}>
                      0{phase.index} // {phase.code}
                    </span>
                    {isDone ? (
                      <CheckCircle2 className="w-4 h-4 text-[#ccff00]" />
                    ) : (
                      <Clock className="w-4 h-4" />
                    )}
                  </div>
                  <div>
                    <div className="font-bold text-sm leading-snug mb-1">{phase.title}</div>
                    <p
                      className={`text-xs leading-relaxed ${
                        isDone ? "text-[#a1a1aa]" : "text-[#52525b]"
                      }`}
                    >
                      {phase.summary}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Forensic Evidence + Zero-Trace Certificate (7/5 Asymmetric Split) */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 bg-white border border-[#0a0a0c] p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#d6d4cb] pb-3">
              <h2 className="font-mono text-xs uppercase tracking-[0.12em] font-bold">
                LIBRO DE EVIDENCIA VERIFICADA
              </h2>
              <span className="font-mono text-[11px] text-[#52525b]">
                {rescueCase.evidence.length} REGISTROS
              </span>
            </div>
            <div className="divide-y divide-[#e4e2d9]">
              {rescueCase.evidence.map((ev) => {
                const badgeClass =
                  ev.verdict === "clean"
                    ? "bg-[#dcfce7] text-[#166534]"
                    : ev.verdict === "remediated"
                      ? "bg-[#0a0a0c] text-[#ccff00]"
                      : ev.verdict === "attention"
                        ? "bg-[#ffedd5] text-[#9a3412]"
                        : "bg-[#f4f4f5] text-[#52525b]";
                return (
                  <div key={ev.id} className="py-3.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold">
                        {ev.id} · {ev.category}
                      </span>
                      <span className={`font-mono text-[10px] uppercase px-2 py-0.5 font-bold ${badgeClass}`}>
                        {ev.verdict}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-[#3f3f46] leading-relaxed">{ev.detail}</p>
                  </div>
                );
              })}
            </div>
          </div>

          <aside className="lg:col-span-5 bg-[#0e0e12] text-[#f6f5f0] border border-[#0a0a0c] p-6 hard-shadow-accent space-y-4">
            <div className="flex items-center justify-between border-b border-[#25252d] pb-3">
              <span className="font-mono text-xs uppercase tracking-[0.1em] text-[#ccff00] font-bold inline-flex items-center gap-2">
                <ShieldCheck className="w-4 h-4" />
                CERTIFICADO CERO HUELLA
              </span>
              <Lock className="w-4 h-4 text-[#ff5500]" />
            </div>

            <p className="text-xs sm:text-sm text-[#a1a1aa] leading-relaxed">
              {rescueCase.zeroTraceCertificate.status === "issued"
                ? `Cierre limpio verificado: se removieron ${rescueCase.zeroTraceCertificate.removedArtifactsCount} archivos temporales, túneles y llaves de soporte del equipo.`
                : "El certificado se sella al completar la Fase 5 (Offboarding): verifica que no queda ningún acceso remoto, llave ni herramienta temporal en tu computador."}
            </p>

            <div className="bg-[#16161c] border border-[#25252d] p-3.5 space-y-1.5 font-mono text-[11px]">
              <div className="text-[#8e8e9c]">ESTADO</div>
              <div className="text-white font-bold uppercase">
                {rescueCase.zeroTraceCertificate.status === "issued"
                  ? "EMITIDO Y VERIFICADO"
                  : "PENDIENTE DE CIERRE (FASE 5)"}
              </div>
              <div className="text-[#8e8e9c] pt-2">SELLO SHA-256</div>
              <div className="text-[#ccff00] break-all text-[10px]">
                {rescueCase.zeroTraceCertificate.sha256}
              </div>
            </div>
          </aside>
        </section>
      </main>
    </div>
  );
}
