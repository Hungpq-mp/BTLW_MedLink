$ErrorActionPreference = 'Stop'

if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
    throw 'Không tìm thấy winget. Cập nhật "App Installer" trong Microsoft Store hoặc tải Python 3.12 từ python.org.'
}

$installed = (& py -0p 2>&1 | Out-String)
if ($installed -match '(?m)^\s*-V:3\.12(\s|$)') {
    Write-Host 'Python 3.12 đã được cài.'
} else {
    winget install --id Python.Python.3.12 --exact --source winget `
        --accept-package-agreements --accept-source-agreements
    if ($LASTEXITCODE -ne 0) { throw 'Cài Python 3.12 thất bại.' }
    Write-Host 'Đã cài xong. Hãy MỞ TERMINAL MỚI rồi chạy tiếp .\install.ps1'
}