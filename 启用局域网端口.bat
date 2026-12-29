@echo off
setlocal
net session >nul 2>&1
if not "%errorlevel%"=="0" (
  echo Requesting administrator permission to open TCP 3000...
  powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
echo Adding Windows Firewall inbound rule for TCP 3000...
netsh advfirewall firewall add rule name="ChronoDuel TCP 3000" dir=in action=allow protocol=TCP localport=3000 profile=any >nul
if errorlevel 1 (
  echo Failed to add the firewall rule.
) else (
  echo Done. TCP 3000 inbound is now allowed.
  echo Now run the game with the normal start script and keep this computer on.
)
pause
