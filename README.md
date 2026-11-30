# Futball 11

Jogo de futebol no navegador com **duas modalidades**, escolhidas no menu principal (`/`):

- **Modo Jogador** (`/jogador/`) — você joga com o time em campo: partida 11×11 em **WebGL (Three.js)** com HUD em Canvas 2D, inspirada no clima dos games do início dos anos 2000 (WE/PES). Teclado ou controles de toque no celular. Arte e clubes originais (sem IP da Konami).
- **Modo Treinador** (`/treinador/`) — **BEFOOT**, o simulador retrô de gestão do futebol brasileiro (estilo anos 90, tela de CRT verde): comece na Série F, escale o time, escolha a tática, acompanhe a partida ao vivo, faça substituições no intervalo, contrate no mercado, cuide das finanças, da base, da mídia e das conquistas, e suba de divisão até a Série A. Usa os nomes reais dos clubes brasileiros.

## Arquitetura

Um único servidor **Flask** na porta 5000 (`server.py`):

| Caminho | O que serve |
|---|---|
| `/` | Menu principal (`portal/index.html`) |
| `/jogador/` | Modo Jogador — build do Vite **já compilado e versionado** em `jogador_build/` (gerado a partir de `src/`) |
| `/treinador/` | Modo Treinador — app Flask do BEFOOT (`treinador/`), montado com o `DispatcherMiddleware` do Werkzeug |
| `/static/…` | Arquivos estáticos do BEFOOT (CSS, JS, avatares) |

O código Python do BEFOOT (`treinador/app.py`, `game_logic.py`, `models.py`…) é o mesmo do Replit, sem alterações. Sem `DATABASE_URL`, o servidor usa um SQLite local (`treinador/befoot.db`); com `DATABASE_URL` (ex.: PostgreSQL do Replit), usa esse banco.

## Rodar no Replit

Aperte **Run**. O `.replit` (só módulo Python 3.11) executa `scripts/start.sh`, que:

1. usa o Modo Jogador **pré-compilado** em `jogador_build/` — não precisa de Node/npm;
2. instala as dependências Python (`requirements.txt`);
3. encerra um `python main.py` antigo do BEFOOT, se ainda estiver rodando, e sobe o servidor em `0.0.0.0:5000` (porta 80 do Replit).

Para publicar (Deploy): autoscale com `gunicorn server:application` na porta 5000.

Recompilar o Modo Jogador (só se mudar algo em `src/`; precisa de Node 20.19+ ou 22.12+): `npm install && npm run build` e versione a pasta `jogador_build/` — ou `REBUILD=1 bash scripts/start.sh`.

## Rodar no computador

Requisitos: Python 3.11+ e um navegador moderno (Chrome recomendado). Node.js (20.19+ ou 22.12+) só é necessário para mexer no Modo Jogador.

```bash
git clone https://github.com/bskenner/futball-11.git
cd futball-11
python -m pip install -r requirements.txt
python server.py                           # abra http://localhost:5000
```

Ou tudo de uma vez: `npm start` (roda `scripts/start.sh`).

- Desenvolvimento do jogo 3D com recarga automática: `npm install && npm run dev` → `http://localhost:5173/jogador/`; depois `npm run build` atualiza `jogador_build/`
- Testes do BEFOOT: `cd treinador && python -m unittest discover -s tests -p 'test_*.py'`

## Controles — Modo Jogador (teclado)

### Ataque (com a bola)

| Tecla | Ação |
|--------|------|
| **WASD** / **setas** | Mover |
| **L** | Passe |
| **K** | Chute — **segure K** para carregar a barra de potência, solte para chutar |
| **O** | Cruzamento |
| **P** | Sprint |

### Defesa (sem a bola)

| Tecla | Ação |
|--------|------|
| **K** | Desarme em pé |
| **;** | Carrinho (slide tackle) |
| **P** | Sprint |

| Tecla | Ação |
|--------|------|
| **H** | Mostrar / ocultar dicas de controle na partida |
| **Enter** | Confirmar no menu / voltar ao título após o apito final |
| **Esc** | Sair da partida e voltar ao menu |

### Celular / tablet

No toque aparecem um **direcional virtual** (esquerda) e os botões **PASSE, CHUTE (segure para potência), CRUZ., CORRE, CARR.** (direita), além de **MENU**. Nos menus, basta tocar.

## Modo Treinador (BEFOOT) — como jogar

1. **Menu principal → Modo Treinador**: escolha um clube da Série F e clique em **INICIAR CARREIRA**.
2. No painel do clube: tática (Equilibrado / Ofensivo / Defensivo), formação, titulares e reservas, promoção da base, melhorias de estádio e CT, mercado de transferências.
3. **Simular Próxima Partida**: a partida aparece ao vivo com narração e sons (Normal / Rápido / Super Rápido). No intervalo dá para fazer até 3 substituições.
4. Veja o resultado, os outros jogos da rodada e a classificação; acompanhe mídia, conquistas, histórico e estatísticas. Os melhores sobem de divisão.

O link **Menu Futball 11** no topo do BEFOOT volta ao menu principal. Arquitetura original do BEFOOT: `treinador/replit.md`.

## Estrutura

- `server.py` — servidor único (menu + Modo Jogador + BEFOOT)
- `portal/` — página do menu principal
- `jogador_build/` — Modo Jogador compilado (servido em `/jogador/`)
- `src/` — código-fonte do Modo Jogador (`main.js` título/seleção/loop; `game/` simulação, IA, render 3D, HUD, teclado e toque)
- `treinador/` — BEFOOT: `app.py`, `game_logic.py`, `models.py`, `templates/`, `static/`, `data/`, `tests/`, geradores de times
- `scripts/start.sh` — o que o botão Run executa · `scripts/post-merge.sh` — reinstala, compila e testa
- `pyproject.toml` / `uv.lock` / `requirements.txt` — dependências Python

## Modo Jogador — o que já tem

- Física básica de bola (passe, chute, domínio, desarme leve)
- Goleiro com defesas simples
- Placar, relógio e destaque do jogador
- Gol atualiza o placar; intervalo e fim de jogo

## Próximos passos (Modo Jogador)

1. Sons de chute/gol e música de menu no estilo arcade  
2. Replay curto do gol e placar animado  
3. Formações extras, dificuldade da IA e modo 2 jogadores no mesmo teclado  

## Licença

Projeto pessoal / fan-game. Não afiliado à Konami, à CBF, a clubes nem a ligas oficiais.
