@echo off
title TailoredPlay Web Platform
color 0B

echo =========================================================
echo   TailoredPlay Corporate Unity WebGL Platform
echo =========================================================
echo.

cd /d "%~dp0web"

echo [*] Checking for stale processes listening on port 3000...
for /f "tokens=5" %%a in ('netstat -aon ^| findstr :3000 ^| findstr LISTENING') do (
    echo [*] Terminating previous server process (PID: %%a)...
    taskkill /F /PID %%a >nul 2>&1
)

echo [*] Starting Next.js Dev Server on http://localhost:3000...
start "" cmd /c "timeout /t 2 >nul & start http://localhost:3000"

npm.cmd run dev

pause
