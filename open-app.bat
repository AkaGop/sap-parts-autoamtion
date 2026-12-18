@echo off
rem Opens the SAP Parts app on this Windows PC.
rem Needs Node.js (https://nodejs.org, LTS) and this repository on the PC.
rem Double-click this file. Close the "SAP Parts app server" window to stop the app.

setlocal
cd /d "%~dp0react-app"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Install the LTS version from https://nodejs.org and try again.
  pause
  exit /b 1
)

if not exist node_modules (
  echo First start: installing the app packages, this takes a few minutes...
  call npm install
  if errorlevel 1 (
    echo npm install failed. See the messages above.
    pause
    exit /b 1
  )
)

rem Already running? Then only open the browser.
powershell -NoProfile -Command "try { Invoke-WebRequest -UseBasicParsing http://localhost:5175/ -TimeoutSec 2 | Out-Null; exit 0 } catch { exit 1 }"
if not errorlevel 1 goto open

echo Starting the app...
start "SAP Parts app server" cmd /k npm run dev

echo Waiting for the app to be ready...
powershell -NoProfile -Command "$t=0; while ($t -lt 180) { try { Invoke-WebRequest -UseBasicParsing http://localhost:5175/ -TimeoutSec 2 | Out-Null; exit 0 } catch { Start-Sleep 2; $t+=2 } }; exit 1"
if errorlevel 1 (
  echo The app did not start within 3 minutes. Look at the "SAP Parts app server" window.
  pause
  exit /b 1
)

:open
start "" http://localhost:5175/
endlocal
