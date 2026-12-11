import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

const DESKTOP_BIN = path.join(process.cwd(), "agent-go", "bin", "VindorRescue.exe");
const CLI_BIN = path.join(process.cwd(), "agent-go", "bin", "vindor-agent.exe");

export async function GET(req: NextRequest) {
  const wantsCli = req.nextUrl.searchParams.get("cli") === "1";
  const targetPath = wantsCli ? CLI_BIN : DESKTOP_BIN;
  const filename = wantsCli ? "vindor-agent.exe" : "VindorRescue.exe";

  try {
    const data = await fs.readFile(targetPath);
    const sha256 = crypto.createHash("sha256").update(data).digest("hex");
    return new NextResponse(data, {
      status: 200,
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Content-Length": String(data.length),
        "X-Content-SHA256": sha256,
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: `Binario ${filename} no encontrado en agent-go/bin/. Compílalo con go build.`,
      },
      { status: 404 },
    );
  }
}
