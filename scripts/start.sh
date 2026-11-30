#!/usr/bin/env bash
# Botão Run: compila o Modo Jogador (Vite), instala as dependências Python
# e sobe o servidor único na porta 5000.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

if [ ! -d node_modules ]; then
  npm install --no-audit --no-fund
fi
npm run build

python -m pip install --disable-pip-version-check --no-input -q -r requirements.txt

exec python server.py
