import { NextRequest, NextResponse } from "next/server";
import { recordHeartbeat } from "@/lib/bridge-store";
import { getCaseById } from "@/lib/case-store";

export const dynamic = "force-dynamic";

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
    hostname?: string;
    username?: string;
    osVersion?: string;
    screenEnabled?: boolean;
    controlEnabled?: boolean;
  };

  const result = recordHeartbeat(rescueCase.id, {
    hostname: typeof body.hostname === "string" ? body.hostname.slice(0, 64) : undefined,
    username: typeof body.username === "string" ? body.username.slice(0, 64) : undefined,
    osVersion: typeof body.osVersion === "string" ? body.osVersion.slice(0, 64) : undefined,
    screenEnabled: typeof body.screenEnabled === "boolean" ? body.screenEnabled : true,
    controlEnabled: typeof body.controlEnabled === "boolean" ? body.controlEnabled : true,
  });

  return NextResponse.json({
    ok: true,
    jobs: result.jobs,
    inputs: result.inputs,
    streamActive: result.streamActive,
  });
}
