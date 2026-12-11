import { NextRequest, NextResponse } from "next/server";
import { completeJob, REMOTE_COMMANDS } from "@/lib/bridge-store";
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
