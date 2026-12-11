import { NextRequest, NextResponse } from "next/server";
import { completeJob, saveScreenFrame } from "@/lib/bridge-store";
import { getCaseById } from "@/lib/case-store";

export const dynamic = "force-dynamic";

const MAX_BYTES = 1_800_000;

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const rescueCase = await getCaseById(id);
  if (!rescueCase) {
    return NextResponse.json({ ok: false, error: "Caso no encontrado." }, { status: 404 });
  }

  const contentType = req.headers.get("content-type") || "";
  let buf: Buffer;
  let width = Number(req.headers.get("x-frame-width")) || 1280;
  let height = Number(req.headers.get("x-frame-height")) || 720;
  let jobId = req.headers.get("x-job-id") || "";

  if (contentType.includes("image/jpeg")) {
    const ab = await req.arrayBuffer();
    if (ab.byteLength < 100 || ab.byteLength > MAX_BYTES) {
      return NextResponse.json({ ok: false, error: "Tamaño de frame inválido." }, { status: 413 });
    }
    buf = Buffer.from(ab);
  } else {
    const body = (await req.json().catch(() => ({}))) as {
      dataUrl?: string;
      width?: number;
      height?: number;
      jobId?: string;
    };
    const dataUrl = String(body.dataUrl || "");
    const prefix = "data:image/jpeg;base64,";
    if (!dataUrl.startsWith(prefix)) {
      return NextResponse.json({ ok: false, error: "Formato JPEG requerido." }, { status: 400 });
    }
    buf = Buffer.from(dataUrl.slice(prefix.length), "base64");
    if (buf.byteLength > MAX_BYTES) {
      return NextResponse.json({ ok: false, error: "Captura demasiado grande." }, { status: 413 });
    }
    width = Number(body.width) || width;
    height = Number(body.height) || height;
    jobId = body.jobId || jobId;
  }

  const meta = saveScreenFrame(rescueCase.id, buf, width, height);
  if (jobId) {
    completeJob(
      rescueCase.id,
      String(jobId),
      true,
      `Captura de pantalla recibida (${meta.width}x${meta.height} px).`,
    );
  }

  return NextResponse.json({ ok: true, seq: meta.seq, capturedAt: meta.capturedAt });
}
