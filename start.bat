@echo off
title TailoredPlay Web Server
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0..\run-platform.ps1"
if %ERRORLEVEL% NEQ 0 (
    cd /d "%~dp0"
    start http://localhost:3000
    npm.cmd run dev
)
pause
