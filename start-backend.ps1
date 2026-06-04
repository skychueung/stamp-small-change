# STAMP Backend Startup — v1.0-P4
$ErrorActionPreference = "Stop"
$RootDir = $PSScriptRoot
$BackendDir = Join-Path $RootDir "backend"
$LogDir = Join-Path $RootDir "logs"
if (-not (Test-Path $LogDir)) { New-Item -ItemType Directory -Force -Path $LogDir | Out-Null }

Write-Host "[STAMP] Starting backend..." -ForegroundColor Cyan
Set-Location $BackendDir

if (-not (Test-Path "venv")) {
    Write-Host "[STAMP] Creating venv..." -ForegroundColor Yellow
    python -m venv venv
}
& (Join-Path (Join-Path (Join-Path $BackendDir "venv") "Scripts") "Activate.ps1")
pip install -q -r requirements.txt

$DbPath = Join-Path $BackendDir "stamp_p5_lite.db"
if (-not (Test-Path $DbPath)) {
    Write-Host "[STAMP] Initializing DB..." -ForegroundColor Yellow
    python -c "from app.database import init_db; init_db()"
}

# Log PID for safe shutdown
$PidFile = Join-Path $LogDir "backend.pid"
$LogFile = Join-Path $LogDir "backend.log"

Write-Host "[STAMP] Backend at http://localhost:8000" -ForegroundColor Green
Write-Host "[STAMP] Logs: $LogFile" -ForegroundColor Gray

# Start uvicorn and capture PID
$proc = Start-Process -FilePath "uvicorn" -ArgumentList "main:app","--reload","--host","0.0.0.0","--port","8000" -PassThru -RedirectStandardOutput $LogFile -RedirectStandardError (Join-Path $LogDir "backend.err")
$proc.Id | Out-File -FilePath $PidFile -Encoding utf8

Write-Host "[STAMP] Backend PID: $($proc.Id)" -ForegroundColor Gray
