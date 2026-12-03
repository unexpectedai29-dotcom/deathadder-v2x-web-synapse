@echo off
setlocal EnableExtensions

cd /d "%~dp0"

if not defined BRIDGE_PORT set "BRIDGE_PORT=41932"
set "PORT=%BRIDGE_PORT%"
set "HOST=127.0.0.1"
set "STATUS_URL=http://%HOST%:%PORT%/api/hid/status"
set "LOCAL_UI_URL=http://%HOST%:%PORT%/"
set "PAGES_UI_URL=https://unexpectedai29-dotcom.github.io/deathadder-v2x-web-synapse/?bridge=1"
set "HELPER_CS=server\RazerHidHelper.cs"
set "HELPER_EXE=server\bin\razer-hid-helper.exe"
set "SERVE_FLAG="
set "OPEN_URL=%PAGES_UI_URL%"
set "NODE_EXE="
set "CSC_EXE="

if exist "dist\index.html" set "SERVE_FLAG=--serve-dist"
if exist "dist\index.html" set "OPEN_URL=%LOCAL_UI_URL%"

if "%SYNAPSE_BRIDGE_FORCE_DOTNET%"=="1" goto :runtime_detected

for /f "delims=" %%I in ('where node 2^>nul') do (
    if not defined NODE_EXE set "NODE_EXE=%%~fI"
)
if defined NODE_EXE goto :runtime_detected

if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_EXE=%ProgramFiles%\nodejs\node.exe"
if defined NODE_EXE goto :prepend_node_dir

set "PF86=%ProgramFiles(x86)%"
if defined PF86 if exist "%PF86%\nodejs\node.exe" set "NODE_EXE=%PF86%\nodejs\node.exe"
if defined NODE_EXE goto :prepend_node_dir

if exist "%LocalAppData%\Programs\nodejs\node.exe" set "NODE_EXE=%LocalAppData%\Programs\nodejs\node.exe"
if defined NODE_EXE goto :prepend_node_dir
goto :runtime_detected

:prepend_node_dir
for %%D in ("%NODE_EXE%") do set "PATH=%%~dpD;%PATH%"

:runtime_detected
if not exist "%HELPER_CS%" (
    echo [Error] %HELPER_CS% was not found in "%CD%".
    if not "%SYNAPSE_BRIDGE_NO_PAUSE%"=="1" pause
    exit /b 1
)

if defined NODE_EXE goto :probe_with_node
if exist "%HELPER_EXE%" goto :probe_with_exe
goto :probe_with_ps

:probe_with_node
"%NODE_EXE%" -e "const http=require('node:http');const req=http.get('%STATUS_URL%',{timeout:500},(res)=>{let body='';res.on('data',(c)=>body+=c);res.on('end',()=>{process.exit(res.statusCode===200&&body.includes('bridgeVersion')?0:1);});});req.on('error',()=>process.exit(1));req.on('timeout',()=>{req.destroy();process.exit(1);});"
if not errorlevel 1 goto :already_running
goto :choose_backend

:probe_with_exe
"%HELPER_EXE%" --probe --port %PORT% --wait-ms 250
if not errorlevel 1 goto :already_running
goto :choose_backend

:probe_with_ps
powershell -NoProfile -NonInteractive -Command "try { $r = Invoke-WebRequest -UseBasicParsing -Uri '%STATUS_URL%' -TimeoutSec 1; if ($r.StatusCode -eq 200) { exit 0 } } catch {}; exit 1" >nul 2>nul
if not errorlevel 1 goto :already_running
goto :choose_backend

:already_running
echo [Synapse Web] Bridge is already listening on http://%HOST%:%PORT%/
goto :open_browser

:choose_backend
if defined NODE_EXE if exist "server\bridge.mjs" goto :start_node_bridge
goto :start_dotnet_bridge

:start_node_bridge
echo [Synapse Web] Starting Windows HID Bridge (Node.js) on http://%HOST%:%PORT%/...
start "DeathAdder V2 X Web Synapse Bridge" "%NODE_EXE%" server\bridge.mjs %SERVE_FLAG%

echo [Synapse Web] Waiting for server to respond...
"%NODE_EXE%" -e "const http=require('node:http');const deadline=Date.now()+15000;const probe=()=>{const req=http.get('%STATUS_URL%',{timeout:500},(res)=>{let body='';res.on('data',(c)=>body+=c);res.on('end',()=>{if(res.statusCode===200&&body.includes('bridgeVersion')){process.exit(0);}retry();});});req.on('error',retry);req.on('timeout',()=>{req.destroy();retry();});};const retry=()=>{if(Date.now()>=deadline){process.exit(1);}setTimeout(probe,250);};probe();"
if errorlevel 1 goto :start_timeout
goto :open_browser

:start_dotnet_bridge
if exist "%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe" set "CSC_EXE=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if not defined CSC_EXE if exist "%WINDIR%\Microsoft.NET\Framework\v4.0.30319\csc.exe" set "CSC_EXE=%WINDIR%\Microsoft.NET\Framework\v4.0.30319\csc.exe"

if not defined CSC_EXE (
    echo [Error] Neither Node.js nor Windows .NET Framework csc.exe was found.
    echo Please install Node.js LTS from https://nodejs.org/ and try again.
    if not "%SYNAPSE_BRIDGE_NO_PAUSE%"=="1" pause
    exit /b 1
)

set "NEED_BUILD=1"
if exist "%HELPER_EXE%" goto :check_exe_freshness
goto :compile_dotnet

:check_exe_freshness
powershell -NoProfile -NonInteractive -Command "if ((Get-Item '%HELPER_EXE%').LastWriteTimeUtc -ge (Get-Item '%HELPER_CS%').LastWriteTimeUtc) { exit 0 } else { exit 1 }" >nul 2>nul
if not errorlevel 1 set "NEED_BUILD=0"

:compile_dotnet
if "%NEED_BUILD%"=="0" goto :launch_dotnet
if not exist "server\bin" mkdir "server\bin"
echo [Synapse Web] Building Windows HID Bridge via built-in .NET compiler...
"%CSC_EXE%" /nologo /optimize+ /out:"%HELPER_EXE%" "%HELPER_CS%"
if errorlevel 1 (
    echo [Error] Failed to compile %HELPER_CS%.
    if not "%SYNAPSE_BRIDGE_NO_PAUSE%"=="1" pause
    exit /b 1
)

:launch_dotnet
echo [Synapse Web] Starting Windows HID Bridge (.NET fallback) on http://%HOST%:%PORT%/...
start "DeathAdder V2 X Web Synapse Bridge" "%HELPER_EXE%" --http --port %PORT% %SERVE_FLAG%

echo [Synapse Web] Waiting for server to respond...
"%HELPER_EXE%" --probe --port %PORT% --wait-ms 15000
if errorlevel 1 goto :start_timeout
goto :open_browser

:start_timeout
echo [Error] Timed out waiting for %STATUS_URL% to respond.
echo Check the "DeathAdder V2 X Web Synapse Bridge" window for details.
if not "%SYNAPSE_BRIDGE_NO_PAUSE%"=="1" pause
exit /b 1

:open_browser
if "%SYNAPSE_BRIDGE_NO_BROWSER%"=="1" exit /b 0
start "" "%OPEN_URL%"
exit /b 0
