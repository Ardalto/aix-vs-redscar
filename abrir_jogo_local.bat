@echo off
chcp 65001 >nul
title [BETA RUSH 3D] Project X Battle Rush - Servidor PC e Celular
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0iniciar_servidor.ps1" -Port 8082 -OpenBrowser
pause
