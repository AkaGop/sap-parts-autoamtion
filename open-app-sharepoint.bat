@echo off
rem Opens the SAP Parts app in Power Apps (Local Play) with the real SharePoint lists.
rem Needs Node.js (https://nodejs.org, LTS) and this repository on the PC, and your work account in the browser.
rem Double-click this file. It starts two small windows: leave both open, close them to stop the app.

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
  call npm install --ignore-scripts
  if errorlevel 1 (
    echo npm install failed. See the messages above.
    pause
    exit /b 1
  )
)

rem The SharePoint lists, whatever the file .env says.
set "APP_DATA_BACKEND=sharepoint"
set "APP_TRAINING=false"

set "ENV_ID="
for /f "usebackq delims=" %%i in (`node -p "require('./power.config.json').environmentId"`) do set "ENV_ID=%%i"
if not defined ENV_ID (
  echo The file react-app\power.config.json has no environment. Is it on this PC? Try: git pull
  pause
  exit /b 1
)

rem 1. The app itself. Already running? Then it must be the one with the SharePoint lists.
powershell -NoProfile -Command "try { $r = Invoke-RestMethod http://localhost:5175/build-info.json -TimeoutSec 5; if ($r.BACKEND -eq 'sharepoint') { exit 0 } else { exit 2 } } catch { exit 1 }"
if errorlevel 2 goto wrongapp
if not errorlevel 1 goto connect
echo Starting the app...
start "SAP Parts app server" /min cmd /k npm run dev

:connect
rem 2. The connection to SharePoint for Local Play.
powershell -NoProfile -Command "try { $r = Invoke-RestMethod http://localhost:8080/power.config.json -TimeoutSec 2; if ($r.environmentId) { exit 0 } else { exit 1 } } catch { exit 1 }"
if not errorlevel 1 goto wait
start "SAP Parts connection" /min cmd /k npm run pa -- app run --config-only --port 8080 --local-app-url http://localhost:5175

:wait
echo Waiting for the app to be ready, this takes about half a minute...
powershell -NoProfile -Command "$end = (Get-Date).AddMinutes(3); while ((Get-Date) -lt $end) { try { $r = Invoke-RestMethod http://localhost:5175/build-info.json -TimeoutSec 60; $c = Invoke-RestMethod http://localhost:8080/power.config.json -TimeoutSec 5; if ($r.BACKEND -eq 'sharepoint' -and $c.environmentId) { exit 0 } } catch { }; Start-Sleep 2 }; exit 1"
if errorlevel 1 (
  echo The app did not start within 3 minutes. Look at the windows "SAP Parts app server" and "SAP Parts connection".
  pause
  exit /b 1
)

start "" "https://apps.powerapps.com/play/e/%ENV_ID%/app/local?_localAppUrl=http://localhost:5175&_localConnectionUrl=http://localhost:8080"
endlocal
exit /b 0

:wrongapp
echo Another version of the app is already running, without the SharePoint lists.
echo Close the window "SAP Parts app server" (or the terminal with npm run dev) and start this file again.
pause
exit /b 1
