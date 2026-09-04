@echo off
REM ---------------------------------------------------------------------------
REM  Daily Dose Cafe - menu server launcher for Windows
REM
REM  Runs the PRODUCTION server, not `yarn dev`. The dev server recompiles on
REM  every request and renders error overlays to whoever is looking at the
REM  screen, which is not what you want on a machine left running in the cafe.
REM
REM  The loop restarts the server if it ever exits, so a crash does not leave
REM  the menu dark until someone notices.
REM ---------------------------------------------------------------------------

REM ---- Settings -------------------------------------------------------------
REM  Change the port here. 3000 is the default; use 80 if you want the menu at
REM  http://<this-pc> with no port in the address (needs admin rights).
set PORT=3000
REM  HOST 0.0.0.0 makes the menu reachable from phones on the same Wi-Fi.
REM  Use 127.0.0.1 to keep it on this machine only.
set HOSTNAME=0.0.0.0
REM ---------------------------------------------------------------------------

REM Run from the repo root regardless of where Task Scheduler starts us.
cd /d "%~dp0\..\.."

REM Build only when there is no build yet. After pulling new code, delete the
REM .next folder or run `yarn build` by hand.
if not exist ".next\BUILD_ID" (
  echo [menu] No build found - building once, this takes a minute...
  call yarn build || goto :failed
)

:run
echo [menu] Starting menu server on http://localhost:%PORT%
call yarn start --port %PORT% --hostname %HOSTNAME%
echo [menu] Server exited with code %ERRORLEVEL% - restarting in 5s...
timeout /t 5 /nobreak >nul
goto :run

:failed
echo [menu] BUILD FAILED - fix the error above, then run this file again.
pause
exit /b 1
