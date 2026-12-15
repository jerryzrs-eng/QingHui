@echo off
setlocal
rem Let Windows PowerShell use its own modules when launched from PowerShell 7.
set "PSModulePath="
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0build.ps1" %*
if errorlevel 1 (
    echo QingHui build failed. See the error above.
    if "%~1"=="" pause
    exit /b 1
)
exit /b 0
