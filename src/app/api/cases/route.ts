import { NextResponse } from "next/server";
import { getLiveBridgeMap } from "@/lib/bridge-store";
import { listAllCases } from "@/lib/case-store";

export const dynamic = "force-dynamic";

export async function GET() {
  const cases = await listAllCases();
  const liveBridges = getLiveBridgeMap();
  return NextResponse.json({
    ok: true,
    total: cases.length,
    cases,
    liveBridges,
  });
}
