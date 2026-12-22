@echo off
rem Starts the offline photo recognizer (CLIP) on port 8010. Needs D:\dwellwise-ml (see docs).
set HF_HOME=D:\dwellwise-ml\hf
set KAGGLE_DIR=%~dp0data\kaggle
"D:\dwellwise-ml\venv\Scripts\python.exe" -m uvicorn server:app --port 8010 --app-dir "%~dp0backend\recognizer"
