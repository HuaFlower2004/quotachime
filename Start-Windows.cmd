@echo off
setlocal
node "%~dp0cli.js" watch --open
if errorlevel 1 pause
