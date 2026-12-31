@echo off
cd /d "%~dp0"
node tools\open_room.js
if errorlevel 1 pause
