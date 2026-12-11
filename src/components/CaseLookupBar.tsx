"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";

export function CaseLookupBar() {
  const [code, setCode] = useState("");
  const router = useRouter();

  function onSubmit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const cleaned = code.trim().toUpperCase();
    if (!cleaned) return;
    router.push(`/caso/${encodeURIComponent(cleaned)}`);
  }

  return (
    <form onSubmit={onSubmit} className="flex items-stretch gap-2 w-full max-w-sm">
      <input
        type="text"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        placeholder="Código (ej. VR-2026-DEMO)"
        aria-label="Código de caso Vindor Rescue"
        className="flex-1 bg-[#16161c] border border-[#343440] text-[#f6f5f0] placeholder:text-[#71717a] px-3 py-2 font-mono text-xs uppercase focus:outline-none focus:border-[#ff5500]"
      />
      <button
        type="submit"
        className="px-3.5 py-2 bg-[#f6f5f0] text-[#0a0a0c] font-mono text-xs font-bold uppercase tracking-[0.06em] hover:bg-[#ff5500] hover:text-white transition-colors inline-flex items-center gap-1 cursor-pointer"
      >
        VER
        <ArrowRight className="w-3.5 h-3.5" />
      </button>
    </form>
  );
}
