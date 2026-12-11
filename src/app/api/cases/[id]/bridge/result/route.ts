import { NextRequest, NextResponse } from "next/server";
import {
  completeJob,
  REMOTE_COMMANDS,
  saveHealthSnapshot,
  type PcHealthSnapshot,
} from "@/lib/bridge-store";
import { getCaseById, saveCase } from "@/lib/case-store";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const rescueCase = await getCaseById(id);
  if (!rescueCase) {
    return NextResponse.json({ ok: false, error: "Caso no encontrado." }, { status: 404 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    jobId?: string;
    ok?: boolean;
    output?: string;
  };

  const jobId = String(body.jobId || "");
  const ok = Boolean(body.ok);
  const output = String(body.output || "(sin salida)").trim().slice(0, 6000);

  const job = completeJob(rescueCase.id, jobId, ok, output);
  if (!job) {
    return NextResponse.json({ ok: false, error: "Trabajo no encontrado." }, { status: 404 });
  }

  if (job.command === "pc_health_audit" && ok) {
    try {
      const parsed = JSON.parse(output) as PcHealthSnapshot;
      if (typeof parsed.score === "number") {
        saveHealthSnapshot(rescueCase.id, parsed);
        const evId = "EV-HEALTH-SCORE";
        const detail = `Salud del equipo: ${parsed.score}/100 · Disco C: ${parsed.diskFreeGB} GB libres (${parsed.diskFreePct}%) · RAM usada: ${parsed.ramUsedPct}% · Basura %TEMP%: ${parsed.tempMB} MB · Inicio: ${parsed.startupCount} apps · Ping DNS: ${parsed.dnsPingMs >= 0 ? parsed.dnsPingMs + " ms" : "N/D"} · Apps por actualizar: ${parsed.outdatedAppsCount}.`;
        const nextEvidence = rescueCase.evidence.filter((e) => e.id !== evId);
        nextEvidence.push({
          id: evId,
          category: "Puntaje de Salud PC (0–100)",
          verdict: parsed.score >= 80 ? "clean" : "attention",
          detail,
        });
        const updated = { ...rescueCase, evidence: nextEvidence };
        await saveCase(updated);
        return NextResponse.json({ ok: true, job, health: parsed, rescueCase: updated });
      }
    } catch {
      // Fall back to regular evidence text logging if output isn't JSON
    }
  }

  // Record diagnostic result directly into the Case Evidence Ledger (skip raw screen frames)
  if (job.command !== "capture_screen") {
    const spec = REMOTE_COMMANDS[job.command];
    const evId = `EV-REM-${job.command.toUpperCase().slice(0, 10)}`;
    const compact = output.replace(/\r?\n+/g, " | ").slice(0, 320);
    const verdict =
      !ok || /denegado|denied|error|0 instant|sin copias/i.test(output) ? "attention" : "clean";

    const nextEvidence = rescueCase.evidence.filter((e) => e.id !== evId);
    nextEvidence.push({
      id: evId,
      category: `${spec.evidenceCategory} (Remoto)`,
      verdict,
      detail: compact,
    });

    const updated = { ...rescueCase, evidence: nextEvidence };
    await saveCase(updated);
    return NextResponse.json({ ok: true, job, rescueCase: updated });
  }

  return NextResponse.json({ ok: true, job });
}
