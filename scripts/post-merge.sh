#!/usr/bin/env bash
# Executado pelo Replit depois de um merge: reinstala deps Python e testa.
# (O Modo Jogador vem pré-compilado em jogador_build/; não precisa de Node.)
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

python -m pip install --disable-pip-version-check --no-input -r requirements.txt
python -m py_compile server.py treinador/app.py treinador/game_logic.py
(cd treinador && python -m unittest discover -s tests -p 'test_*.py' -q)
