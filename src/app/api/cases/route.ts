import { NextResponse } from "next/server";
import { listAllCases } from "@/lib/case-store";

export async function GET() {
  const cases = await listAllCases();
  return NextResponse.json({ ok: true, total: cases.length, cases });
}
