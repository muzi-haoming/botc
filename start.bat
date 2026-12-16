@echo off
chcp 65001 >nul
setlocal
title 钟楼魔典 · 血染钟楼说书人助手

echo.
echo  ============================================================
echo    钟楼魔典 · 血染钟楼线下说书人助手
echo  ============================================================
echo.

echo [1/3] 检查前端页面...
cd /d "%~dp0frontend"
if not exist "dist\index.html" (
  echo       首次运行，正在安装并构建前端（约需 1-2 分钟）...
  call npm install
  if errorlevel 1 (
    echo [错误] 前端依赖安装失败，请确认已安装 Node.js 18+。
    pause
    exit /b 1
  )
  call npm run build
  if errorlevel 1 (
    echo [错误] 前端构建失败。
    pause
    exit /b 1
  )
) else (
  echo       前端已就绪。
)

echo [2/3] 检查 Python 运行环境...
cd /d "%~dp0backend"
if not exist ".venv\Scripts\python.exe" (
  echo       首次运行，正在创建 Python 虚拟环境...
  py -3.12 -m venv .venv
  if errorlevel 1 (
    echo [错误] 创建虚拟环境失败，请确认已安装 Python 3.12。
    pause
    exit /b 1
  )
)
.venv\Scripts\python.exe -m pip install -q --disable-pip-version-check -r requirements.txt
if errorlevel 1 (
  echo [错误] Python 依赖安装失败，请检查网络连接。
  pause
  exit /b 1
)
set PYTHONIOENCODING=utf-8

netstat -ano | findstr LISTENING | findstr ":8000 " >nul && (
  echo.
  echo [提示] 8000 端口已被占用，魔典服务可能已经在运行了。
  echo        正在为你直接打开浏览器：http://127.0.0.1:8000/
  start "" "http://127.0.0.1:8000/"
  echo.
  pause
  exit /b 0
)

for /f "usebackq delims=" %%i in (`.venv\Scripts\python.exe -c "import socket; ips=[x[4][0] for x in socket.getaddrinfo(socket.gethostname(),None,2) if x[4][0].startswith(('192.168.','10.','172.'))]; print(ips[0] if ips else '127.0.0.1')"`) do set LAN_IP=%%i
if not defined LAN_IP set LAN_IP=127.0.0.1

echo [3/3] 正在启动魔典服务...
echo.
echo  ------------------------------------------------------------
echo    本机浏览器打开：    http://127.0.0.1:8000/
echo    平板/手机（同WiFi）：http://%LAN_IP%:8000/
echo  ------------------------------------------------------------
echo    * 2 秒后将自动打开浏览器
echo    * 使用期间请保持此窗口开启，关闭窗口即停止服务
echo    * 按 Ctrl+C 也可停止服务
echo    * [安全提示] 当前监听局域网 8000 端口，请仅在可信私人 WiFi 下使用，
echo                 避免在公共 WiFi 下将本机 DeepSeek API 额度暴露给他人
echo  ------------------------------------------------------------
echo.

start "" /b powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 2; Start-Process 'http://127.0.0.1:8000/'"
.venv\Scripts\python.exe -m uvicorn app:app --host 0.0.0.0 --port 8000
echo.
echo 服务已停止。
pause
