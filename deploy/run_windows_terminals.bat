@echo off
REM Start Server, Agent, and Dashboard in separate visible command windows
echo ========================================================
echo Starting Server, Agent, and Dashboard in separate windows
echo ========================================================

cd /d "%~dp0\.."

REM 1. Start Server
echo [1/3] Starting SaaS Server on port 8080...
start "SaaS Server (8080)" cmd /k "cd saas_server && cargo run"

REM Brief pause
timeout /t 2 /nobreak >nul

REM 2. Start Agent
echo [2/3] Starting Patch Agent on port 9090...
start "Patch Agent (9090)" cmd /k "cargo run"

REM Brief pause
timeout /t 3 /nobreak >nul

REM Configure Agent Backend URL
echo Configuring Agent Backend URL...
curl -s -X POST "http://127.0.0.1:9090/config" -H "Content-Type: application/json" -d "{\"backend_url\":\"http://127.0.0.1:8080\"}" >nul 2>&1

REM 3. Start Dashboard
echo [3/3] Starting Dashboard on port 5173...
start "Dashboard (5173)" cmd /k "cd dashboard && python -m http.server 5173"

echo.
echo All 3 services launched in separate windows!
echo - Backend:   http://127.0.0.1:8080/health
echo - Agent:     http://127.0.0.1:9090/health
echo - Dashboard: http://127.0.0.1:5173/index.html
echo.
start http://127.0.0.1:5173/index.html
