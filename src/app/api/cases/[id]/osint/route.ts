import { NextRequest, NextResponse } from "next/server";
import { DEMO_CASE, getCaseById, saveCase } from "@/lib/case-store";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const cleanId = id.trim().toUpperCase();
  if (cleanId === DEMO_CASE.id) {
    return NextResponse.json(
      { ok: false, error: "El caso demo es de solo lectura." },
      { status: 400 },
    );
  }

  const existing = await getCaseById(cleanId);
  if (!existing) {
    return NextResponse.json({ ok: false, error: "Caso no encontrado." }, { status: 404 });
  }

  const body = (await req.json()) as { email?: string };
  const email = String(body.email || "").trim().toLowerCase();
  if (!EMAIL_REGEX.test(email)) {
    return NextResponse.json(
      { ok: false, error: "Ingresa un correo electrónico válido para verificar." },
      { status: 400 },
    );
  }

  // Consulta pública gratuita a XposedOrNot ($0, sin API key)
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  let breaches: string[] = [];
  let sourceNote = "XposedOrNot (consulta pública en vivo)";

  try {
    const res = await fetch(
      `https://api.xposedornot.com/v1/check-email/${encodeURIComponent(email)}`,
      {
        headers: { "User-Agent": "VindorRescue-OSINT/0.4" },
        signal: controller.signal,
      },
    );
    if (res.status === 404) {
      breaches = [];
    } else if (res.ok) {
      const data = (await res.json()) as { breaches?: string[][]; Error?: string };
      if (Array.isArray(data.breaches) && Array.isArray(data.breaches[0])) {
        breaches = data.breaches[0].map((b) => String(b)).slice(0, 15);
      } else {
        breaches = [];
      }
    } else {
      throw new Error(`HTTP ${res.status}`);
    }
  } catch (err) {
    sourceNote = `Consulta no completada (${err instanceof Error ? err.message : "timeout"})`;
    return NextResponse.json(
      { ok: false, error: `No se pudo consultar XposedOrNot en este momento: ${sourceNote}` },
      { status: 502 },
    );
  } finally {
    clearTimeout(timer);
  }

  const now = new Date().toISOString();
  const updated = structuredClone(existing);
  updated.updatedAt = now;

  const maskedEmail = email.replace(/(^[^@]{2})[^@]*(@.*$)/, "$1***$2");
  const detail =
    breaches.length === 0
      ? `Correo ${maskedEmail} verificado en ${sourceNote}: 0 filtraciones públicas encontradas.`
      : `Correo ${maskedEmail} aparece en ${breaches.length} brecha(s) pública(s) (${breaches.slice(0, 6).join(", ")}). Se recomienda rotación inmediata de contraseñas y activar 2FA.`;

  updated.evidence = [
    ...updated.evidence.filter((e) => e.id !== "EV-OSINT"),
    {
      id: "EV-OSINT",
      category: "OSINT & Brechas de Correo",
      verdict: breaches.length === 0 ? "clean" : "attention",
      detail,
    },
  ];

  // Update Phase 4 (RESCATE / OSINT) summary
  const p4 = updated.phases.find((p) => p.index === 4);
  if (p4) {
    p4.summary =
      breaches.length === 0
        ? `Verificación OSINT limpia (0 brechas para ${maskedEmail}).`
        : `Alerta OSINT: ${breaches.length} brecha(s) detectada(s) para ${maskedEmail}; plan de rotación 2FA activo.`;
  }

  await saveCase(updated);
  return NextResponse.json({
    ok: true,
    email: maskedEmail,
    breachCount: breaches.length,
    breaches,
    rescueCase: updated,
  });
}
