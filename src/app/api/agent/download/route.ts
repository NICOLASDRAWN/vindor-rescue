import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { NextResponse } from "next/server";

const AGENT_BIN = path.join(process.cwd(), "agent-go", "bin", "vindor-agent.exe");

export async function GET() {
  try {
    const data = await fs.readFile(AGENT_BIN);
    const sha256 = crypto.createHash("sha256").update(data).digest("hex");
    return new NextResponse(data, {
      status: 200,
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": 'attachment; filename="vindor-agent.exe"',
        "Content-Length": String(data.length),
        "X-Content-SHA256": sha256,
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Binario vindor-agent.exe aún no compilado en este entorno. Ejecuta 'go build' dentro de agent-go/.",
      },
      { status: 404 },
    );
  }
}
