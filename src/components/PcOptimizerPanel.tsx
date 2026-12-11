"use client";

import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Cpu,
  Gauge,
  HardDrive,
  Loader2,
  Package,
  RefreshCw,
  Shield,
  Sparkles,
  Trash2,
  Wifi,
  Wrench,
  Zap,
} from "lucide-react";

export interface StartupEntryUI {
  name: string;
  command: string;
  safeToDisable: boolean;
}

export interface PcHealthSnapshotUI {
  score: number;
  auditedAt: string;
  diskFreeGB: number;
  diskTotalGB: number;
  diskFreePct: number;
  tempMB: number;
  ramUsedPct: number;
  ramTotalGB: number;
  defenderActive: boolean;
  startupCount: number;
  startupEntries: StartupEntryUI[];
  dnsPingMs: number;
  outdatedAppsCount: number;
  topProcesses: string[];
  penalties: string[];
}

interface OptimizerJob {
  id: string;
  command: string;
  label: string;
  status: "pending" | "running" | "done" | "error";
  output?: string;
}

interface PcOptimizerPanelProps {
  connected: boolean;
  controlEnabled: boolean;
  hostname: string;
  isDemo: boolean;
  healthInitial: PcHealthSnapshotUI | null;
  healthLatest: PcHealthSnapshotUI | null;
  sendingCmdId: string | null;
  latestOptimizerJob: OptimizerJob | null;
  onRunCommand: (command: string, label: string, args?: string) => void;
  onPublishSummary: (summaryText: string) => void;
}

const OPTIMIZER_ENGINES = [
  {
    id: "clean_deep_safe",
    label: "Limpieza Profunda Segura",
    desc: "Elimina %TEMP%, CrashDumps y temporales sin tocar documentos personales ni contraseñas.",
    badge: "LIMPIEZA",
  },
  {
    id: "optimize_network_dns",
    label: "Reparar Red y Acelerar DNS",
    desc: "Vacía la caché DNS local (ipconfig /flushdns) y mide la latencia real antes y después.",
    badge: "RED",
  },
  {
    id: "winget_upgrade_check",
    label: "Escanear Apps Desactualizadas",
    desc: "Detecta Chrome, Adobe, Zoom y demás programas con versiones antiguas vía winget.",
    badge: "AUDITORÍA",
  },
  {
    id: "winget_upgrade_all",
    label: "Actualizar Todas las Apps (1 Clic)",
    desc: "Parchar silenciosamente las aplicaciones desactualizadas con winget upgrade --all.",
    badge: "ACTUALIZAR",
  },
  {
    id: "repair_windows_system",
    label: "Reparar Integridad Windows",
    desc: "Ejecuta DISM CheckHealth + SFC VerifyOnly para comprobar archivos críticos del sistema.",
    badge: "SISTEMA",
  },
  {
    id: "optimize_power_performance",
    label: "Optimizar Plan de Energía",
    desc: "Verifica y ajusta el esquema de energía de Windows para mejor fluidez del equipo.",
    badge: "RENDIMIENTO",
  },
] as const;

export function PcOptimizerPanel({
  connected,
  controlEnabled,
  hostname,
  isDemo,
  healthInitial,
  healthLatest,
  sendingCmdId,
  latestOptimizerJob,
  onRunCommand,
  onPublishSummary,
}: PcOptimizerPanelProps) {
  const h = healthLatest;
  const delta =
    healthInitial && healthLatest ? healthLatest.score - healthInitial.score : null;

  const scoreColor = !h
    ? "text-[#a1a1aa]"
    : h.score >= 85
      ? "text-[#ccff00]"
      : h.score >= 65
        ? "text-[#ff5500]"
        : "text-[#f87171]";

  const scoreLabel = !h
    ? "SIN ESCANEAR"
    : h.score >= 85
      ? "ÓPTIMO"
      : h.score >= 65
        ? "MEJORABLE"
        : "REQUIERE ATENCIÓN";

  function handlePublish() {
    if (!h) return;
    const beforeStr =
      healthInitial && healthInitial.score !== h.score
        ? ` (mejoró de ${healthInitial.score}/100 a ${h.score}/100, ${delta && delta > 0 ? `+${delta}` : delta} pts)`
        : "";
    const text = `Optimización y Mejoras completadas en ${hostname || "tu equipo"}: Puntaje de Salud actual ${h.score}/100${beforeStr}. Disco C: con ${h.diskFreeGB} GB libres (${h.diskFreePct}%), memoria RAM al ${h.ramUsedPct}%, temporales en ${h.tempMB} MB, ${h.startupCount} app(s) al inicio y protección Microsoft Defender ${h.defenderActive ? "activa" : "por revisar"}.`;
    onPublishSummary(text);
  }

  return (
    <div className="space-y-5">
      {/* TOP ASYMMETRIC HERO (5/7): Real 0-100 Health Score + 6 Telemetry Tiles */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left 5 cols: Score Gauge + Scan / Publish Controls */}
        <div className="lg:col-span-5 bg-[#0e0e12] text-[#f6f5f0] border border-[#0a0a0c] p-5 hard-shadow-accent flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between border-b border-[#25252d] pb-2.5">
            <span className="font-mono text-xs font-bold uppercase text-[#ccff00] flex items-center gap-1.5">
              <Gauge className="w-4 h-4" />
              SALUD DEL PC (0–100)
            </span>
            <span className="font-mono text-[10px] px-2 py-0.5 bg-[#1b1b22] border border-[#343440] text-[#d4d4d8]">
              {scoreLabel}
            </span>
          </div>

          <div className="space-y-2">
            <div className="flex items-baseline gap-2">
              <span className={`font-mono text-5xl font-bold tracking-[-0.04em] ${scoreColor}`}>
                {h ? h.score : "--"}
              </span>
              <span className="font-mono text-sm text-[#8e8e9c]">/ 100</span>
            </div>

            {healthInitial && healthLatest && (
              <div className="inline-flex items-center gap-2 px-2.5 py-1 bg-[#16161c] border border-[#343440] font-mono text-[11px]">
                <span className="text-[#a1a1aa]">ANTES: {healthInitial.score}</span>
                <ArrowRight className="w-3 h-3 text-[#ff5500]" />
                <span className="text-[#ccff00] font-bold">AHORA: {healthLatest.score}</span>
                {delta !== null && delta !== 0 && (
                  <span className={delta > 0 ? "text-[#22c55e] font-bold" : "text-[#f87171]"}>
                    ({delta > 0 ? `+${delta}` : delta} pts)
                  </span>
                )}
              </div>
            )}

            <p className="text-xs text-[#a1a1aa] leading-relaxed">
              {h
                ? `Última medición real en ${hostname || "equipo remoto"}: ${new Date(h.auditedAt).toLocaleTimeString("es-CO")}. Aplica mejoras abajo y vuelve a escanear para ver el cambio.`
                : "Escanea el computador del cliente para medir disco, RAM, basura temporal, apps de inicio, red y actualizaciones reales."}
            </p>
          </div>

          <div className="space-y-2">
            <button
              type="button"
              disabled={isDemo || !connected || sendingCmdId === "pc_health_audit"}
              onClick={() => onRunCommand("pc_health_audit", "Auditoría de Salud PC (0–100)")}
              className="w-full py-2.5 px-4 bg-[#ff5500] text-white font-mono text-xs font-bold uppercase hover:bg-[#e04b00] disabled:opacity-45 cursor-pointer inline-flex items-center justify-center gap-2"
            >
              {sendingCmdId === "pc_health_audit" ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              {h ? "RE-ESCANEAR SALUD (DESPUÉS)" : "ESCANEAR SALUD DEL PC AHORA"}
            </button>

            {h && !isDemo && (
              <button
                type="button"
                onClick={handlePublish}
                className="w-full py-2 px-3 bg-[#16161c] border border-[#ccff00] text-[#ccff00] font-mono text-[11px] font-bold uppercase hover:bg-[#ccff00] hover:text-[#0a0a0c] transition-colors cursor-pointer"
              >
                PUBLICAR MEJORA EN PORTAL DEL CLIENTE
              </button>
            )}
          </div>
        </div>

        {/* Right 7 cols: 6 Real Metric Tiles + Penalties */}
        <div className="lg:col-span-7 bg-white border border-[#0a0a0c] p-5 space-y-4">
          <div className="font-mono text-xs font-bold uppercase tracking-[0.08em] border-b border-[#d6d4cb] pb-2 flex items-center justify-between">
            <span>MÉTRICAS REALES DEL EQUIPO REMOTO</span>
            {!connected && <span className="text-[#ff5500]">CONECTA VindorRescue.exe</span>}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <div className="p-3 bg-[#f6f5f0] border border-[#d6d4cb]">
              <div className="flex items-center justify-between text-[#52525b] font-mono text-[10px]">
                <span>DISCO C:</span>
                <HardDrive className="w-3.5 h-3.5 text-[#ff5500]" />
              </div>
              <div className="font-mono text-base font-bold mt-1">
                {h ? `${h.diskFreeGB} GB` : "—"}
              </div>
              <div className="text-[10px] text-[#52525b]">
                {h ? `${h.diskFreePct}% libre de ${h.diskTotalGB} GB` : "Sin medir"}
              </div>
            </div>

            <div className="p-3 bg-[#f6f5f0] border border-[#d6d4cb]">
              <div className="flex items-center justify-between text-[#52525b] font-mono text-[10px]">
                <span>BASURA %TEMP%</span>
                <Trash2 className="w-3.5 h-3.5 text-[#ff5500]" />
              </div>
              <div className="font-mono text-base font-bold mt-1">
                {h ? `${h.tempMB} MB` : "—"}
              </div>
              <div className="text-[10px] text-[#52525b]">
                {h ? (h.tempMB > 250 ? "Recomendado limpiar" : "Nivel limpio") : "Sin medir"}
              </div>
            </div>

            <div className="p-3 bg-[#f6f5f0] border border-[#d6d4cb]">
              <div className="flex items-center justify-between text-[#52525b] font-mono text-[10px]">
                <span>MEMORIA RAM</span>
                <Cpu className="w-3.5 h-3.5 text-[#ff5500]" />
              </div>
              <div className="font-mono text-base font-bold mt-1">
                {h ? `${h.ramUsedPct}%` : "—"}
              </div>
              <div className="text-[10px] text-[#52525b]">
                {h ? `Total ${h.ramTotalGB} GB` : "Sin medir"}
              </div>
            </div>

            <div className="p-3 bg-[#f6f5f0] border border-[#d6d4cb]">
              <div className="flex items-center justify-between text-[#52525b] font-mono text-[10px]">
                <span>INICIO WINDOWS</span>
                <Zap className="w-3.5 h-3.5 text-[#ff5500]" />
              </div>
              <div className="font-mono text-base font-bold mt-1">
                {h ? `${h.startupCount} apps` : "—"}
              </div>
              <div className="text-[10px] text-[#52525b]">
                {h ? (h.startupCount >= 5 ? "Inicio cargable" : "Arranque ligero") : "Sin medir"}
              </div>
            </div>

            <div className="p-3 bg-[#f6f5f0] border border-[#d6d4cb]">
              <div className="flex items-center justify-between text-[#52525b] font-mono text-[10px]">
                <span>RED / DNS</span>
                <Wifi className="w-3.5 h-3.5 text-[#ff5500]" />
              </div>
              <div className="font-mono text-base font-bold mt-1">
                {h ? (h.dnsPingMs >= 0 ? `${h.dnsPingMs} ms` : "Offline") : "—"}
              </div>
              <div className="text-[10px] text-[#52525b]">Ping TCP a 1.1.1.1</div>
            </div>

            <div className="p-3 bg-[#f6f5f0] border border-[#d6d4cb]">
              <div className="flex items-center justify-between text-[#52525b] font-mono text-[10px]">
                <span>ACTUALIZACIONES</span>
                <Package className="w-3.5 h-3.5 text-[#ff5500]" />
              </div>
              <div className="font-mono text-base font-bold mt-1">
                {h ? `${h.outdatedAppsCount} apps` : "—"}
              </div>
              <div className="text-[10px] text-[#52525b]">
                {h ? (h.defenderActive ? "Defender OK" : "Defender alerta") : "Vía winget"}
              </div>
            </div>
          </div>

          {/* Real Penalties & Top Processes */}
          {h && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="p-3 bg-[#fff7ed] border border-[#ff5500]/40 space-y-1.5">
                <div className="font-mono text-[10px] font-bold uppercase text-[#ff5500]">
                  OPORTUNIDADES DE MEJORA DETECTADAS
                </div>
                {h.penalties.length === 0 ? (
                  <div className="text-xs text-[#166534] flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Sin penalizaciones: el equipo está en excelente estado.
                  </div>
                ) : (
                  <ul className="text-[11px] text-[#18181b] space-y-1">
                    {h.penalties.map((p) => (
                      <li key={p}>• {p}</li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="p-3 bg-[#f6f5f0] border border-[#d6d4cb] space-y-1.5">
                <div className="font-mono text-[10px] font-bold uppercase text-[#52525b] flex items-center gap-1">
                  <Activity className="w-3 h-3" />
                  TOP 5 PROCESOS EN RAM AHORA
                </div>
                <ul className="font-mono text-[11px] text-[#18181b] space-y-0.5">
                  {h.topProcesses.length > 0 ? (
                    h.topProcesses.map((proc) => <li key={proc}>› {proc}</li>)
                  ) : (
                    <li className="text-[#71717a]">Sin datos de procesos</li>
                  )}
                </ul>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* MIDDLE: 6 ONE-CLICK IMPROVEMENT ENGINES */}
      <div className="bg-white border border-[#0a0a0c] p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#d6d4cb] pb-2.5">
          <span className="font-mono text-xs font-bold uppercase tracking-[0.08em] text-[#ff5500] flex items-center gap-1.5">
            <Sparkles className="w-4 h-4" />
            MOTORES DE MEJORA AUTOMÁTICA (1 CLIC EN EL PC REMOTO)
          </span>
          <span className="font-mono text-[10px] text-[#52525b]">
            {connected && controlEnabled
              ? "LISTO PARA EJECUTAR"
              : "REQUIERE PUENTE Y CONTROL ACTIVO"}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {OPTIMIZER_ENGINES.map((eng) => {
            const isRunning = sendingCmdId === eng.id;
            return (
              <button
                key={eng.id}
                type="button"
                disabled={isDemo || !connected || !controlEnabled || isRunning}
                onClick={() => onRunCommand(eng.id, eng.label)}
                className="text-left p-3.5 bg-[#f6f5f0] border border-[#0a0a0c] hover:bg-[#0a0a0c] hover:text-[#f6f5f0] transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed group flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] px-1.5 py-0.5 bg-[#0a0a0c] text-[#ccff00] group-hover:bg-[#ff5500] group-hover:text-white font-bold">
                    {eng.badge}
                  </span>
                  {isRunning ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#ff5500]" />
                  ) : (
                    <Wrench className="w-3.5 h-3.5 text-[#ff5500] group-hover:text-[#ccff00]" />
                  )}
                </div>
                <div>
                  <div className="font-bold text-xs sm:text-sm group-hover:text-[#ccff00]">
                    {eng.label}
                  </div>
                  <p className="text-[11px] text-[#52525b] group-hover:text-[#a1a1aa] mt-1 leading-relaxed">
                    {eng.desc}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* BOTTOM SPLIT: Startup Manager + Live Output */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-6 bg-white border border-[#0a0a0c] p-5 space-y-3">
          <div className="font-mono text-xs font-bold uppercase tracking-[0.08em] border-b border-[#d6d4cb] pb-2 flex items-center justify-between">
            <span>PROGRAMAS DE INICIO (HKCU\RUN)</span>
            <span className="text-[10px] text-[#52525b]">{h ? `${h.startupEntries.length} detectados` : "Escanea arriba"}</span>
          </div>
          {!h || h.startupEntries.length === 0 ? (
            <p className="text-xs text-[#52525b]">
              Pulsa <strong>«ESCANEAR SALUD DEL PC AHORA»</strong> para ver qué programas arrancan solos con Windows y desactivar los que vuelven lento el inicio.
            </p>
          ) : (
            <div className="divide-y divide-[#e4e2d9] max-h-64 overflow-y-auto">
              {h.startupEntries.map((entry) => (
                <div key={entry.name} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-mono text-xs font-bold truncate">{entry.name}</div>
                    <div className="font-mono text-[10px] text-[#71717a] truncate">{entry.command}</div>
                  </div>
                  {entry.safeToDisable ? (
                    <button
                      type="button"
                      disabled={isDemo || !connected || !controlEnabled || sendingCmdId === "disable_startup_entry"}
                      onClick={() =>
                        onRunCommand(
                          "disable_startup_entry",
                          `Quitar inicio: ${entry.name}`,
                          entry.name,
                        )
                      }
                      className="shrink-0 px-2.5 py-1 bg-[#fef2f2] border border-[#b91c1c] text-[#b91c1c] font-mono text-[10px] font-bold uppercase hover:bg-[#b91c1c] hover:text-white cursor-pointer disabled:opacity-40"
                    >
                      QUITAR DEL INICIO
                    </button>
                  ) : (
                    <span className="shrink-0 px-2 py-1 bg-[#f4f4f5] border border-[#d4d4d8] text-[#52525b] font-mono text-[10px] inline-flex items-center gap-1">
                      <Shield className="w-3 h-3" />
                      PROTEGIDO
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 bg-[#0e0e12] text-[#f6f5f0] border border-[#0a0a0c] p-5 space-y-2.5">
          <div className="font-mono text-xs font-bold uppercase text-[#ccff00] flex items-center justify-between">
            <span>RESULTADO DE LA ÚLTIMA MEJORA</span>
            {latestOptimizerJob && (
              <span className="text-[10px] text-[#a1a1aa]">{latestOptimizerJob.status}</span>
            )}
          </div>
          <pre className="bg-black border border-[#2d2d38] text-[#e4e4e7] p-3 font-mono text-[11px] min-h-[160px] max-h-64 overflow-auto whitespace-pre-wrap">
            {latestOptimizerJob
              ? latestOptimizerJob.output ||
                `Ejecutando "${latestOptimizerJob.label}" en el PC remoto...`
              : "Aquí verás el detalle exacto de cada mejora aplicada (MB liberados, apps actualizadas por winget, latencia DNS antes/después o estado DISM/SFC)."}
          </pre>
        </div>
      </div>
    </div>
  );
}
