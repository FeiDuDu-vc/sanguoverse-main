@echo off
setlocal
cd /d "%~dp0"
set "NODE_EXE=node"
where node >nul 2>nul
if errorlevel 1 (
  if exist "C:\Users\33881\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe" (
    set "NODE_EXE=C:\Users\33881\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"
  ) else (
    echo.
    echo Node.js 18+ was not found. Please install Node.js and run this file again.
    echo.
    pause
    exit /b 1
  )
)
echo Starting Chrono Sanguosha server...
echo The browser will open automatically. Keep this window open while playing.
echo Press Ctrl+C to stop the server.
echo.
"%NODE_EXE%" "game\server.js" --open
if errorlevel 1 pause
