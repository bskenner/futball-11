# Futball 11

Jogo de futebol no navegador, inspirado no clima dos games de início dos anos 2000 (WE/PES). Partida em **WebGL (Three.js)** com HUD em Canvas 2D. Arte e clubes **100% originais** — sem IP da Konami, sem escudos reais e sem nomes licenciados.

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

## Controles (teclado Mac)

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

O jogador controlado fica marcado com o triângulo ciano. Sem a bola, o controle troca automaticamente para o mais próximo.

## Fluxo do jogo

1. **Tela-título** — nome **Futball 11** e resumo dos controles  
2. **Seleção de time** — 8 clubes fictícios  
3. **Partida** — 11×11 câmera lateral (estilo broadcast), humano × IA simples  
4. Dois tempos curtos (relógio de 45 min acelerado) → placar → resultado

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
