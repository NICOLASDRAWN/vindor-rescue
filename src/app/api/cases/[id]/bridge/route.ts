import { NextRequest, NextResponse } from "next/server";
import {
  disconnectBridge,
  enqueueJob,
  getBridgeSnapshot,
  isAllowedCommand,
} from "@/lib/bridge-store";
import { getCaseById } from "@/lib/case-store";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const rescueCase = await getCaseById(id);
  if (!rescueCase) {
    return NextResponse.json({ ok: false, error: "Caso no encontrado." }, { status: 404 });
  }
  return NextResponse.json({
    ok: true,
    bridge: getBridgeSnapshot(rescueCase.id),
  });
}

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
    command?: string;
    action?: string;
  };

  if (body.action === "disconnect") {
    disconnectBridge(rescueCase.id);
    return NextResponse.json({ ok: true, bridge: getBridgeSnapshot(rescueCase.id) });
  }

  const command = String(body.command || "");
  if (!isAllowedCommand(command)) {
    return NextResponse.json(
      { ok: false, error: "Comando no permitido por la lista blanca defensiva." },
      { status: 400 },
    );
  }

  const job = enqueueJob(rescueCase.id, command);
  return NextResponse.json({
    ok: true,
    job,
    bridge: getBridgeSnapshot(rescueCase.id),
  });
}
