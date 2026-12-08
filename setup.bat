@echo off
rem One-time setup for Windows. Run start.bat afterwards.
cd /d "%~dp0"
where python >nul 2>nul || (echo Install Python 3.11 or newer first: https://www.python.org/downloads/ & pause & exit /b 1)
where npm >nul 2>nul || (echo Install Node.js 22 or newer first: https://nodejs.org & pause & exit /b 1)

if not exist .venv python -m venv .venv || goto :failed
.venv\Scripts\python -m pip install -r requirements.txt || goto :failed

rem Extra libraries so speech-to-text can use an NVIDIA graphics card
where nvidia-smi >nul 2>nul && (.venv\Scripts\python -m pip install -r requirements-gpu.txt || goto :failed)

pushd frontend
call npm ci || goto :failed
call npm run build || goto :failed
popd

if not exist .env copy .env.example .env >nul
echo.
echo Setup finished. Add your API keys to the .env file, then run start.bat
pause
exit /b 0

:failed
echo.
echo Setup failed. Read the messages above.
pause
exit /b 1
