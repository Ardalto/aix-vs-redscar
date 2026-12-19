@echo off
chcp 65001 >nul
title AIX vs REDSCAR — Servidor LAN / Wi-Fi / Controle Mobile 2P
cd /d "%~dp0"

echo.
echo  Iniciando servidor local LAN (HTTP + WebSocket) na porta 8080...
echo  Funciona 100%% OFFLINE via Cabo, Wi-Fi ou Hotspot do celular!
echo.

where node >nul 2>&1
if %ERRORLEVEL%==0 (
  start "" "http://localhost:8080"
  node "server\lan-server.js"
  goto :end
)

where python >nul 2>&1
if %ERRORLEVEL%==0 (
  start "" "http://localhost:8080"
  python "server\lan-server.py"
  goto :end
)

where py >nul 2>&1
if %ERRORLEVEL%==0 (
  start "" "http://localhost:8080"
  py -3 "server\lan-server.py"
  goto :end
)

echo [AVISO] Python 3 ou Node.js nao encontrado no PATH.
echo Instale Python 3 ou Node.js para usar o servidor LAN offline com QR Code automatico.
pause
:end
