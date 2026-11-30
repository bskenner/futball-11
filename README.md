# Futball 11

Jogo de futebol no navegador, inspirado no clima dos games de início dos anos 2000 (WE/PES). Arte, clubes e jogadores **100% originais** — sem IP da Konami, sem escudos reais e sem nomes licenciados.

Duas modalidades, escolhidas no menu principal:

- **Modo Jogador** — você joga com o time em campo: partida 11×11 em **WebGL (Three.js)** com HUD em Canvas 2D, teclado ou controles de toque no celular.
- **Modo Treinador** — você é o técnico: escolhe o clube, o esquema (4-4-2, 4-3-3, 3-5-2, 4-2-3-1, 5-3-2), a tática (defensivo / equilibrado / ofensivo) e os 11 titulares de um elenco de 20 com atributos; depois acompanha a partida simulada ao vivo num campo 2D com narração, e pode fazer até 5 substituições e mudar esquema/tática durante o jogo. Liga de 8 clubes (7 rodadas) com tabela, salva no navegador.

## Rodar no Replit

O repositório já traz `.replit` configurado (Node + Vite na porta 5173). No Repl importado do GitHub basta apertar **Run** — ele roda `npm install && npm run dev`. Para publicar, o deploy é estático (`npm run build` → `dist/`).

## Como rodar (Mac + Chrome)

Requisitos: [Node.js](https://nodejs.org/) 18+ e um navegador moderno (Chrome recomendado).

```bash
git clone https://github.com/bskenner/futball-11.git
cd futball-11
npm install
npm run dev
```

Abra o endereço que o Vite mostrar (em geral `http://localhost:5173`) no **Chrome**.

Para build de produção:

```bash
npm run build
npm run preview
```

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

## Modo Treinador — como jogar

1. **Menu principal → Modo Treinador → Nova temporada** e escolha o clube (cada um tem força diferente).
2. **Escalação:** escolha o esquema e a tática. Toque numa posição do campo e depois num jogador do elenco para trocar (jogador fora da posição natural rende menos — aparece com borda laranja). “Escalação automática” monta o melhor 11. As barras mostram sua força contra o adversário da rodada.
3. **Jogar partida:** a partida corre ao vivo (1x / 2x / 4x, ou “Simular até o fim”). Espaço ou ⏸ pausa. No painel “Comando técnico” você muda esquema e tática e faz substituições (até 5). O jogo pausa sozinho se o seu time tiver lesão ou expulsão. No intervalo dá para ajustar tudo antes do 2º tempo.
4. Depois do apito: resultados da rodada e classificação (P, J, V, E, D, SG). Após 7 rodadas, o campeão é coroado.

O desempenho vem dos atributos (ATA, DEF, PAS, VEL, FIS, GOL), do encaixe na posição, do fôlego (cai ao longo do jogo; tática ofensiva cansa mais) e do mando de campo.

O jogador controlado fica marcado com o triângulo ciano. Sem a bola, o controle troca automaticamente para o mais próximo.

## Fluxo do jogo

1. **Tela-título** — escolha **Modo Jogador** ou **Modo Treinador**  
2. **Jogador:** seleção de time (8 clubes fictícios) → partida 11×11 câmera lateral (estilo broadcast), humano × IA → dois tempos curtos (relógio de 45 min acelerado) → resultado  
3. **Treinador:** clube → escalação/tática → partida simulada → rodada/tabela → próxima rodada

## Estrutura

- `src/main.js` — menu principal, seleção de time e loop do Modo Jogador
- `src/game/` — partida jogável (simulação, IA, render 3D, HUD, teclado e toque)
- `src/coach/` — Modo Treinador (`data.js` elencos/esquemas, `sim.js` motor da partida, `league.js` liga, `pitch2d.js` campo 2D, `ui.js` interface)

## O que já tem na v1

- Física básica de bola (passe, chute, domínio, desarme leve)
- Goleiro com defesas simples
- Placar, relógio e destaque do jogador
- Gol atualiza o placar; intervalo e fim de jogo

## Próximos passos (polish)

1. Sons de chute/gol e música de menu no estilo arcade  
2. Replay curto do gol e placar animado  
3. Formações extras, dificuldade da IA e modo 2 jogadores no mesmo teclado  

## Licença

Projeto pessoal / fan-game original. Não afiliado à Konami nem a ligas oficiais.
