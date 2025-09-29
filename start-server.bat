@echo off
echo Starting Fortnite Game Server...
echo.

echo Checking if port 3067 is available...
netstat -an | find "3067" >nul
if %errorlevel% equ 0 (
    echo WARNING: Port 3067 is already in use!
    echo Please stop the existing server first.
    pause
    exit /b 1
)

echo Starting server on port 3067...
echo.
echo 🎮 Fortnite Game Server
echo 🌐 Web interface: http://localhost:3067
echo 🔌 Socket.IO ready for connections
echo.
echo Press Ctrl+C to stop the server
echo.

node s.js
