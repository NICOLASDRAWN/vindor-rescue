import { NextRequest, NextResponse } from "next/server";
import { enqueueInput, getBridgeSnapshot, type InputEvent } from "@/lib/bridge-store";
import { getCaseById } from "@/lib/case-store";

export const dynamic = "force-dynamic";

const ALLOWED_TYPES = new Set<InputEvent["type"]>([
  "click",
  "dblclick",
  "rclick",
  "mousedown",
  "mouseup",
  "move",
  "scroll",
  "text",
  "key",
]);

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const rescueCase = await getCaseById(id);
  if (!rescueCase) {
    return NextResponse.json({ ok: false, error: "Caso no encontrado." }, { status: 404 });
  }

  const snap = getBridgeSnapshot(rescueCase.id);
  if (!snap.connected) {
    return NextResponse.json({ ok: false, error: "El equipo remoto no está conectado." }, { status: 409 });
  }
  if (!snap.controlEnabled) {
    return NextResponse.json(
      { ok: false, error: "El cliente pausó temporalmente el control remoto de mouse y teclado." },
      { status: 403 },
    );
  }

  const body = (await req.json().catch(() => ({}))) as Partial<InputEvent>;
  if (!body.type || !ALLOWED_TYPES.has(body.type)) {
    return NextResponse.json({ ok: false, error: "Tipo de evento inválido." }, { status: 400 });
  }

  const clamp01 = (v: unknown) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return 0.5;
    return Math.min(1, Math.max(0, n));
  };

  const ev = enqueueInput(rescueCase.id, {
    type: body.type,
    x: body.x !== undefined ? clamp01(body.x) : undefined,
    y: body.y !== undefined ? clamp01(body.y) : undefined,
    delta: body.delta !== undefined ? Math.max(-600, Math.min(600, Number(body.delta) || 0)) : undefined,
    text: typeof body.text === "string" ? body.text.slice(0, 300) : undefined,
    key: typeof body.key === "string" ? body.key.slice(0, 32) : undefined,
  });

  return NextResponse.json({ ok: true, event: ev });
}
