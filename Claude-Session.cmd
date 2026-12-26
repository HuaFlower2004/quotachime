@echo off
setlocal
node "%~dp0cli.js" claude
if errorlevel 1 pause
