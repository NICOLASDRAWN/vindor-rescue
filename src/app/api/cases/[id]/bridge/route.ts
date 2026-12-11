import { NextRequest, NextResponse } from "next/server";
import {
  disconnectBridge,
  enqueueJob,
  getBridgeSnapshot,
  isAllowedCommand,
  setStreamActive,
  validateStartupName,
  validateSupportCmd,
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
    args?: string;
    action?: string;
    active?: boolean;
  };

  if (body.action === "disconnect") {
    disconnectBridge(rescueCase.id);
    return NextResponse.json({ ok: true, bridge: getBridgeSnapshot(rescueCase.id) });
  }

  if (body.action === "set_stream") {
    setStreamActive(rescueCase.id, Boolean(body.active));
    return NextResponse.json({ ok: true, bridge: getBridgeSnapshot(rescueCase.id) });
  }

  const command = String(body.command || "");
  if (!isAllowedCommand(command)) {
    return NextResponse.json(
      { ok: false, error: "Comando no permitido por la lista blanca defensiva." },
      { status: 400 },
    );
  }

  let validatedArgs: string | undefined;
  if (command === "support_cmd") {
    const snap = getBridgeSnapshot(rescueCase.id);
    if (!snap.controlEnabled) {
      return NextResponse.json(
        { ok: false, error: "El cliente desactivó el control remoto para comandos de consola." },
        { status: 403 },
      );
    }
    const check = validateSupportCmd(String(body.args || ""));
    if (!check.ok) {
      return NextResponse.json({ ok: false, error: check.error }, { status: 400 });
    }
    validatedArgs = check.cmd;
  } else if (command === "disable_startup_entry") {
    const snap = getBridgeSnapshot(rescueCase.id);
    if (!snap.controlEnabled) {
      return NextResponse.json(
        { ok: false, error: "El cliente desactivó el control remoto." },
        { status: 403 },
      );
    }
    const check = validateStartupName(String(body.args || ""));
    if (!check.ok) {
      return NextResponse.json({ ok: false, error: check.error }, { status: 400 });
    }
    validatedArgs = check.name;
  }

  const job = enqueueJob(rescueCase.id, command, validatedArgs);
  return NextResponse.json({
    ok: true,
    job,
    bridge: getBridgeSnapshot(rescueCase.id),
  });
}
