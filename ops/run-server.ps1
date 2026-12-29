$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $PSScriptRoot
$node = 'C:\Users\33881\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe'
$server = Join-Path $root 'game\server.js'
$logDir = Join-Path $PSScriptRoot 'logs'
$log = Join-Path $logDir 'server.log'
New-Item -ItemType Directory -Path $logDir -Force | Out-Null

$mutex = New-Object System.Threading.Mutex($false, 'Local\ChronoDuelServerSupervisor')
if (-not $mutex.WaitOne(0)) { exit 0 }

$env:PORT = '3000'
$env:STRICT_PORT = '1'
while ($true) {
  "[$(Get-Date -Format o)] starting game server (watch mode)" | Add-Content -LiteralPath $log -Encoding UTF8
  & $node --watch $server *>> $log
  "[$(Get-Date -Format o)] game server exited; restarting in 2s" | Add-Content -LiteralPath $log -Encoding UTF8
  Start-Sleep -Seconds 2
}
