@echo off
title VINDOR RESCUE — Lanzamiento Local ($0)
cd /d "%~dp0"
echo ============================================================
echo   VINDOR RESCUE // Lanzamiento Local (http://localhost:3010)
echo ============================================================
echo.
if not exist ".next" (
  echo [*] Compilando produccion por primera vez...
  call npm run build
)
start "" "http://localhost:3010"
echo [+] Servidor activo en http://localhost:3010 y /operador
call npm start
pause
