import './style.css';
import { TEAMS } from './game/teams.js';
import { initInput, isDown } from './game/input.js';
import { createMatch, updateMatch } from './game/match.js';
import { renderMatch, clear } from './game/render.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

/** @type {'title' | 'select' | 'match'} */
let screen = 'title';
let selectedIndex = 0;
let match = null;
let enterLatch = false;
let titlePulse = 0;

initInput();

function consumeEnter() {
  const down = isDown('Enter') || isDown('NumpadEnter');
  if (down && !enterLatch) {
    enterLatch = true;
    return true;
  }
  if (!down) enterLatch = false;
  return false;
}

let leftLatch = false;
let rightLatch = false;
let upLatch = false;
let downLatch = false;

function consumeLeft() {
  const down = isDown('ArrowLeft') || isDown('KeyA');
  if (down && !leftLatch) {
    leftLatch = true;
    return true;
  }
  if (!down) leftLatch = false;
  return false;
}

function consumeRight() {
  const down = isDown('ArrowRight') || isDown('KeyD');
  if (down && !rightLatch) {
    rightLatch = true;
    return true;
  }
  if (!down) rightLatch = false;
  return false;
}

function consumeUp() {
  const down = isDown('ArrowUp') || isDown('KeyW');
  if (down && !upLatch) {
    upLatch = true;
    return true;
  }
  if (!down) upLatch = false;
  return false;
}

function consumeDown() {
  const down = isDown('ArrowDown') || isDown('KeyS');
  if (down && !downLatch) {
    downLatch = true;
    return true;
  }
  if (!down) downLatch = false;
  return false;
}

function pickAwayTeam(home) {
  const others = TEAMS.filter((t) => t.id !== home.id);
  return others[Math.floor(Math.random() * others.length)];
}

function drawTitle(dt) {
  titlePulse += dt;
  clear(ctx, canvas);

  // Stadium-ish bg
  const g = ctx.createLinearGradient(0, 0, 0, canvas.height);
  g.addColorStop(0, '#0d2818');
  g.addColorStop(0.5, '#123524');
  g.addColorStop(1, '#0a1a12');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Decorative pitch lines
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 2;
  ctx.strokeRect(80, 120, canvas.width - 160, canvas.height - 200);
  ctx.beginPath();
  ctx.arc(canvas.width / 2, canvas.height / 2 + 20, 70, 0, Math.PI * 2);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const bob = Math.sin(titlePulse * 2) * 4;
  ctx.fillStyle = '#ffe066';
  ctx.font = 'bold 64px Segoe UI, system-ui, sans-serif';
  ctx.fillText('FUTBALL 11', canvas.width / 2, 130 + bob);

  ctx.fillStyle = '#9ab89a';
  ctx.font = '18px Segoe UI, system-ui, sans-serif';
  ctx.fillText('Futebol arcade · clima início dos anos 2000', canvas.width / 2, 185);

  // Controls panel
  const panelX = canvas.width / 2 - 260;
  const panelY = 220;
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.fillRect(panelX, panelY, 520, 268);
  ctx.strokeStyle = 'rgba(255,224,102,0.35)';
  ctx.strokeRect(panelX, panelY, 520, 268);

  ctx.fillStyle = '#ffe066';
  ctx.font = 'bold 16px Segoe UI, system-ui, sans-serif';
  ctx.fillText('CONTROLES (Mac / teclado)', canvas.width / 2, panelY + 28);

  ctx.fillStyle = '#e8eef7';
  ctx.font = '15px Segoe UI, system-ui, sans-serif';
  ctx.textAlign = 'left';
  const lines = [
    'WASD ou Setas     — mover o jogador',
    'L                 — passe',
    'K                 — chute (com bola) / desarme (sem bola)',
    'O                 — cruzamento (na área)',
    'P                 — sprint (segurar)',
    ';                 — carrinho (desarme em slide)',
  ];
  lines.forEach((line, i) => {
    ctx.fillText(line, panelX + 40, panelY + 62 + i * 28);
  });

  ctx.textAlign = 'center';
  const blink = Math.sin(titlePulse * 4) > 0 ? 1 : 0.35;
  ctx.globalAlpha = blink;
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px Segoe UI, system-ui, sans-serif';
  ctx.fillText('Pressione ENTER para escolher o time', canvas.width / 2, 555);
  ctx.globalAlpha = 1;

  ctx.fillStyle = '#6a8a6a';
  ctx.font = '13px Segoe UI, system-ui, sans-serif';
  ctx.fillText('v1 · arte original · clubes fictícios', canvas.width / 2, 600);

  if (consumeEnter()) {
    screen = 'select';
    selectedIndex = 0;
  }
}

function drawSelect() {
  clear(ctx, canvas);
  ctx.fillStyle = '#0a1a12';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe066';
  ctx.font = 'bold 32px Segoe UI, system-ui, sans-serif';
  ctx.fillText('ESCOLHA SEU CLUBE', canvas.width / 2, 56);

  ctx.fillStyle = '#9ab89a';
  ctx.font = '14px Segoe UI, system-ui, sans-serif';
  ctx.fillText('← → navegar · Enter confirmar · adversário aleatório', canvas.width / 2, 90);

  const cols = 4;
  const cardW = 200;
  const cardH = 140;
  const gap = 24;
  const startX = (canvas.width - (cols * cardW + (cols - 1) * gap)) / 2;
  const startY = 140;

  if (consumeLeft()) selectedIndex = (selectedIndex + TEAMS.length - 1) % TEAMS.length;
  if (consumeRight()) selectedIndex = (selectedIndex + 1) % TEAMS.length;
  if (consumeUp()) selectedIndex = (selectedIndex + TEAMS.length - cols) % TEAMS.length;
  if (consumeDown()) selectedIndex = (selectedIndex + cols) % TEAMS.length;

  TEAMS.forEach((team, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = startX + col * (cardW + gap);
    const y = startY + row * (cardH + gap);
    const selected = i === selectedIndex;

    ctx.fillStyle = selected ? 'rgba(255,224,102,0.15)' : 'rgba(0,0,0,0.35)';
    ctx.fillRect(x, y, cardW, cardH);
    ctx.strokeStyle = selected ? '#ffe066' : 'rgba(255,255,255,0.2)';
    ctx.lineWidth = selected ? 3 : 1;
    ctx.strokeRect(x, y, cardW, cardH);

    // Kit preview
    ctx.beginPath();
    ctx.arc(x + cardW / 2, y + 48, 28, 0, Math.PI * 2);
    ctx.fillStyle = team.primary;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = team.secondary;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + cardW / 2, y + 48, 12, 0, Math.PI * 2);
    ctx.fillStyle = team.accent;
    ctx.fill();

    ctx.fillStyle = '#fff';
    ctx.font = 'bold 15px Segoe UI, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(team.name, x + cardW / 2, y + 100);
    ctx.fillStyle = '#9ab89a';
    ctx.font = '12px Segoe UI, system-ui, sans-serif';
    ctx.fillText(team.short, x + cardW / 2, y + 120);
  });

  if (consumeEnter()) {
    const home = TEAMS[selectedIndex];
    const away = pickAwayTeam(home);
    match = createMatch(home, away);
    screen = 'match';
  }
}

let last = performance.now();

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  if (screen === 'title') {
    drawTitle(dt);
  } else if (screen === 'select') {
    drawSelect();
  } else if (screen === 'match' && match) {
    updateMatch(match, dt);
    renderMatch(ctx, canvas, match);
    if (match.phase === 'fulltime' && consumeEnter()) {
      screen = 'title';
      match = null;
    }
  }

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
