#!/usr/bin/env bash
# Botão Run do Replit: só precisa de Python.
# O Modo Jogador já vem compilado em jogador_build/ (versionado no repo).
# Para recompilar (precisa de Node 20.19+/22.12+): REBUILD=1 bash scripts/start.sh
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

# Processo antigo do BEFOOT (python main.py) pode estar segurando a porta 5000.
pkill -f "python main.py" 2>/dev/null || true

if [ "${REBUILD:-0}" = "1" ] || [ ! -f jogador_build/index.html ]; then
  if command -v npm >/dev/null 2>&1; then
    echo ">> Compilando o Modo Jogador (Vite)..."
    npm install --no-audit --no-fund
    npm run build
  else
    echo "!! jogador_build/ ausente e Node/npm não disponível — o Modo Jogador não vai abrir." >&2
  fi
else
  echo ">> Modo Jogador pré-compilado encontrado (jogador_build/) — pulando Node."
fi

echo ">> Instalando dependências Python..."
python -m pip install --disable-pip-version-check --no-input -q -r requirements.txt

echo ">> Iniciando servidor na porta ${PORT:-5000}..."
exec python server.py
