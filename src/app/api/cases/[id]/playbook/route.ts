import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { NextRequest, NextResponse } from "next/server";
import { DEMO_CASE, getCaseById, saveCase } from "@/lib/case-store";
import type { EvidenceRecord } from "@/lib/types";

const execFileAsync = promisify(execFile);

type PlaybookId =
  | "check_defender"
  | "check_onedrive_paths"
  | "check_disk_health"
  | "list_startup_apps"
  | "check_vss_status";

interface PlaybookSpec {
  id: PlaybookId;
  evidenceId: string;
  category: string;
  psCommand: string;
  summarize: (stdout: string) => { verdict: EvidenceRecord["verdict"]; detail: string };
}

// Lista blanca estricta de playbooks defensivos de solo lectura (cero comandos arbitrarios)
const ALLOWLIST: Record<PlaybookId, PlaybookSpec> = {
  check_defender: {
    id: "check_defender",
    evidenceId: "EV-DEFENDER",
    category: "Microsoft Defender (Playbook)",
    psCommand:
      "Get-MpComputerStatus | Select-Object AntivirusEnabled,RealTimeProtectionEnabled,AntivirusSignatureLastUpdated,QuickScanAge | Format-List | Out-String",
    summarize: (out) => {
      const ok = /AntivirusEnabled\s*:\s*True/i.test(out) && /RealTimeProtectionEnabled\s*:\s*True/i.test(out);
      return {
        verdict: ok ? "clean" : "attention",
        detail: ok
          ? "Playbook Defender verificado: Antivirus y protección en tiempo real activos."
          : "Playbook Defender: revisa el detalle de protección o permisos en el equipo.",
      };
    },
  },
  check_onedrive_paths: {
    id: "check_onedrive_paths",
    evidenceId: "EV-PB-ONEDRIVE",
    category: "Rutas Escritorio / OneDrive KFM",
    psCommand:
      "Get-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders' | Select-Object Desktop,Personal,'My Pictures' | Format-List | Out-String",
    summarize: (out) => {
      const kfm = /OneDrive/i.test(out);
      return {
        verdict: kfm ? "attention" : "clean",
        detail: kfm
          ? "Se detectó redirección de carpetas de usuario hacia OneDrive (Known Folder Move activo); revisar papelera/sincronización antes de mover archivos."
          : "Carpetas de usuario (Escritorio y Documentos) apuntando a rutas locales estándar sin redirección OneDrive.",
      };
    },
  },
  check_disk_health: {
    id: "check_disk_health",
    evidenceId: "EV-PB-DISK",
    category: "Salud y Espacio de Disco C:",
    psCommand:
      "$d=Get-PSDrive C; Write-Output ('Libre_GB=' + [math]::Round($d.Free/1GB,2) + ' | Usado_GB=' + [math]::Round($d.Used/1GB,2))",
    summarize: (out) => {
      const m = out.match(/Libre_GB=([\d.,]+)/i);
      const gb = m ? Number(m[1].replace(",", ".")) : NaN;
      const low = Number.isFinite(gb) && gb < 10;
      return {
        verdict: low ? "attention" : "clean",
        detail: Number.isFinite(gb)
          ? `Disco C: con ${gb} GB libres (${low ? "espacio ajustado: activar Disk Guard" : "espacio saludable para diagnóstico y rescate"}).`
          : `Lectura de disco: ${out.trim().slice(0, 140)}`,
      };
    },
  },
  list_startup_apps: {
    id: "list_startup_apps",
    evidenceId: "EV-PB-STARTUP",
    category: "Entradas de Inicio (HKCU Run)",
    psCommand:
      "$r=Get-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' -ErrorAction SilentlyContinue; if($r){$r.PSObject.Properties | Where-Object {$_.Name -notmatch '^PS'} | ForEach-Object {\"$($_.Name) = $($_.Value)\"}} else {'Sin entradas'}",
    summarize: (out) => {
      const lines = out
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && l.includes("="));
      return {
        verdict: lines.length > 10 ? "attention" : "clean",
        detail: `Se auditaron ${lines.length} entrada(s) de inicio automático de usuario en HKCU\\Run.`,
      };
    },
  },
  check_vss_status: {
    id: "check_vss_status",
    evidenceId: "EV-PB-VSS",
    category: "Servicio VSS (Shadow Copy)",
    psCommand:
      "Get-Service VSS,swprv -ErrorAction SilentlyContinue | Select-Object Name,Status,StartType | Format-Table -AutoSize | Out-String",
    summarize: (out) => {
      const hasVss = /\bVSS\b/i.test(out);
      return {
        verdict: hasVss ? "clean" : "attention",
        detail: hasVss
          ? "Servicios VSS y swprv presentes en Windows (listos para consultas de instantáneas con elevación)."
          : "No se pudo consultar el estado de los servicios VSS.",
      };
    },
  },
};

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

  const body = (await req.json().catch(() => ({}))) as { playbookId?: string };
  const spec = body.playbookId ? ALLOWLIST[body.playbookId as PlaybookId] : undefined;
  if (!spec) {
    return NextResponse.json(
      { ok: false, error: "Playbook no permitido por la lista blanca defensiva." },
      { status: 400 },
    );
  }

  let output = "";
  if (process.platform !== "win32") {
    output = "Entorno no-Windows: playbook solo-lectura disponible en estación Windows.";
  } else {
    try {
      const { stdout, stderr } = await execFileAsync(
        "powershell.exe",
        ["-NoProfile", "-NonInteractive", "-Command", spec.psCommand],
        { timeout: 10000, windowsHide: true, maxBuffer: 512 * 1024 },
      );
      output = `${stdout || ""}\n${stderr || ""}`.trim().slice(0, 1800);
    } catch (err) {
      output = `Error ejecutando playbook: ${err instanceof Error ? err.message : "fallo"}`;
    }
  }

  const { verdict, detail } = spec.summarize(output);
  const now = new Date().toISOString();
  const updated = structuredClone(existing);
  updated.updatedAt = now;
  updated.evidence = [
    ...updated.evidence.filter((e) => e.id !== spec.evidenceId),
    {
      id: spec.evidenceId,
      category: spec.category,
      verdict,
      detail,
    },
  ];
  await saveCase(updated);

  return NextResponse.json({
    ok: true,
    playbookId: spec.id,
    output: output || "(sin salida)",
    rescueCase: updated,
  });
}
