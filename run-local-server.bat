@echo off
setlocal
cd /d "%~dp0"
set "PORT=8080"
set "PYTHON=py"

where py >nul 2>&1
if errorlevel 1 (
    where python >nul 2>&1
    if errorlevel 1 (
        echo Python was not found. Install Python, then run this file again.
        pause
        exit /b 1
    )
    set "PYTHON=python"
)

echo.
echo SafeRoute local server is starting...
echo The browser will open at http://localhost:%PORT%
echo.
start "SafeRoute Local Server" /D "%~dp0" cmd /k "echo Serving: %~dp0 & %PYTHON% -m http.server %PORT%"

rem Give Python a moment to bind the port before opening the browser.
timeout /t 2 /nobreak >nul
start "" "http://localhost:%PORT%/"
endlocal
