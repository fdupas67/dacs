@echo off
title DACS - Serveur de developpement
cd /d "%~dp0"

echo Verification des routes HTTPS Tailscale (DACS, Ollama, ComfyUI)...
tailscale serve --bg http://localhost:5173
tailscale serve --bg --https=11434 http://127.0.0.1:11434
tailscale serve --bg --https=8000 http://127.0.0.1:8000

echo Demarrage de DACS (Digital AI Chat Studio)...
call npm run dev -- --host
pause
