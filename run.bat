@echo off
echo ===================================================
echo Starting SummaTrack Local Server
echo ===================================================
echo.
echo Modern web applications that use AI modules require a local web server 
echo to function correctly due to browser security policies.
echo.

REM Try npx (Node.js) first, as it's a common web dev tool
where npx >nul 2>nul
if %ERRORLEVEL% EQU 0 (
    echo [OK] Found Node.js! Starting server via npx...
    start http://localhost:8080
    npx http-server -p 8080 -c-1
    pause
    exit
)

REM Try Python 3 next
where python >nul 2>nul
if %ERRORLEVEL% EQU 0 (
    echo [OK] Found Python! Starting server via python...
    start http://localhost:8000
    python -m http.server 8000
    pause
    exit
)

echo [ERROR] Neither Node.js (npx) nor Python were found on your system.
echo Please install Node.js or use an extension like 'Live Server' in VS Code.
pause
