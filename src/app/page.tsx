import Link from "next/link";
import {
  ArrowUpRight,
  CheckCircle2,
  Eye,
  FileCheck2,
  FolderSearch,
  Lock,
  Radio,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { CaseLookupBar } from "@/components/CaseLookupBar";
import { TriageSimulator } from "@/components/TriageSimulator";

const PROTOCOL_STEPS = [
  {
    num: "01",
    code: "TRIAJE",
    title: "Primeros auxilios en 60 s",
    desc: "Evaluamos tu síntoma antes de tocar el disco para evitar sobreescribir archivos recuperables.",
  },
  {
    num: "02",
    code: "SISTEMA",
    title: "Auditoría defensiva visible",
    desc: "Revisamos Microsoft Defender, procesos sin firma, tareas ocultas y accesos remotos (AnyDesk/TeamViewer).",
  },
  {
    num: "03",
    code: "RED",
    title: "Inspección de tráfico real",
    desc: "Captura pasiva y análisis con Wireshark/tshark para confirmar que no hay fuga de datos ni control ajeno.",
  },
  {
    num: "04",
    code: "RESCATE",
    title: "Recuperación + Dark Web",
    desc: "Rescatamos carpetas desde VSS, OneDrive/Drive y copias locales, y validamos brechas en tus correos.",
  },
  {
    num: "05",
    code: "CERO-HUELLA",
    title: "Limpieza certificada SHA-256",
    desc: "Desinstalamos cualquier herramienta temporal, revocamos llaves y entregamos tu reporte ejecutivo PDF.",
  },
];

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[#f6f5f0] text-[#0a0a0c]">
      {/* BLOCK 1: CRISP GLASS / EDITORIAL NAVBAR */}
      <header className="sticky top-0 z-40 bg-[#f6f5f0]/90 backdrop-blur-md border-b border-[#d6d4cb]">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="w-3 h-3 bg-[#ff5500] inline-block" aria-hidden="true" />
            <span className="font-bold text-lg tracking-[-0.04em] uppercase">
              VINDOR RESCUE
            </span>
            <span className="hidden sm:inline font-mono text-[10px] px-2 py-0.5 border border-[#0a0a0c] uppercase">
              PERSONAS &amp; PROFESIONALES
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-6 font-mono text-xs uppercase tracking-[0.06em] text-[#52525b]">
            <a href="#servicios" className="hover:text-[#0a0a0c]">
              Servicios
            </a>
            <a href="#protocolo" className="hover:text-[#0a0a0c]">
              5 Fases
            </a>
            <a href="#triaje" className="hover:text-[#0a0a0c]">
              Triaje IA
            </a>
            <Link href="/caso/VR-2026-DEMO" className="hover:text-[#0a0a0c]">
              Caso Demo
            </Link>
            <Link href="/operador" className="hover:text-[#ff5500] font-bold text-[#0a0a0c]">
              Operador
            </Link>
          </nav>

          <a
            href="#triaje"
            className="px-4 py-2 bg-[#0a0a0c] text-[#f6f5f0] font-mono text-xs font-bold uppercase tracking-[0.06em] hover:bg-[#ff5500] transition-colors inline-flex items-center gap-1.5"
          >
            INICIAR TRIAJE
            <ArrowUpRight className="w-3.5 h-3.5" />
          </a>
        </div>
      </header>

      <main>
        {/* BLOCK 2: ASYMMETRIC 7/5 HERO WITH LIVE FORENSIC CASE CARD */}
        <section className="max-w-6xl mx-auto px-5 sm:px-8 pt-14 pb-16 sm:pt-20 sm:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-start">
            <div className="lg:col-span-7 space-y-6">
              <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em] px-3 py-1 border border-[#0a0a0c] bg-white">
                <span className="w-2 h-2 bg-[#15803d] inline-block" />
                ASISTENCIA FORENSE + RECUPERACIÓN CON IA
              </div>

              <h1 className="text-[clamp(2.5rem,5.8vw,4.5rem)] font-bold leading-[0.94] tracking-[-0.045em]">
                Recuperamos tus archivos y blindamos tu equipo —{" "}
                <span className="text-[#ff5500]">sin dejar rastro.</span>
              </h1>

              <p className="text-base sm:text-lg text-[#3f3f46] max-w-xl leading-relaxed">
                Cuando desaparecen tus carpetas importantes o sospechas que alguien entró a tu
                computador, no necesitas promesas técnicas: necesitas calma, evidencia clara en
                español y un cierre verificable sin software permanente en tu equipo.
              </p>

              <div className="flex flex-wrap gap-3 pt-2">
                <a
                  href="#triaje"
                  className="px-6 py-4 bg-[#ff5500] text-white font-mono text-xs sm:text-sm font-bold uppercase tracking-[0.08em] border border-[#0a0a0c] hard-shadow hover:bg-[#e04b00] transition-colors inline-flex items-center gap-2"
                >
                  DIAGNOSTICAR MI EMERGENCIA GRATIS
                  <ArrowUpRight className="w-4 h-4" />
                </a>
                <Link
                  href="/caso/VR-2026-DEMO"
                  className="px-6 py-4 bg-white text-[#0a0a0c] font-mono text-xs sm:text-sm font-bold uppercase tracking-[0.08em] border border-[#0a0a0c] hover:bg-[#0a0a0c] hover:text-white transition-colors inline-flex items-center gap-2"
                >
                  VER REPORTE DE EJEMPLO
                </Link>
              </div>
            </div>

            {/* Right 5 cols: Live Transparency Mockup Card */}
            <div className="lg:col-span-5 bg-[#0e0e12] text-[#f6f5f0] border border-[#0a0a0c] p-6 hard-shadow-accent">
              <div className="flex items-center justify-between border-b border-[#25252d] pb-3.5 mb-5">
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8e8e9c]">
                    PORTAL DE TRANSPARENCIA EN VIVO
                  </div>
                  <div className="font-mono text-sm font-bold text-[#ccff00]">
                    CASO #VR-2026-DEMO
                  </div>
                </div>
                <span className="font-mono text-[10px] px-2 py-1 border border-[#ccff00] text-[#ccff00]">
                  5 / 5 FASES OK
                </span>
              </div>

              <div className="space-y-3 font-mono text-xs mb-5">
                <div className="flex items-center justify-between py-2 border-b border-[#1f1f27]">
                  <span className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#ccff00]" />
                    Antivirus &amp; Procesos
                  </span>
                  <span className="text-[#ccff00]">0 AMENAZAS</span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-[#1f1f27]">
                  <span className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#ccff00]" />
                    Red Wireshark / tshark
                  </span>
                  <span className="text-[#ccff00]">5,934 TRAMAS OK</span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-[#1f1f27]">
                  <span className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#ccff00]" />
                    Rescate VSS + Documentos
                  </span>
                  <span className="text-white font-bold">152 ARCHIVOS</span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-[#1f1f27]">
                  <span className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#ccff00]" />
                    Brechas &amp; Dark Web OSINT
                  </span>
                  <span className="text-[#ccff00]">0 EXPOSICIONES</span>
                </div>
                <div className="flex items-center justify-between py-2">
                  <span className="flex items-center gap-2">
                    <Lock className="w-3.5 h-3.5 text-[#ff5500]" />
                    Cierre Cero Huella
                  </span>
                  <span className="text-[#ff5500]">CERTIFICADO SHA-256</span>
                </div>
              </div>

              <div className="bg-[#16161c] border border-[#25252d] p-3.5 flex items-center justify-between gap-3">
                <span className="text-xs text-[#a1a1aa]">
                  Transparencia real: ves cada acción y puedes cortar la sesión en 1 clic.
                </span>
                <Link
                  href="/caso/VR-2026-DEMO"
                  className="shrink-0 font-mono text-[11px] font-bold uppercase text-[#ccff00] hover:underline"
                >
                  ABRIR →
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* BLOCK 3: VERIFIABLE PROTOCOL GUARANTEES BAND */}
        <section className="bg-[#0e0e12] text-[#f6f5f0] border-y border-[#0a0a0c]">
          <div className="max-w-6xl mx-auto px-5 sm:px-8 py-10 grid grid-cols-2 lg:grid-cols-4 gap-6">
            <div>
              <div className="font-mono text-2xl sm:text-3xl font-bold text-[#ccff00]">0%</div>
              <div className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#a1a1aa] mt-1">
                Huella residual tras el cierre
              </div>
            </div>
            <div>
              <div className="font-mono text-2xl sm:text-3xl font-bold text-white">5 FASES</div>
              <div className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#a1a1aa] mt-1">
                Visibles en tiempo real por código
              </div>
            </div>
            <div>
              <div className="font-mono text-2xl sm:text-3xl font-bold text-[#ff5500]">
                SOLO LECTURA
              </div>
              <div className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#a1a1aa] mt-1">
                Diagnóstico primero, rescate seguro
              </div>
            </div>
            <div>
              <div className="font-mono text-2xl sm:text-3xl font-bold text-white">LEY 1581</div>
              <div className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#a1a1aa] mt-1">
                Privacidad y consentimiento explícito
              </div>
            </div>
          </div>
        </section>

        {/* BLOCK 4: ASYMMETRIC BENTO GRID (8/4 & 5/7) — SERVICES FOR PERSONAS & PROFESIONALES */}
        <section id="servicios" className="max-w-6xl mx-auto px-5 sm:px-8 py-16 sm:py-24">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
            <div>
              <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#ff5500] font-bold">
                CAPACIDADES REALES PARA PERSONAS Y PROFESIONALES
              </span>
              <h2 className="text-3xl sm:text-5xl font-bold tracking-[-0.04em] mt-2 leading-none">
                Cuatro frentes críticos. Un solo protocolo.
              </h2>
            </div>
            <p className="text-sm text-[#52525b] max-w-sm">
              Diseñado para profesionales independientes, estudiantes y familias que necesitan
              respuestas reales sin formatear ni perder años de trabajo.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* 8 cols */}
            <article className="lg:col-span-8 bg-white border border-[#0a0a0c] p-7 sm:p-8 hard-shadow flex flex-col justify-between gap-6">
              <div className="flex items-start justify-between gap-4">
                <span className="font-mono text-xs text-[#ff5500] font-bold">
                  01 // RESCATE DE DATOS
                </span>
                <FolderSearch className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-2xl sm:text-3xl font-bold tracking-[-0.03em] mb-3">
                  Recuperación de carpetas, trabajos y documentos personales
                </h3>
                <p className="text-sm sm:text-base text-[#3f3f46] leading-relaxed">
                  Diagnosticamos primero las causas silenciosas más comunes en Windows 11/10 (como
                  eliminaciones de OneDrive Known Folder Move, cambios de perfil o corrupción de
                  sincronización) y recuperamos desde <strong>Volume Shadow Copies (VSS)</strong>,
                  respaldos locales, ZIPs y escaneo profundo sin sobreescribir tu disco.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 font-mono text-[11px]">
                <span className="px-2.5 py-1 bg-[#f6f5f0] border border-[#d6d4cb]">
                  VSS Shadow Copies
                </span>
                <span className="px-2.5 py-1 bg-[#f6f5f0] border border-[#d6d4cb]">
                  OneDrive / Drive Logs
                </span>
                <span className="px-2.5 py-1 bg-[#f6f5f0] border border-[#d6d4cb]">
                  NTFS $MFT &amp; PhotoRec
                </span>
              </div>
            </article>

            {/* 4 cols */}
            <article className="lg:col-span-4 bg-[#0e0e12] text-[#f6f5f0] border border-[#0a0a0c] p-7 flex flex-col justify-between gap-6">
              <div className="flex items-start justify-between gap-4">
                <span className="font-mono text-xs text-[#ccff00] font-bold">
                  02 // GARANTÍA
                </span>
                <Trash2 className="w-5 h-5 text-[#ccff00]" />
              </div>
              <div>
                <h3 className="text-2xl font-bold tracking-[-0.03em] mb-3">
                  Cierre Cero Huella
                </h3>
                <p className="text-sm text-[#a1a1aa] leading-relaxed">
                  Al cerrar tu caso eliminamos temporales, revocamos llaves y túneles efímeros, y
                  te entregamos un <strong className="text-white">Certificado SHA-256</strong> que
                  verifica que nadie conserva acceso a tu computador.
                </p>
              </div>
              <div className="font-mono text-[11px] text-[#ccff00] border-t border-[#25252d] pt-3">
                SIN BACKDOORS · SIN SERVICIOS RESIDENTES
              </div>
            </article>

            {/* 5 cols */}
            <article className="lg:col-span-5 bg-white border border-[#0a0a0c] p-7 flex flex-col justify-between gap-6">
              <div className="flex items-start justify-between gap-4">
                <span className="font-mono text-xs text-[#52525b] font-bold">
                  03 // AUDITORÍA FORENSE
                </span>
                <Radio className="w-5 h-5 text-[#ff5500]" />
              </div>
              <div>
                <h3 className="text-2xl font-bold tracking-[-0.03em] mb-3">
                  Descarte de hackeos, virus y accesos remotos
                </h3>
                <p className="text-sm text-[#3f3f46] leading-relaxed">
                  Inspeccionamos sesiones históricas de TeamViewer, AnyDesk y RDP, procesos sin
                  firma, persistencia oculta y tráfico real en red con Wireshark/tshark.
                </p>
              </div>
              <div className="font-mono text-[11px] text-[#52525b] border-t border-[#d6d4cb] pt-3">
                WIRESHARK · DEFENDER · PERSISTENCIA
              </div>
            </article>

            {/* 7 cols */}
            <article className="lg:col-span-7 bg-white border border-[#0a0a0c] p-7 sm:p-8 hard-shadow-light flex flex-col justify-between gap-6">
              <div className="flex items-start justify-between gap-4">
                <span className="font-mono text-xs text-[#ff5500] font-bold">
                  04 // IDENTIDAD &amp; EXPLICACIÓN HUMANA CON IA
                </span>
                <Eye className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-2xl sm:text-3xl font-bold tracking-[-0.03em] mb-3">
                  Radar de brechas en Dark Web + Reporte claro en español
                </h3>
                <p className="text-sm sm:text-base text-[#3f3f46] leading-relaxed">
                  Consultamos si tus correos o cuentas aparecen en filtraciones públicas o motores
                  OSINT, te indicamos exactamente qué contraseñas rotar y te entregamos un{" "}
                  <strong>Reporte Ejecutivo PDF</strong> que entiendes en 2 minutos, respaldado por
                  evidencia técnica auditable.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 font-mono text-[11px]">
                <span className="px-2.5 py-1 bg-[#f6f5f0] border border-[#d6d4cb]">
                  Verificación de Brechas
                </span>
                <span className="px-2.5 py-1 bg-[#f6f5f0] border border-[#d6d4cb]">
                  Plan de Rotación 2FA
                </span>
                <span className="px-2.5 py-1 bg-[#f6f5f0] border border-[#d6d4cb]">
                  Reporte PDF Exportable
                </span>
              </div>
            </article>
          </div>
        </section>

        {/* PROTOCOL 5-PHASE TIMELINE */}
        <section id="protocolo" className="border-y border-[#d6d4cb] bg-white py-16">
          <div className="max-w-6xl mx-auto px-5 sm:px-8">
            <div className="mb-10">
              <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#52525b]">
                METODOLOGÍA AUDITABLE (ESTÁNDAR ARTEX)
              </span>
              <h2 className="text-3xl sm:text-4xl font-bold tracking-[-0.04em] mt-2">
                Cómo trabajamos sobre tu computador, paso a paso.
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
              {PROTOCOL_STEPS.map((step) => (
                <div
                  key={step.code}
                  className="bg-[#f6f5f0] border border-[#d6d4cb] p-5 flex flex-col justify-between gap-4"
                >
                  <div className="flex items-center justify-between font-mono text-xs">
                    <span className="font-bold text-[#ff5500]">{step.num}</span>
                    <span className="text-[#52525b]">{step.code}</span>
                  </div>
                  <div>
                    <h3 className="font-bold text-base leading-snug mb-2">{step.title}</h3>
                    <p className="text-xs text-[#52525b] leading-relaxed">{step.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* BLOCK 5: INTERACTIVE AI EMERGENCY TRIAGE ENGINE */}
        <section id="triaje" className="max-w-6xl mx-auto px-5 sm:px-8 py-16 sm:py-24">
          <div className="mb-10 max-w-2xl">
            <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#ff5500] font-bold">
              DIAGNÓSTICO INMEDIATO GRATUITO
            </span>
            <h2 className="text-3xl sm:text-5xl font-bold tracking-[-0.04em] mt-2 leading-[0.98]">
              Prueba ahora el Triaje IA y abre tu caso.
            </h2>
            <p className="text-sm sm:text-base text-[#52525b] mt-3">
              Corre 100% funcional sin pagos previos: te da las reglas de primeros auxilios al
              instante y crea tu código de seguimiento para el Portal de Caso.
            </p>
          </div>

          <TriageSimulator />
        </section>

        {/* BLOCK 6: EDITORIAL SILENT FOOTER + CASE LOOKUP */}
        <footer className="bg-[#0e0e12] text-[#f6f5f0] border-t border-[#0a0a0c]">
          <div className="max-w-6xl mx-auto px-5 sm:px-8 py-14 grid grid-cols-1 md:grid-cols-12 gap-10 items-start">
            <div className="md:col-span-5 space-y-3">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 bg-[#ff5500] inline-block" />
                <span className="font-bold tracking-[-0.03em] uppercase">VINDOR RESCUE</span>
              </div>
              <p className="text-sm text-[#a1a1aa] leading-relaxed max-w-sm">
                Plataforma de apoyo en ciberseguridad defensiva, rescate documental asistido por IA
                y cierre certificable Cero Huella para personas y profesionales.
              </p>
              <div className="flex items-center gap-4 pt-2 font-mono text-[11px] text-[#8e8e9c]">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#ccff00]" />
                  Solo uso autorizado
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <FileCheck2 className="w-3.5 h-3.5 text-[#ccff00]" />
                  Ley 1581 CO
                </span>
              </div>
            </div>

            <div className="md:col-span-4 space-y-3">
              <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#8e8e9c]">
                CONSULTAR UN CASO EXISTENTE
              </div>
              <CaseLookupBar />
              <p className="font-mono text-[11px] text-[#71717a]">
                Prueba escribiendo <span className="text-[#ccff00]">VR-2026-DEMO</span>
              </p>
            </div>

            <div className="md:col-span-3 space-y-2 font-mono text-xs text-[#a1a1aa]">
              <div className="text-[11px] uppercase tracking-[0.12em] text-[#8e8e9c] mb-2">
                ECOSISTEMA
              </div>
              <div>Vindor AI · Bogotá, Colombia</div>
              <div>
                <Link href="/caso/VR-2026-DEMO" className="hover:text-[#ccff00]">
                  → Portal de Caso Demo
                </Link>
              </div>
              <div>
                <a href="#triaje" className="hover:text-[#ccff00]">
                  → Abrir Triaje Gratis
                </a>
              </div>
            </div>
          </div>
        </footer>
      </main>
    </div>
  );
}
