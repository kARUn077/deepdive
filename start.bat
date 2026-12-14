@echo off
cd /d "%~dp0"
echo DeepDive AI is starting at http://127.0.0.1:8000  (press Ctrl+C to stop)
start "" /b cmd /c "timeout /t 6 /nobreak >nul && start http://127.0.0.1:8000"
.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
