@echo off
setlocal
cd /d "%~dp0"

echo === GitHub Stars Manager ===
echo.

"%SystemRoot%\System32\where.exe" node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js not found. Install it from https://nodejs.org/
  pause
  exit /b 1
)

if not exist "node_modules\vite" (
  echo First run: installing dependencies, please wait...
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo [ERROR] npm install failed.
    pause
    exit /b 1
  )
)

echo Starting dev server and opening http://127.0.0.1:5173/
start "GitHub Stars Manager - dev server" cmd /k "npm run dev"
"%SystemRoot%\System32\ping.exe" -n 4 127.0.0.1 >nul 2>&1
start "" "http://127.0.0.1:5173/"

echo.
echo Running. To stop the app, close the "dev server" window.
echo If 5173 is busy, Vite picks another port - use the URL in that window.
"%SystemRoot%\System32\ping.exe" -n 5 127.0.0.1 >nul 2>&1
