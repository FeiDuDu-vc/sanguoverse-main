$ErrorActionPreference = 'Continue'
$cloudflared = Join-Path $env:USERPROFILE '.cloudflared\cloudflared.exe'
$config = Join-Path $env:USERPROFILE '.cloudflared\config.yml'
$logDir = Join-Path $PSScriptRoot 'logs'
$log = Join-Path $logDir 'tunnel.log'
New-Item -ItemType Directory -Path $logDir -Force | Out-Null

$mutex = New-Object System.Threading.Mutex($false, 'Local\ChronoDuelTunnelSupervisor')
if (-not $mutex.WaitOne(0)) { exit 0 }

while ($true) {
  "[$(Get-Date -Format o)] starting Cloudflare tunnel" | Add-Content -LiteralPath $log -Encoding UTF8
  if (-not (Test-Path -LiteralPath $config)) {
    "[$(Get-Date -Format o)] tunnel config missing: $config" | Add-Content -LiteralPath $log -Encoding UTF8
    Start-Sleep -Seconds 30
    continue
  }
  & $cloudflared --no-autoupdate --config $config tunnel run *>> $log
  "[$(Get-Date -Format o)] tunnel exited; restarting in 3s" | Add-Content -LiteralPath $log -Encoding UTF8
  Start-Sleep -Seconds 3
}
