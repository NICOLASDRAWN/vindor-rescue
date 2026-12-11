import { NextRequest, NextResponse } from "next/server";
import { completeJob, saveScreenFrame } from "@/lib/bridge-store";
import { getCaseById } from "@/lib/case-store";

export const dynamic = "force-dynamic";

const MAX_DATA_URL_LEN = 2_400_000; // ~1.8 MB base64 JPEG safety cap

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
    dataUrl?: string;
    width?: number;
    height?: number;
    jobId?: string;
  };

  const dataUrl = String(body.dataUrl || "");
  if (!dataUrl.startsWith("data:image/jpeg;base64,") && !dataUrl.startsWith("data:image/png;base64,")) {
    return NextResponse.json({ ok: false, error: "Formato de imagen inválido." }, { status: 400 });
  }
  if (dataUrl.length > MAX_DATA_URL_LEN) {
    return NextResponse.json({ ok: false, error: "Captura demasiado grande." }, { status: 413 });
  }

  const width = Number(body.width) || 1280;
  const height = Number(body.height) || 720;
  const frame = saveScreenFrame(rescueCase.id, dataUrl, width, height);

  if (body.jobId) {
    completeJob(
      rescueCase.id,
      String(body.jobId),
      true,
      `Captura de pantalla recibida (${width}x${height} px).`,
    );
  }

  return NextResponse.json({ ok: true, capturedAt: frame.capturedAt });
}
