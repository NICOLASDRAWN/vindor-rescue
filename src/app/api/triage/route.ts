import { NextRequest, NextResponse } from "next/server";
import { saveCase } from "@/lib/case-store";
import { generateRescueCase } from "@/lib/triage-engine";
import type { EmergencyCategory, OperatingSystem, TriageRequest } from "@/lib/types";

const ALLOWED_CATEGORIES: EmergencyCategory[] = [
  "missing_files",
  "suspected_intrusion",
  "phishing_accounts",
  "slow_strange_pc",
];

const ALLOWED_OS: OperatingSystem[] = ["windows_11_10", "macos", "other"];

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Partial<TriageRequest>;
    if (!body.category || !ALLOWED_CATEGORIES.includes(body.category)) {
      return NextResponse.json(
        { ok: false, error: "Selecciona un tipo de emergencia válido." },
        { status: 400 },
      );
    }

    const os: OperatingSystem =
      body.os && ALLOWED_OS.includes(body.os) ? body.os : "windows_11_10";

    const rescueCase = await generateRescueCase({
      category: body.category,
      os,
      clientAlias: body.clientAlias,
      userNotes: body.userNotes,
    });

    await saveCase(rescueCase);

    return NextResponse.json({ ok: true, rescueCase }, { status: 201 });
  } catch {
    return NextResponse.json(
      { ok: false, error: "No pudimos procesar el triaje. Intenta de nuevo." },
      { status: 500 },
    );
  }
}
