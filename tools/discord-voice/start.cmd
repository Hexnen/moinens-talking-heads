@echo off
rem Moinen's Talking Heads: Discord voice bot. Double-click to run; close the window (or Ctrl+C) to stop.
cd /d "%~dp0"
if not exist node_modules (
  echo Brak node_modules. Najpierw uruchom: npm install
  pause
  exit /b 1
)
if not exist .env (
  echo Brak pliku .env. Skopiuj .env.example jako .env i uzupelnij.
  pause
  exit /b 1
)
node bot.mjs
pause
