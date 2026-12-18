# One-time setup on Windows. Run from the outreach-engine folder:
#   powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")

$python = $null
foreach ($cmd in @("py -3.13", "py -3.12", "python")) {
    try { & ([scriptblock]::Create("$cmd --version")) *> $null; if ($LASTEXITCODE -eq 0) { $python = $cmd; break } } catch {}
}
if (-not $python) { throw "Python 3.12 or newer is not installed. See SETUP.md step 1." }

Write-Host "Creating the Python environment with $python ..."
& ([scriptblock]::Create("$python -m venv .venv"))
& .\.venv\Scripts\python.exe -m pip install --quiet --upgrade pip
& .\.venv\Scripts\python.exe -m pip install --quiet -r requirements.txt

New-Item -ItemType Directory -Force -Path secrets, data | Out-Null
if (-not (Test-Path config.toml)) { Copy-Item config.example.toml config.toml; Write-Host "Created config.toml" }

Write-Host ""
Write-Host "Done. Next: put credentials.json in the secrets folder, then run:"
Write-Host "  .\.venv\Scripts\python.exe -m fulcrum_outreach auth"
