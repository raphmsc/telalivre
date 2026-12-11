@echo off
rem TelaLivre: atalho para o build no Windows (pode dar dois cliques).
rem Ignora a politica de execucao de scripts so para este comando.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0build.ps1" %*
echo.
pause
