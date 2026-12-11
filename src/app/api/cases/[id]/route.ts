import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { DEMO_CASE, getCaseById, saveCase } from "@/lib/case-store";
import { parseReadOnlyTriageReport } from "@/lib/triage-parser";
import type { EvidenceRecord, PhaseStatus } from "@/lib/types";

interface PatchCaseBody {
  action?: "advance_phase" | "set_phase" | "add_evidence" | "import_triage" | "issue_certificate";
  phaseIndex?: number;
  phaseStatus?: PhaseStatus;
  evidence?: Omit<EvidenceRecord, "id">;
  triageText?: string;
  removedArtifactsCount?: number;
  aiSummary?: string;
}

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const rescueCase = await getCaseById(id);
  if (!rescueCase) {
    return NextResponse.json(
      { ok: false, error: "No encontramos un caso con ese código." },
      { status: 404 },
    );
  }
  return NextResponse.json({ ok: true, rescueCase });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const cleanId = id.trim().toUpperCase();
  if (cleanId === DEMO_CASE.id) {
    return NextResponse.json(
      { ok: false, error: "El caso demo es de solo lectura. Crea un caso nuevo para editarlo." },
      { status: 400 },
    );
  }

  const existing = await getCaseById(cleanId);
  if (!existing) {
    return NextResponse.json({ ok: false, error: "Caso no encontrado." }, { status: 404 });
  }

  const body = (await req.json()) as PatchCaseBody;
  const now = new Date().toISOString();
  const updated = structuredClone(existing);
  updated.updatedAt = now;

  if (body.action === "advance_phase") {
    const activeIdx = updated.phases.findIndex((p) => p.status === "active");
    if (activeIdx >= 0) {
      updated.phases[activeIdx].status = "completed";
      updated.phases[activeIdx].completedAt = now;
      if (activeIdx + 1 < updated.phases.length) {
        updated.phases[activeIdx + 1].status = "active";
      }
    }
  } else if (body.action === "set_phase" && typeof body.phaseIndex === "number" && body.phaseStatus) {
    const phase = updated.phases.find((p) => p.index === body.phaseIndex);
    if (phase) {
      phase.status = body.phaseStatus;
      if (body.phaseStatus === "completed") phase.completedAt = now;
    }
  } else if (body.action === "add_evidence" && body.evidence) {
    const nextNum = String(updated.evidence.length + 1).padStart(2, "0");
    updated.evidence.push({
      id: `EV-${nextNum}`,
      category: body.evidence.category.trim().slice(0, 60) || "Hallazgo",
      verdict: body.evidence.verdict,
      detail: body.evidence.detail.trim().slice(0, 400),
    });
  } else if (body.action === "import_triage" && body.triageText) {
    const parsed = parseReadOnlyTriageReport(body.triageText);
    const nonDuplicate = updated.evidence.filter(
      (e) => !["EV-DEFENDER", "EV-VSS", "EV-TASKS", "EV-NET"].includes(e.id),
    );
    updated.evidence = [...nonDuplicate, ...parsed.evidence];
    // Mark Phase 2 (SISTEMA) as completed and advance Phase 3 (RED) to active
    const p2 = updated.phases.find((p) => p.index === 2);
    const p3 = updated.phases.find((p) => p.index === 3);
    if (p2) {
      p2.status = "completed";
      p2.completedAt = now;
      p2.summary = `Reporte solo-lectura importado (${parsed.hostname}): ${parsed.vssCount} VSS, ${parsed.nonMsTasksCount} tareas no-MS, ${parsed.tcpEstablishedCount} TCP.`;
    }
    if (p3 && p3.status === "pending") {
      p3.status = "active";
    }
  } else if (body.action === "issue_certificate") {
    for (const p of updated.phases) {
      p.status = "completed";
      if (!p.completedAt) p.completedAt = now;
    }
    const removed = Number(body.removedArtifactsCount ?? 12);
    const certHash = crypto
      .createHash("sha256")
      .update(`${updated.id}:${now}:ZERO-TRACE:${removed}:${updated.evidence.length}`)
      .digest("hex");
    updated.zeroTraceCertificate = {
      status: "issued",
      sha256: certHash,
      issuedAt: now,
      removedArtifactsCount: removed,
    };
  }

  if (typeof body.aiSummary === "string" && body.aiSummary.trim().length > 10) {
    updated.aiSummary = body.aiSummary.trim().slice(0, 800);
  }

  await saveCase(updated);
  return NextResponse.json({ ok: true, rescueCase: updated });
}
