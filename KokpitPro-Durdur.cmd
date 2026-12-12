@echo off
setlocal
chcp 65001 >nul 2>&1
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "scripts\windows\launch.ps1" -Stop
