"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  FolderSearch,
  Loader2,
  MailWarning,
  MessageCircle,
  ShieldAlert,
  Terminal,
} from "lucide-react";
import type { EmergencyCategory, OperatingSystem, RescueCase } from "@/lib/types";

type ButtonState = "idle" | "loading" | "success" | "error";

const SYMPTOMS: Array<{
  id: EmergencyCategory;
  code: string;
  title: string;
  subtitle: string;
  icon: typeof FolderSearch;
}> = [
  {
    id: "missing_files",
    code: "01",
    title: "Desaparecieron mis carpetas o archivos",
    subtitle: "Escritorio vacío, fallo de OneDrive/Drive, documentos personales o trabajo borrado.",
    icon: FolderSearch,
  },
  {
    id: "suspected_intrusion",
    code: "02",
    title: "Creo que entraron a mi computador",
    subtitle: "Accesos remotos raros (AnyDesk/TeamViewer), movimiento extraño o sospecha de virus.",
    icon: ShieldAlert,
  },
  {
    id: "phishing_accounts",
    code: "03",
    title: "Correo sospechoso o cuenta comprometida",
    subtitle: "Abrí un enlace raro, alertas de inicio de sesión o quiero revisar filtraciones en Dark Web.",
    icon: MailWarning,
  },
  {
    id: "slow_strange_pc",
    code: "04",
    title: "Ventanas extrañas o lentitud súbita",
    subtitle: "Comportamiento inusual en Chrome/Edge, procesos desconocidos o alertas raras.",
    icon: Terminal,
  },
];

export function TriageSimulator() {
  const [category, setCategory] = useState<EmergencyCategory>("missing_files");
  const [os, setOs] = useState<OperatingSystem>("windows_11_10");
  const [clientAlias, setClientAlias] = useState("");
  const [userNotes, setUserNotes] = useState("");
  const [btnState, setBtnState] = useState<ButtonState>("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const [createdCase, setCreatedCase] = useState<RescueCase | null>(null);

  async function handleSubmit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (btnState === "loading") return;

    setBtnState("loading");
    setErrorMsg("");

    try {
      const res = await fetch("/api/triage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          os,
          clientAlias,
          userNotes,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        rescueCase?: RescueCase;
        error?: string;
      };

      if (!res.ok || !data.ok || !data.rescueCase) {
        throw new Error(data.error || "No pudimos generar el diagnóstico.");
      }

      setCreatedCase(data.rescueCase);
      setBtnState("success");
      setTimeout(() => setBtnState("idle"), 2500);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Error de conexión.");
      setBtnState("error");
      setTimeout(() => setBtnState("idle"), 3000);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left 7 cols: Interactive Intake Form */}
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-7 bg-white border border-[#0a0a0c] p-6 sm:p-8 hard-shadow"
      >
        <div className="flex items-center justify-between border-b border-[#d6d4cb] pb-4 mb-6">
          <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#ff5500] font-bold">
            TRIAJE INTERACTIVO IA // $0 SIN REGISTRO
          </span>
          <span className="font-mono text-[11px] text-[#52525b]">PASO 1 DE 1</span>
        </div>

        <fieldset className="mb-6">
          <legend className="text-sm font-bold uppercase tracking-[0.06em] mb-3">
            1. ¿Qué ocurrió exactamente?
          </legend>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {SYMPTOMS.map((item) => {
              const Icon = item.icon;
              const active = category === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setCategory(item.id)}
                  className={`text-left p-4 border transition-colors cursor-pointer ${
                    active
                      ? "bg-[#0a0a0c] text-[#f6f5f0] border-[#0a0a0c]"
                      : "bg-[#f6f5f0] text-[#0a0a0c] border-[#d6d4cb] hover:border-[#0a0a0c]"
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span
                      className={`font-mono text-[11px] ${
                        active ? "text-[#ff5500]" : "text-[#52525b]"
                      }`}
                    >
                      CASO {item.code}
                    </span>
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="font-bold text-sm leading-snug mb-1">{item.title}</div>
                  <div
                    className={`text-xs leading-relaxed ${
                      active ? "text-[#b4b4be]" : "text-[#52525b]"
                    }`}
                  >
                    {item.subtitle}
                  </div>
                </button>
              );
            })}
          </div>
        </fieldset>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-5">
          <div>
            <label
              htmlFor="triage-os"
              className="block font-mono text-[11px] uppercase tracking-[0.08em] text-[#52525b] mb-1.5"
            >
              2. Sistema Operativo
            </label>
            <select
              id="triage-os"
              value={os}
              onChange={(e) => setOs(e.target.value as OperatingSystem)}
              className="w-full bg-[#f6f5f0] border border-[#0a0a0c] px-3 py-2.5 text-sm font-mono focus:outline-none focus:border-[#ff5500]"
            >
              <option value="windows_11_10">Windows 11 / Windows 10</option>
              <option value="macos">macOS (MacBook / iMac)</option>
              <option value="other">Otro / Celular + Correo</option>
            </select>
          </div>
          <div>
            <label
              htmlFor="triage-alias"
              className="block font-mono text-[11px] uppercase tracking-[0.08em] text-[#52525b] mb-1.5"
            >
              3. Tu nombre o alias (opcional)
            </label>
            <input
              id="triage-alias"
              type="text"
              maxLength={48}
              value={clientAlias}
              onChange={(e) => setClientAlias(e.target.value)}
              placeholder="Ej. Laura — Bogotá"
              className="w-full bg-[#f6f5f0] border border-[#d6d4cb] focus:border-[#0a0a0c] px-3 py-2.5 text-sm focus:outline-none"
            />
          </div>
        </div>

        <div className="mb-6">
          <label
            htmlFor="triage-notes"
            className="block font-mono text-[11px] uppercase tracking-[0.08em] text-[#52525b] mb-1.5"
          >
            4. Cuéntanos brevemente qué notaste (opcional — nuestra IA local lo analiza)
          </label>
          <textarea
            id="triage-notes"
            rows={3}
            maxLength={500}
            value={userNotes}
            onChange={(e) => setUserNotes(e.target.value)}
            placeholder="Ej. Tenía mis carpetas del trabajo y documentos personales en el Escritorio y hoy aparecieron vacías..."
            className="w-full bg-[#f6f5f0] border border-[#d6d4cb] focus:border-[#0a0a0c] p-3 text-sm leading-relaxed focus:outline-none resize-none"
          />
        </div>

        {/* Jakob Nielsen 4-State Async Button */}
        <button
          type="submit"
          disabled={btnState === "loading"}
          aria-busy={btnState === "loading"}
          className={`w-full py-4 px-5 font-mono text-xs sm:text-sm font-bold uppercase tracking-[0.08em] border border-[#0a0a0c] flex items-center justify-center gap-2.5 transition-transform active:translate-x-[2px] active:translate-y-[2px] cursor-pointer disabled:opacity-80 disabled:cursor-wait ${
            btnState === "success"
              ? "bg-[#ccff00] text-[#0a0a0c]"
              : btnState === "error"
                ? "bg-[#b91c1c] text-white"
                : "bg-[#ff5500] text-white hover:bg-[#e04b00]"
          }`}
        >
          {btnState === "loading" && (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              ANALIZANDO INCIDENTE Y GENERANDO CASO...
            </>
          )}
          {btnState === "success" && (
            <>
              <Check className="w-4 h-4" />
              DIAGNÓSTICO Y CASO GENERADOS
            </>
          )}
          {btnState === "error" && (
            <>
              <AlertTriangle className="w-4 h-4" />
              REINTENTAR DIAGNÓSTICO
            </>
          )}
          {btnState === "idle" && (
            <>
              GENERAR DIAGNÓSTICO Y PRIMEROS AUXILIOS
              <ArrowUpRight className="w-4 h-4" />
            </>
          )}
        </button>

        {errorMsg && (
          <p className="mt-3 font-mono text-xs text-[#b91c1c]" role="alert">
            {errorMsg}
          </p>
        )}
      </form>

      {/* Right 5 cols: Live First-Aid & Case Output */}
      <div className="lg:col-span-5 bg-[#0e0e12] text-[#f6f5f0] border border-[#0a0a0c] p-6 sm:p-8 hard-shadow-accent">
        {!createdCase ? (
          <div className="space-y-5">
            <div className="flex items-center justify-between border-b border-[#25252d] pb-4">
              <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#ccff00]">
                SALIDA EN TIEMPO REAL
              </span>
              <span className="font-mono text-[11px] text-[#8e8e9c]">STANDBY</span>
            </div>
            <h3 className="text-2xl font-bold tracking-[-0.03em] leading-tight">
              Recibe tu plan de primeros auxilios en menos de 3 segundos.
            </h3>
            <p className="text-sm text-[#a1a1aa] leading-relaxed">
              Al pulsar el botón, Vindor Rescue evalúa tu emergencia, te indica exactamente{" "}
              <strong className="text-white">qué NO debes tocar</strong> para no perder datos y crea
              un <strong className="text-white">Portal de Caso real</strong> con seguimiento de las
              5 fases y Certificado Cero Huella.
            </p>
            <div className="border-t border-[#25252d] pt-5 space-y-2.5 font-mono text-xs text-[#a1a1aa]">
              <div>01 // Sin crear cuenta ni pagar para el triaje inicial</div>
              <div>02 // Funciona con IA local gratuita o motor forense</div>
              <div>03 // Puedes ver ahora mismo un caso real anonimizado</div>
            </div>
            <Link
              href="/caso/VR-2026-DEMO"
              className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-[0.08em] text-[#ccff00] hover:underline pt-2"
            >
              EXPLORAR CASO DEMO (VR-2026-DEMO)
              <ArrowUpRight className="w-4 h-4" />
            </Link>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex items-center justify-between border-b border-[#25252d] pb-3">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8e8e9c]">
                  CASO ABIERTO
                </div>
                <div className="font-mono text-lg font-bold text-[#ccff00]">{createdCase.id}</div>
              </div>
              <span className="font-mono text-[11px] px-2.5 py-1 bg-[#ff5500] text-[#0a0a0c] font-bold">
                SEVERIDAD {createdCase.severity}
              </span>
            </div>

            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8e8e9c] mb-1">
                EVALUACIÓN ({createdCase.aiEngine === "ollama-local" ? "IA LOCAL GPU" : "MOTOR FORENSE"})
              </div>
              <p className="text-sm text-[#f4f4f0] leading-relaxed">{createdCase.aiSummary}</p>
            </div>

            <div className="border border-[#b91c1c] bg-[#1c1012] p-4">
              <div className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#fca5a5] font-bold mb-2">
                QUÉ NO HACER EN LOS PRÓXIMOS 5 MINUTOS
              </div>
              <ul className="space-y-1.5 text-xs text-[#f4f4f0] leading-relaxed">
                {createdCase.doNotDo.map((rule) => (
                  <li key={rule}>• {rule}</li>
                ))}
              </ul>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              <Link
                href={`/caso/${createdCase.id}`}
                className="flex-1 py-3 px-4 bg-[#f6f5f0] text-[#0a0a0c] font-mono text-xs font-bold uppercase tracking-[0.06em] text-center hover:bg-[#ccff00] transition-colors flex items-center justify-center gap-1.5"
              >
                ABRIR PORTAL DEL CASO
                <ArrowUpRight className="w-4 h-4" />
              </Link>
              <a
                href={createdCase.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 py-3 px-4 border border-[#ccff00] text-[#ccff00] font-mono text-xs font-bold uppercase tracking-[0.06em] text-center hover:bg-[#ccff00] hover:text-[#0a0a0c] transition-colors flex items-center justify-center gap-1.5"
              >
                <MessageCircle className="w-4 h-4" />
                ENVIAR A WHATSAPP
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
