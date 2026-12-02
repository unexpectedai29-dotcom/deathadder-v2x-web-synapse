@echo off
setlocal EnableExtensions

cd /d "%~dp0"

set "PORT=41932"
set "HOST=127.0.0.1"
set "URL=http://%HOST%:%PORT%/"
set "NODE_EXE="

for /f "delims=" %%I in ('where node 2^>nul') do (
    if not defined NODE_EXE set "NODE_EXE=%%~fI"
)
if defined NODE_EXE goto :node_ready

if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_EXE=%ProgramFiles%\nodejs\node.exe"
if defined NODE_EXE goto :prepend_node_dir

set "PF86=%ProgramFiles(x86)%"
if defined PF86 if exist "%PF86%\nodejs\node.exe" set "NODE_EXE=%PF86%\nodejs\node.exe"
if defined NODE_EXE goto :prepend_node_dir

if exist "%LocalAppData%\Programs\nodejs\node.exe" set "NODE_EXE=%LocalAppData%\Programs\nodejs\node.exe"
if defined NODE_EXE goto :prepend_node_dir

echo [Error] Node.js was not found on PATH or in standard Program Files\nodejs locations.
echo Please install Node.js LTS from https://nodejs.org/ and try again.
pause
exit /b 1

:prepend_node_dir
for %%D in ("%NODE_EXE%") do set "PATH=%%~dpD;%PATH%"

:node_ready
if not exist "server\bridge.mjs" (
    echo [Error] server\bridge.mjs was not found in "%CD%".
    pause
    exit /b 1
)

if not exist "dist\index.html" (
    echo [Warning] dist\index.html not found. Run "npm run build" first if the UI fails to load.
)

"%NODE_EXE%" -e "const net=require('node:net');const s=net.connect(41932,'127.0.0.1',()=>{s.end();process.exit(0);});s.setTimeout(400,()=>{s.destroy();process.exit(1);});s.on('error',()=>process.exit(1));"
if not errorlevel 1 (
    echo [Synapse Web] Bridge is already listening on %URL%.
    goto :open_browser
)

echo [Synapse Web] Starting Windows HID Bridge on %URL%...
start "DeathAdder V2 X Web Synapse Bridge" "%NODE_EXE%" server\bridge.mjs --serve-dist

echo [Synapse Web] Waiting for server to respond...
"%NODE_EXE%" -e "const http=require('node:http');const deadline=Date.now()+15000;const probe=()=>{const req=http.get('http://127.0.0.1:41932/',{timeout:500},(res)=>{res.resume();process.exit(0);});req.on('error',retry);req.on('timeout',()=>{req.destroy();retry();});};const retry=()=>{if(Date.now()>=deadline){process.exit(1);}setTimeout(probe,250);};probe();"
if errorlevel 1 (
    echo [Error] Timed out waiting for %URL% to respond.
    echo Check the "DeathAdder V2 X Web Synapse Bridge" window for details.
    pause
    exit /b 1
)

:open_browser
start "" "%URL%"
exit /b 0
