# PowerShell script to start SaaS Server, Agent, and Dashboard
$rootDir = Split-Path -Parent $PSScriptRoot
if (-not $rootDir) { $rootDir = Get-Location }

$storageDir = Join-Path $rootDir "dashboard\storage"
if (-not (Test-Path $storageDir)) {
    New-Item -ItemType Directory -Path $storageDir -Force | Out-Null
}

Write-Host "==========================================" -ForegroundColor Cyan
Write-Host " Starting Server, Agent, and Dashboard... " -ForegroundColor Cyan
Write-Host "==========================================" -ForegroundColor Cyan

# 1. Start SaaS Server (Backend)
Write-Host "[1/3] Starting SaaS Server on http://127.0.0.1:8080..." -ForegroundColor Yellow
$serverProcess = Start-Process cargo -ArgumentList "run" -WorkingDirectory (Join-Path $rootDir "saas_server") -PassThru

# Wait briefly for server to bind
Start-Sleep -Seconds 2

# 2. Start Agent
Write-Host "[2/3] Starting Patch Agent on http://127.0.0.1:9090..." -ForegroundColor Yellow
$agentProcess = Start-Process cargo -ArgumentList "run" -WorkingDirectory $rootDir -PassThru

# Wait briefly for agent to bind
Start-Sleep -Seconds 3

# Configure Agent Backend URL
Write-Host "Configuring Agent Backend URL..." -ForegroundColor Cyan
try {
    $body = @{ backend_url = "http://127.0.0.1:8080" } | ConvertTo-Json
    Invoke-RestMethod -Uri "http://127.0.0.1:9090/config" -Method Post -Body $body -ContentType "application/json" -ErrorAction SilentlyContinue | Out-Null
    Write-Host "Agent successfully linked to backend." -ForegroundColor Green
} catch {
    Write-Host "Note: Agent endpoint not ready yet or will be configured from Dashboard." -ForegroundColor Gray
}

# 3. Start Dashboard
Write-Host "[3/3] Starting Dashboard on http://127.0.0.1:5173..." -ForegroundColor Yellow
$pythonCmd = if (Get-Command python -ErrorAction SilentlyContinue) { "python" } elseif (Get-Command python3 -ErrorAction SilentlyContinue) { "python3" } else { $null }

if ($pythonCmd) {
    $dashProcess = Start-Process $pythonCmd -ArgumentList "-m http.server 5173" -WorkingDirectory (Join-Path $rootDir "dashboard") -PassThru
} else {
    Write-Warning "Python not found in PATH. Please start a static server in .\dashboard on port 5173."
}

# Save PIDs for stopping
Set-Content -Path (Join-Path $storageDir "backend.pid") -Value $serverProcess.Id
Set-Content -Path (Join-Path $storageDir "agent.pid") -Value $agentProcess.Id
if ($dashProcess) {
    Set-Content -Path (Join-Path $storageDir "dashboard.pid") -Value $dashProcess.Id
}

Write-Host ""
Write-Host "All 3 services started!" -ForegroundColor Green
Write-Host "  • Backend Server: http://127.0.0.1:8080/health" -ForegroundColor White
Write-Host "  • Patch Agent:    http://127.0.0.1:9090/health" -ForegroundColor White
Write-Host "  • Dashboard:      http://127.0.0.1:5173/index.html" -ForegroundColor White
Write-Host ""
Write-Host "To stop all services later, run: .\deploy\stop_local.ps1" -ForegroundColor Gray

# Open dashboard in default browser
Start-Process "http://127.0.0.1:5173/index.html"
