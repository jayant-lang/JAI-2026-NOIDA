# PowerShell script to stop SaaS Server, Agent, and Dashboard
$rootDir = Split-Path -Parent $PSScriptRoot
if (-not $rootDir) { $rootDir = Get-Location }
$storageDir = Join-Path $rootDir "dashboard\storage"

function Stop-PidFile($name) {
    $pidFile = Join-Path $storageDir "$name.pid"
    if (Test-Path $pidFile) {
        $pId = (Get-Content $pidFile).Trim()
        if ($pId) {
            try {
                Stop-Process -Id ([int]$pId) -Force -ErrorAction SilentlyContinue
                Write-Host "Stopped $name (PID $pId)" -ForegroundColor Green
            } catch {
                Write-Host "Process $name (PID $pId) was not running." -ForegroundColor Gray
            }
        }
        Remove-Item $pidFile -Force -ErrorAction SilentlyContinue
    }
}

Stop-PidFile "backend"
Stop-PidFile "agent"
Stop-PidFile "dashboard"
Write-Host "All local services stopped." -ForegroundColor Cyan
