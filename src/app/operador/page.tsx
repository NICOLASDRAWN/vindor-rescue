import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { OperatorConsole } from "@/components/OperatorConsole";
import { listAllCases } from "@/lib/case-store";

export const dynamic = "force-dynamic";

export default async function OperatorPage() {
  const cases = await listAllCases();

  return (
    <div className="min-h-screen bg-[#f6f5f0] text-[#0a0a0c]">
      <header className="bg-white border-b border-[#d6d4cb]">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 font-mono text-xs uppercase text-[#52525b] hover:text-[#0a0a0c]"
            >
              <ArrowLeft className="w-4 h-4" />
              INICIO
            </Link>
            <span className="text-[#d6d4cb]">/</span>
            <span className="font-bold text-sm tracking-[-0.03em] uppercase">
              VINDOR RESCUE // CONSOLA DE OPERADOR LOCAL
            </span>
          </div>
          <span className="font-mono text-[11px] px-2.5 py-1 bg-[#0e0e12] text-[#ccff00]">
            MODO LOCAL $0
          </span>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-5 sm:px-8 py-10">
        <div className="mb-8">
          <h1 className="text-3xl sm:text-4xl font-bold tracking-[-0.04em]">
            Gestión de Casos, Importador de Triaje y Cierre Cero Huella
          </h1>
          <p className="text-sm text-[#52525b] mt-2 max-w-2xl">
            Administra los casos abiertos desde la landing, importa reportes generados por el kit
            solo-lectura <code className="font-mono">(.ps1 → .txt)</code> y sella el certificado
            SHA-256 visible para cada persona en <code className="font-mono">/caso/[id]</code>.
          </p>
        </div>

        <OperatorConsole initialCases={cases} />
      </main>
    </div>
  );
}
