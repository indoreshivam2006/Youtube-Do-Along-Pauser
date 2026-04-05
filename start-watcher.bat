@echo off
cd /d "%~dp0desktop-watcher"
python -m pip install -q -r requirements.txt
python -u main.py
pause
