@echo off
rem One-click start: builds the frontend on first run, then starts the backend on port 8000 (LAN).
cd /d %~dp0frontend
if not exist dist\index.html (
  call npm install
  call npm run build
)
cd /d %~dp0backend
if not exist .venv\Scripts\python.exe py -3.12 -m venv .venv
rem Install / update dependencies every time (fast when already satisfied)
.venv\Scripts\python.exe -m pip install -q --disable-pip-version-check -r requirements.txt
set PYTHONIOENCODING=utf-8
netstat -ano | findstr LISTENING | findstr ":8000 " >nul && (
  echo Port 8000 is already in use - the server is probably already running. Close that window first.
  pause
  exit /b 1
)
.venv\Scripts\python.exe -m uvicorn app:app --host 0.0.0.0 --port 8000
pause
