import { NextRequest, NextResponse } from "next/server";
import { getLatestScreenBuffer } from "@/lib/bridge-store";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const frame = getLatestScreenBuffer(id);
  if (!frame) {
    return new NextResponse(null, { status: 204 });
  }
  return new NextResponse(new Uint8Array(frame.buf), {
    status: 200,
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "no-store, no-cache, must-revalidate",
      "X-Frame-Seq": String(frame.meta.seq),
      "X-Frame-Width": String(frame.meta.width),
      "X-Frame-Height": String(frame.meta.height),
    },
  });
}
