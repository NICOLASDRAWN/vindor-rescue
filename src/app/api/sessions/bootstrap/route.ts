import { NextRequest, NextResponse } from "next/server";
import { saveCase } from "@/lib/case-store";
import { generateRescueCase } from "@/lib/triage-engine";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      hostname?: string;
      os?: string;
    };
    const hostLabel = String(body.hostname || "Equipo Windows").trim().slice(0, 40);

    const rescueCase = await generateRescueCase({
      category: "missing_files",
      os: "windows_11_10",
      clientAlias: `${hostLabel} (App Escritorio)`,
      userNotes: "Sesión iniciada desde la aplicación de escritorio VindorRescue.exe.",
    });

    await saveCase(rescueCase);

    return NextResponse.json(
      {
        ok: true,
        caseId: rescueCase.id,
        portalPath: `/caso/${rescueCase.id}`,
        rescueCase,
      },
      { status: 201 },
    );
  } catch {
    return NextResponse.json(
      { ok: false, error: "No se pudo inicializar la sesión de escritorio." },
      { status: 500 },
    );
  }
}
