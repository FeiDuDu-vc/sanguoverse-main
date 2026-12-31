$ErrorActionPreference = 'Stop'
$root = 'D:\跨时空三国杀\game\public'
$files = @(
  @{ Url = 'https://raw.githubusercontent.com/FeiDuDu-vc/sanguoverse-main/main/game/public/js/app.js'; Path = Join-Path $root 'js\app.js'; Temp = Join-Path $env:TEMP 'sanguoverse-app.js' },
  @{ Url = 'https://raw.githubusercontent.com/FeiDuDu-vc/sanguoverse-main/main/game/public/css/style.css'; Path = Join-Path $root 'css\style.css'; Temp = Join-Path $env:TEMP 'sanguoverse-style.css' }
)
$log = 'D:\跨时空三国杀\chatgpt-sync.log'
while ($true) {
  foreach ($f in $files) {
    try {
      Invoke-WebRequest -Uri $f.Url -OutFile $f.Temp -UseBasicParsing
      $newHash = (Get-FileHash $f.Temp -Algorithm SHA256).Hash
      $oldHash = if (Test-Path $f.Path) { (Get-FileHash $f.Path -Algorithm SHA256).Hash } else { '' }
      if ($newHash -ne $oldHash) {
        if (Test-Path $f.Path) {
          $backup = "$($f.Path).before-chatgpt-sync.bak"
          if (-not (Test-Path $backup)) { Copy-Item $f.Path $backup }
        }
        Copy-Item $f.Temp $f.Path -Force
        Add-Content -Path $log -Value "$(Get-Date -Format s) UPDATED $($f.Path)"
      }
    } catch {
      Add-Content -Path $log -Value "$(Get-Date -Format s) ERROR $($_.Exception.Message)"
    }
  }
  Start-Sleep -Seconds 8
}