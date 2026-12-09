param(
    [string]$PythonVersion = ''
)

$ErrorActionPreference = 'Stop'
$requirements = Join-Path $PSScriptRoot 'requirements.txt'

if (-not (Get-Command py -ErrorAction SilentlyContinue)) {
    throw 'Python launcher py.exe was not found. Install Python and enable the Python launcher.'
}

$supportedVersions = @('3.10', '3.11', '3.12', '3.13')
$installedRuntimes = (& py -0p 2>&1 | Out-String).Trim()
$selectedVersion = $null

if (-not [string]::IsNullOrWhiteSpace($PythonVersion)) {
    if ($supportedVersions -notcontains $PythonVersion) {
        throw "Python $PythonVersion is not supported by the OCR dependencies. Use Python 3.10 through 3.13."
    }
    if ($installedRuntimes -notmatch "(?m)^\s*-V:$([regex]::Escape($PythonVersion))(\s|$)") {
        throw "Python $PythonVersion is not installed. Installed runtimes:`n$installedRuntimes"
    }
    $selectedVersion = $PythonVersion
} else {
    foreach ($candidate in @('3.12', '3.13', '3.11', '3.10')) {
        if ($installedRuntimes -match "(?m)^\s*-V:$([regex]::Escape($candidate))(\s|$)") {
            $selectedVersion = $candidate
            break
        }
    }
}

if (-not $selectedVersion) {
    throw "No compatible Python runtime found. Installed runtimes:`n$installedRuntimes`nPaddlePaddle has no published wheel for Python 3.14 or newer. Install Python 3.12 with 'winget install --id Python.Python.3.12 --exact', then rerun this script."
}

$venv = Join-Path $env:LOCALAPPDATA "MedLink\ocr-server-venv-$selectedVersion"
$python = Join-Path $venv 'Scripts\python.exe'

& py "-$selectedVersion" -m venv $venv
$venvExitCode = $LASTEXITCODE
if ($venvExitCode -ne 0) {
    throw "Could not create a virtual environment with Python $selectedVersion."
}

& $python -m pip install --upgrade pip
if ($LASTEXITCODE -ne 0) {
    throw 'Pip upgrade failed.'
}

& $python -m pip install -r $requirements
if ($LASTEXITCODE -ne 0) {
    throw 'OCR dependency installation failed.'
}

Write-Host "Dependencies installed. Virtual environment: $venv"
Write-Host "Start OCR with: & `"$python`" `"$PSScriptRoot\ocr_server.py`""