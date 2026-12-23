@echo off
title Saerli
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Install it from https://nodejs.org
  pause
  exit /b 1
)
if not exist node_modules (
  echo Installing, please wait...
  call npm install
  if errorlevel 1 (
    echo Install failed. Check the internet connection and try again.
    pause
    exit /b 1
  )
)
start "" /min cmd /c "timeout /t 4 /nobreak >nul & start https://localhost:3100/admin"
call npm run start:phone
pause
