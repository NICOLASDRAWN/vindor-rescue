import { NextResponse } from "next/server";
import { getCaseById } from "@/lib/case-store";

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
