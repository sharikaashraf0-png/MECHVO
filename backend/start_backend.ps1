$ErrorActionPreference = 'Stop'

$backendPath = $PSScriptRoot
$pythonPath = Join-Path $backendPath '.venv\Scripts\python.exe'
$postgresBinPath = 'C:\Program Files\PostgreSQL\18\bin'
$libpqPath = Join-Path $postgresBinPath 'libpq.dll'

if (-not (Test-Path -LiteralPath $pythonPath -PathType Leaf)) {
    Write-Error "MECHVO backend Python executable was not found: $pythonPath"
    exit 1
}

if (-not (Test-Path -LiteralPath $postgresBinPath -PathType Container)) {
    Write-Error "PostgreSQL 18 bin directory was not found: $postgresBinPath"
    exit 1
}

if (-not (Test-Path -LiteralPath $libpqPath -PathType Leaf)) {
    Write-Error "PostgreSQL client library was not found: $libpqPath"
    exit 1
}

# These environment changes are scoped to this PowerShell process and its child.
$env:PSYCOPG_IMPL = 'python'
$env:PATH = "$postgresBinPath;$env:PATH"

Set-Location -LiteralPath $backendPath
& $pythonPath -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload

if ($LASTEXITCODE -ne 0) {
    Write-Error "MECHVO backend stopped with exit code $LASTEXITCODE."
    exit $LASTEXITCODE
}
