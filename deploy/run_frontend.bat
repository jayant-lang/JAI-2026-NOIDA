@echo off
REM Start Next.js Frontend (Rust Shield)
echo ========================================================
echo Starting Rust Shield Next.js Frontend on port 3000...
echo ========================================================

cd /d "%~dp0\..\frontend"

echo Checking node_modules...
if not exist "node_modules" (
    echo Installing dependencies...
    npm install
)

echo Starting dev server (http://localhost:3000)...
start http://localhost:3000
npm run dev
