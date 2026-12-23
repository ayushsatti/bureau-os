@echo off
rem Builds Bureau for Windows from source: an installer (adds desktop and Start menu shortcuts) and a portable .exe.
rem You only need this if you change the code. The portable ZIP already includes the app.
rem Needs Node.js 22.13 or newer (use Node 24 or 26 for development). Nothing has to be compiled, so Visual Studio is not needed.
setlocal
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is not installed. Get the LTS version from https://nodejs.org and run this again. & pause & exit /b 1)
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)" || (echo Bureau needs Node.js 22.13 or newer. You have: & node -v & echo Install the LTS version from https://nodejs.org and run this again. & pause & exit /b 1)
for /f %%v in ('node -v') do echo Using Node.js %%v
echo Installing parts (first time takes a few minutes)...
call npm ci --no-audit --no-fund || goto :fail
echo Building the Windows app...
call npm run dist:win || goto :fail
echo.
echo Done. In the release folder, run Bureau-Setup-*.exe to install, or Bureau-Portable-*.exe to run it without installing.
start "" "%~dp0release"
pause
exit /b 0
:fail
echo.
echo The build stopped with an error. Scroll up to the first line that says "error", and see docs\DESKTOP-WINDOWS.md for fixes.
echo "npm warn cleanup ... EPERM" lines on their own are harmless: they mean antivirus or an open folder held a file for a moment.
pause
exit /b 1
