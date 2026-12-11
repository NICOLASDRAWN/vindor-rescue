import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { OperatorConsole } from "@/components/OperatorConsole";
import { listAllCases } from "@/lib/case-store";

export const dynamic = "force-dynamic";

export default async function OperatorPage({
  searchParams,
}: {
  searchParams: Promise<{ case?: string }>;
}) {
  const [{ case: requestedCase }, cases] = await Promise.all([searchParams, listAllCases()]);

  return (
    <div className="min-h-screen bg-[#f6f5f0] text-[#0a0a0c]">
      <header className="bg-white border-b border-[#0a0a0c] sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 font-mono text-xs uppercase text-[#52525b] hover:text-[#0a0a0c]"
            >
              <ArrowLeft className="w-4 h-4" />
              INICIO
            </Link>
            <span className="text-[#d6d4cb]">/</span>
            <span className="font-bold text-sm tracking-[-0.03em] uppercase">
              VINDOR RESCUE <span className="text-[#ff5500]">// OPERADOR</span>
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden sm:inline-block font-mono text-[11px] px-2.5 py-1 bg-[#0e0e12] text-[#ccff00]">
              OLLAMA GPU + PLAYBOOKS · $0
            </span>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
        <OperatorConsole initialCases={cases} initialCaseId={requestedCase} />
      </main>
    </div>
  );
}
