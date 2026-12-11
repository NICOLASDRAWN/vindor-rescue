import { NextRequest, NextResponse } from "next/server";
import { getCaseById } from "@/lib/case-store";
import type { RescueCase } from "@/lib/types";

function buildDeterministicGuidance(c: RescueCase, prompt: string): string {
  const cleanCount = c.evidence.filter((e) => e.verdict === "clean").length;
  const attentionItems = c.evidence.filter((e) => e.verdict === "attention");
  const lower = prompt.toLowerCase();

  if (lower.includes("veredicto") || lower.includes("cliente") || lower.includes("resumen")) {
    const attNote = attentionItems.length
      ? ` Puntos por verificar antes del cierre: ${attentionItems.map((a) => a.category).join(", ")}.`
      : " No se observaron alertas activas en las evidencias registradas.";
    return `Resumen ejecutivo del caso ${c.id} (${c.categoryLabel}): se completaron ${c.phases.filter((p) => p.status === "completed").length} de 5 fases con ${cleanCount} controles verificados en estado limpio.${attNote} Recomendamos mantener respaldo local de tus documentos clave y completar el cierre Cero Huella.`;
  }

  const nextStep = attentionItems.length
    ? `Atender primero: ${attentionItems.map((a) => `${a.category} (${a.detail})`).join(" | ")}`
    : "Validar brechas OSINT en Fase 4 y preparar el Certificado Cero Huella SHA-256.";

  return `Análisis de Viernes para ${c.id}: tienes ${c.evidence.length} evidencias (${cleanCount} limpias, ${attentionItems.length} con atención). Próximo paso recomendado: ${nextStep}`;
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const rescueCase = await getCaseById(id);
  if (!rescueCase) {
    return NextResponse.json({ ok: false, error: "Caso no encontrado." }, { status: 404 });
  }

  const body = (await req.json().catch(() => ({}))) as { prompt?: string };
  const prompt = String(body.prompt || "").trim().slice(0, 600);
  if (!prompt) {
    return NextResponse.json(
      { ok: false, error: "Escribe una consulta para Viernes." },
      { status: 400 },
    );
  }

  const evidenceDigest = rescueCase.evidence
    .map((e) => `- [${e.id}] ${e.category} (${e.verdict}): ${e.detail}`)
    .join("\n");
  const phasesDigest = rescueCase.phases
    .map((p) => `${p.index}. ${p.code}: ${p.status} (${p.summary})`)
    .join("\n");

  const ollamaUrl = process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434";
  const model = process.env.VINDOR_LOCAL_MODEL || "qwen2.5:3b";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 14000);

  try {
    const res = await fetch(`${ollamaUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        stream: false,
        options: { temperature: 0.2 },
        messages: [
          {
            role: "system",
            content:
              "Eres VIERNES, copiloto de soporte técnico defensivo y recuperación documental dentro del panel /operador de VINDOR RESCUE. Responde a Nicolás en español claro, preciso y accionable (máximo 5 frases o viñetas breves). Basa tu respuesta ÚNICAMENTE en las evidencias reales del caso; nunca inventes hallazgos ni acciones que no estén registradas.",
          },
          {
            role: "user",
            content: `CASO: ${rescueCase.id} (${rescueCase.categoryLabel}, ${rescueCase.os})\nSOLICITANTE: ${rescueCase.clientAlias}\nNOTAS: ${rescueCase.userNotes || "Ninguna"}\n\nFASES:\n${phasesDigest}\n\nEVIDENCIAS REALES:\n${evidenceDigest}\n\nCONSULTA DEL OPERADOR:\n${prompt}`,
          },
        ],
      }),
    });

    if (res.ok) {
      const data = (await res.json()) as { message?: { content?: string } };
      const reply = (data.message?.content || "")
        .replace(/<think>[\s\S]*?<\/think>/gi, "")
        .trim();
      if (reply.length >= 15) {
        return NextResponse.json({ ok: true, reply, engine: "ollama-local" });
      }
    }
  } catch {
    // Respaldo determinista si Ollama no está disponible
  } finally {
    clearTimeout(timer);
  }

  return NextResponse.json({
    ok: true,
    reply: buildDeterministicGuidance(rescueCase, prompt),
    engine: "forensic-rules",
  });
}
