"use client";

import { useState } from "react";
import { Check, Cpu, Download, Printer } from "lucide-react";

const SAFE_TRIAGE_PS1 = `# VINDOR RESCUE // Triaje Defensivo Solo-Lectura (Windows 10/11)
# Transparencia total: NO modifica archivos, NO instala servicios, NO borra datos.
$ErrorActionPreference = "SilentlyContinue"
$report = Join-Path $env:USERPROFILE "Desktop\\VINDOR_TRIAJE_$(Get-Date -Format 'yyyyMMdd_HHmm').txt"
@(
  "=== VINDOR RESCUE — TRIAJE SOLO-LECTURA ==="
  "Equipo: $env:COMPUTERNAME | Fecha: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')"
  ""
  "1. ESTADO DEFENDER:"
  (Get-MpComputerStatus | Select-Object AntivirusEnabled,RealTimeProtectionEnabled,QuickScanAge,FullScanAge | Out-String)
  "2. INSTANTANEAS VSS DISPONIBLES:"
  (vssadmin list shadows | Out-String)
  "3. TAREAS PROGRAMADAS NO-MICROSOFT:"
  (Get-ScheduledTask | Where-Object { $_.TaskPath -notlike '\\Microsoft*' } | Select-Object TaskPath,TaskName,State | Format-Table -AutoSize | Out-String)
  "4. CONEXIONES TCP ESTABLECIDAS:"
  (Get-NetTCPConnection -State Established | Select-Object LocalPort,RemoteAddress,RemotePort,OwningProcess | Format-Table -AutoSize | Out-String)
) | Out-File -FilePath $report -Encoding utf8
Write-Host "[OK] Reporte solo-lectura guardado en: $report" -ForegroundColor Green
`;

export function CaseActionsBar({ caseId }: { caseId: string }) {
  const [downloaded, setDownloaded] = useState(false);

  function handleDownloadScript() {
    const blob = new Blob([SAFE_TRIAGE_PS1], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Vindor_Rescue_Triaje_${caseId}.ps1`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setDownloaded(true);
    setTimeout(() => setDownloaded(false), 2500);
  }

  return (
    <div className="flex flex-wrap gap-3 no-print">
      <a
        href="/api/agent/download"
        download="vindor-agent.exe"
        className="px-4 py-2.5 bg-[#ff5500] text-white border border-[#0a0a0c] font-mono text-xs font-bold uppercase tracking-[0.06em] inline-flex items-center gap-2 hover:bg-[#e04b00] transition-colors"
      >
        <Cpu className="w-4 h-4" />
        DESCARGAR AGENTE EFÍMERO (.EXE)
      </a>
      <button
        type="button"
        onClick={handleDownloadScript}
        className={`px-4 py-2.5 border border-[#0a0a0c] font-mono text-xs font-bold uppercase tracking-[0.06em] inline-flex items-center gap-2 cursor-pointer transition-colors ${
          downloaded
            ? "bg-[#ccff00] text-[#0a0a0c]"
            : "bg-[#f6f5f0] text-[#0a0a0c] hover:bg-[#0a0a0c] hover:text-white"
        }`}
      >
        {downloaded ? <Check className="w-4 h-4" /> : <Download className="w-4 h-4" />}
        {downloaded ? "KIT SOLO-LECTURA DESCARGADO" : "KIT SOLO-LECTURA (.PS1)"}
      </button>
      <button
        type="button"
        onClick={() => window.print()}
        className="px-4 py-2.5 bg-white border border-[#0a0a0c] text-[#0a0a0c] font-mono text-xs font-bold uppercase tracking-[0.06em] inline-flex items-center gap-2 hover:bg-[#0a0a0c] hover:text-white transition-colors cursor-pointer"
      >
        <Printer className="w-4 h-4" />
        EXPORTAR REPORTE PDF
      </button>
    </div>
  );
}
