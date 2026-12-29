# Start the project-local ComfyUI install on CPU without opening a browser.
# The installed runtime lives outside the game repo at D:\AI\ComfyUI.
$ErrorActionPreference = 'Stop'
$artifact = Split-Path -Parent $PSScriptRoot
$out = Join-Path $artifact 'outputs'
$python = 'D:\AI\ComfyUI\.venv\Scripts\python.exe'
$main = 'D:\AI\ComfyUI\main.py'
if (-not (Test-Path -LiteralPath $python)) { throw "ComfyUI venv not found: $python" }
if (-not (Test-Path -LiteralPath $main)) { throw "ComfyUI main.py not found: $main" }
New-Item -ItemType Directory -Force -Path $out | Out-Null
$env:PYTHONUTF8 = '1'
$env:PYTHONIOENCODING = 'utf-8'
Write-Output 'ComfyUI will listen on http://127.0.0.1:8188 (CPU mode).'
& $python -u $main --cpu --listen 127.0.0.1 --port 8188 --disable-auto-launch `
    --output-directory $out --temp-directory 'D:\AI\ComfyUI\temp'
exit $LASTEXITCODE
