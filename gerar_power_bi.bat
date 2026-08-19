@echo off
setlocal
cd /d "%~dp0"

if not exist "power_bi" mkdir "power_bi"

where py >nul 2>&1
if %errorlevel% equ 0 (
    py -3 "%~dp0exportar_power_bi.py" >> "%~dp0power_bi\geracao.log" 2>&1
) else (
    python "%~dp0exportar_power_bi.py" >> "%~dp0power_bi\geracao.log" 2>&1
)

set "RESULTADO=%errorlevel%"
if not "%RESULTADO%"=="0" (
    echo [%date% %time%] ERRO: a exportacao terminou com codigo %RESULTADO%. >> "%~dp0power_bi\geracao.log"
) else (
    echo [%date% %time%] Exportacao concluida. >> "%~dp0power_bi\geracao.log"
)

exit /b %RESULTADO%
