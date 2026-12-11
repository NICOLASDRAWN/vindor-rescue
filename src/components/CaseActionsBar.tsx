"use client";

import { useState } from "react";
import { Check, Cpu, Download, Printer } from "lucide-react";

function buildDoubleClickCmd(caseId: string, origin: string): string {
  return [
    "@echo off",
    "chcp 65001 >nul",
    `title VINDOR RESCUE // Triaje Solo-Lectura (${caseId})`,
    "echo ============================================================",
    `echo   VINDOR RESCUE // TRIAJE DEFENSIVO SOLO-LECTURA (${caseId})`,
    "echo ============================================================",
    "echo   Transparencia: NO borra archivos, NO instala programas.",
    "echo.",
    'set /p CONF="Escribe AUTORIZO y presiona Enter para iniciar: "',
    'if /I not "%CONF%"=="AUTORIZO" (',
    "  echo [CANCELADO] No se ejecuto ninguna accion.",
    "  pause",
    "  exit /b 0",
    ")",
    "echo.",
    "echo [*] Recolectando Defender, VSS, tareas y red...",
    `powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='SilentlyContinue'; $rep=Join-Path $env:USERPROFILE 'Desktop\\VINDOR_TRIAJE_${caseId}.txt'; $txt=@('=== VINDOR RESCUE - TRIAJE SOLO-LECTURA ===', ('Caso: ${caseId} | Equipo: '+$env:COMPUTERNAME+' | Fecha: '+(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')), '', '1. ESTADO DEFENDER:', (Get-MpComputerStatus | Select-Object AntivirusEnabled,RealTimeProtectionEnabled,QuickScanAge,FullScanAge | Format-List | Out-String), '2. INSTANTANEAS VSS DISPONIBLES:', (vssadmin list shadows | Out-String), '3. TAREAS PROGRAMADAS NO-MICROSOFT:', (Get-ScheduledTask | Where-Object { $_.TaskPath -notlike '\\Microsoft*' } | Select-Object TaskPath,TaskName,State | Format-Table -AutoSize | Out-String), '4. CONEXIONES TCP ESTABLECIDAS:', (Get-NetTCPConnection -State Established | Select-Object LocalPort,RemoteAddress,RemotePort,OwningProcess | Format-Table -AutoSize | Out-String)) -join [Environment]::NewLine; $txt | Out-File -FilePath $rep -Encoding utf8; Write-Host ('[OK] Reporte guardado en: '+$rep) -ForegroundColor Green; try { $body=@{action='import_triage';triageText=$txt}|ConvertTo-Json -Depth 3; Invoke-RestMethod -Uri '${origin}/api/cases/${caseId}' -Method Patch -ContentType 'application/json' -Body $body -TimeoutSec 8 | Out-Null; Write-Host '[OK] Sincronizado automaticamente con tu portal Vindor Rescue!' -ForegroundColor Cyan } catch { Write-Host '[AVISO] Puedes cargar el archivo .txt manualmente en el portal.' -ForegroundColor Yellow }"`,
    "echo.",
    "echo Listo. Recarga tu pagina de Vindor Rescue para ver la evidencia actualizada.",
    "pause",
  ].join("\r\n");
}

export function CaseActionsBar({ caseId }: { caseId: string }) {
  const [downloaded, setDownloaded] = useState(false);

  function handleDownloadScript() {
    const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost:3010";
    const cmdText = buildDoubleClickCmd(caseId, origin);
    const blob = new Blob([cmdText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Vindor_Rescue_Triaje_${caseId}.cmd`;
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
        download="VindorRescue.exe"
        className="px-4 py-2.5 bg-[#ff5500] text-white border border-[#0a0a0c] font-mono text-xs font-bold uppercase tracking-[0.06em] inline-flex items-center gap-2 hover:bg-[#e04b00] transition-colors"
      >
        <Cpu className="w-4 h-4" />
        DESCARGAR APP ESCRITORIO (.EXE)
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
        {downloaded ? "KIT EJECUTABLE (.CMD) DESCARGADO" : "KIT RÁPIDO DOBLE CLIC (.CMD)"}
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
