import './style.css';
import { TEAMS } from './game/teams.js';
import { initInput, isDown, beginInputFrame, setMatchActions } from './game/input.js';
import { createMatch, updateMatch, manualSwitch, DIFFICULTIES, debugFoul } from './game/match.js';
import { consumeSwitch } from './game/input.js';
import { sfx, setCrowd, toggleMute, isMuted, installAudioUnlock } from './game/audio.js';
import { clear } from './game/render.js';
import { drawMatchHud, clearHud } from './game/hud.js';
import { createTouchControls, isTouchDevice } from './game/touch.js';

const stage = document.getElementById('stage');
const canvas = document.getElementById('game');
const canvas3d = document.getElementById('game3d');
const ctx = canvas.getContext('2d');

/** @type {null | Awaited<ReturnType<typeof import('./game/render3d.js').createMatchRenderer>>} */
let match3d = null;
let match3dLoading = null;

function ensureMatch3d() {
  if (match3d) return Promise.resolve(match3d);
  if (!match3dLoading) {
    match3dLoading = import('./game/render3d.js').then((mod) => {
      match3d = mod.createMatchRenderer(canvas3d);
      return match3d;
    });
  }
  return match3dLoading;
}

function setMode(mode) {
  stage.classList.remove('menu-mode', 'match-mode');
  stage.classList.add(mode === 'match' ? 'match-mode' : 'menu-mode');
  if (match3d) match3d.setVisible(mode === 'match');
  canvas.style.background = mode === 'match' ? 'transparent' : '#0a1520';
}
setMode('menu');

/** @type {'title' | 'select' | 'match'} */
let screen = 'title';
let selectedIndex = 0;
/** Main menu option: 0 = Modo Jogador, 1 = Modo Treinador */
let modeIndex = 0;
/** Last tap/click on the stage, in canvas coordinates (consumed per frame). */
let tap = null;

const touch = createTouchControls(stage);
installAudioUnlock();
touch.onSound(() => toggleMute());
touch.setMutedIcon(isMuted());

/** Dificuldade escolhida (salva no navegador). */
const DIFF_KEYS = Object.keys(DIFFICULTIES);
let difficulty = (() => {
  try {
    const d = localStorage.getItem('futba11.difficulty');
    return DIFF_KEYS.includes(d) ? d : 'normal';
  } catch {
    return 'normal';
  }
})();

function playSfxQueue(m) {
  if (!m.sfx || !m.sfx.length) return;
  for (const e of m.sfx) {
    if (e.type === 'kick') sfx.kick(e.power);
    else if (e.type === 'pass') sfx.pass();
    else if (e.type === 'bounce') sfx.bounce();
    else if (e.type === 'post') sfx.post();
    else if (e.type === 'whistle') sfx.whistle('short');
    else if (e.type === 'whistle-long') sfx.whistle('long');
    else if (e.type === 'whistle-end') sfx.whistle('end');
    else if (e.type === 'cheer') sfx.cheer(true);
    else if (e.type === 'groan') sfx.groan();
  }
  m.sfx.length = 0;
}

const edgeState = {};
function consumeKeyEdge(code, key) {
  const down = isDown(code);
  const was = edgeState[key];
  edgeState[key] = down;
  return down && !was;
}
let toastText = '';
let toastT = 0;
function showToast(t) {
  toastText = t;
  toastT = 2.0;
}

let mLatch = false;
function consumeMuteKey() {
  const down = isDown('KeyM');
  if (down && !mLatch) {
    mLatch = true;
    return true;
  }
  if (!down) mLatch = false;
  return false;
}
const useTouch = isTouchDevice();
touch.onMenu(() => backToTitle());

stage.addEventListener('pointerdown', (e) => {
  if (e.target.closest('.touch-controls')) return;
  const r = canvas.getBoundingClientRect();
  tap = {
    x: ((e.clientX - r.left) / r.width) * canvas.width,
    y: ((e.clientY - r.top) / r.height) * canvas.height,
  };
});

function consumeTap() {
  const t = tap;
  tap = null;
  return t;
}

function inRect(t, x, y, w, h) {
  return t && t.x >= x && t.x <= x + w && t.y >= y && t.y <= y + h;
}

function backToTitle() {
  screen = 'title';
  match = null;
  clearHud(ctx, canvas);
  touch.show(false);
  setCrowd(0);
  setMode('menu');
}

function startMode(i) {
  if (i === 0) {
    screen = 'select';
    selectedIndex = 0;
    setMode('menu');
  } else {
    // Modo Treinador = BEFOOT (Flask), served by the same server at /treinador/
    window.location.href = '/treinador/';
  }
}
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
  ctx.fillText('FUTBA11', canvas.width / 2, 130 + bob);

  ctx.fillStyle = '#9ab89a';
  ctx.font = '18px Segoe UI, system-ui, sans-serif';
  ctx.fillText('Futebol arcade · clima início dos anos 2000', canvas.width / 2, 185);

  // Controls panel — Ataque / Defesa
  const panelX = canvas.width / 2 - 300;
  const panelY = 205;
  const panelW = 600;
  const panelH = 300;
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(panelX, panelY, panelW, panelH);
  ctx.strokeStyle = 'rgba(255,224,102,0.4)';
  ctx.strokeRect(panelX, panelY, panelW, panelH);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe066';
  ctx.font = 'bold 16px Segoe UI, system-ui, sans-serif';
  ctx.fillText('CONTROLES (Mac / teclado)', canvas.width / 2, panelY + 24);

  ctx.fillStyle = '#9ab89a';
  ctx.font = '13px Segoe UI, system-ui, sans-serif';
  ctx.fillText('Setas — mover · H na partida — ver comandos', canvas.width / 2, panelY + 46);

  const colW = 260;
  const leftCol = panelX + 30;
  const rightCol = panelX + panelW / 2 + 20;
  const colTop = panelY + 68;

  // Ataque box
  ctx.fillStyle = 'rgba(40, 90, 50, 0.35)';
  ctx.fillRect(leftCol - 8, colTop - 8, colW + 16, 175);
  ctx.strokeStyle = 'rgba(80, 200, 120, 0.45)';
  ctx.strokeRect(leftCol - 8, colTop - 8, colW + 16, 175);
  ctx.fillStyle = '#6dff9a';
  ctx.font = 'bold 15px Segoe UI, system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('ATAQUE (com a bola)', leftCol, colTop + 12);
  ctx.fillStyle = '#e8eef7';
  ctx.font = '14px Segoe UI, system-ui, sans-serif';
  const attackLines = [
    'A — passe    S — profundidade',
    'D — chute (segure = força)',
    'W — lançamento / cruzamento',
    'Shift — corrida   C — drible curto',
    'Q — trocar jogador (com A = um-dois)',
  ];
  ctx.font = '13px Segoe UI, system-ui, sans-serif';
  attackLines.forEach((line, i) => {
    ctx.fillText(line, leftCol, colTop + 40 + i * 23);
  });
  ctx.fillStyle = '#ffe066';
  ctx.font = '12px Segoe UI, system-ui, sans-serif';
  ctx.fillText('Controle de jogo: X passe, quadrado chute', leftCol, colTop + 158);

  // Defesa box
  ctx.fillStyle = 'rgba(90, 40, 40, 0.35)';
  ctx.fillRect(rightCol - 8, colTop - 8, colW + 16, 175);
  ctx.strokeStyle = 'rgba(255, 120, 100, 0.45)';
  ctx.strokeRect(rightCol - 8, colTop - 8, colW + 16, 175);
  ctx.fillStyle = '#ff9a8a';
  ctx.font = 'bold 15px Segoe UI, system-ui, sans-serif';
  ctx.fillText('DEFESA (sem a bola)', rightCol, colTop + 12);
  ctx.fillStyle = '#e8eef7';
  ctx.font = '14px Segoe UI, system-ui, sans-serif';
  const defenseLines = [
    'A — pressão / desarme (segure)',
    'S — chamar 2º marcador',
    'E — carrinho',
    'Shift — corrida    Q — trocar jogador',
  ];
  ctx.font = '13px Segoe UI, system-ui, sans-serif';
  defenseLines.forEach((line, i) => {
    ctx.fillText(line, rightCol, colTop + 40 + i * 23);
  });
  ctx.fillStyle = '#c8d0d8';
  ctx.font = '12px Segoe UI, system-ui, sans-serif';
  ctx.fillText('A muda de função conforme o contexto', rightCol, colTop + 140);

  // Mode choice
  const t = consumeTap();
  const optW = 290;
  const optH = 62;
  const optY = 522;
  const opts = [
    { title: 'MODO JOGADOR', sub: 'Você joga com o time em campo' },
    { title: 'MODO TREINADOR', sub: 'BEFOOT: gerencie o clube (abre o simulador)' },
  ];
  if (consumeLeft() || consumeUp()) modeIndex = (modeIndex + 1) % 2;
  if (consumeRight() || consumeDown()) modeIndex = (modeIndex + 1) % 2;
  let chosen = consumeEnter() ? modeIndex : -1;
  opts.forEach((o, i) => {
    const x = canvas.width / 2 - optW - 12 + i * (optW + 24);
    if (inRect(t, x, optY, optW, optH)) {
      modeIndex = i;
      chosen = i;
    }
    const on = i === modeIndex;
    ctx.fillStyle = on ? 'rgba(255,224,102,0.22)' : 'rgba(0,0,0,0.45)';
    ctx.fillRect(x, optY, optW, optH);
    ctx.lineWidth = on ? 3 : 1;
    ctx.strokeStyle = on ? '#ffe066' : 'rgba(255,255,255,0.25)';
    ctx.strokeRect(x, optY, optW, optH);
    ctx.textAlign = 'center';
    ctx.fillStyle = on ? '#ffe066' : '#ffffff';
    ctx.font = 'bold 20px Segoe UI, system-ui, sans-serif';
    ctx.fillText((on ? '▶ ' : '') + o.title, x + optW / 2, optY + 22);
    ctx.fillStyle = '#c8d8c8';
    ctx.font = '13px Segoe UI, system-ui, sans-serif';
    ctx.fillText(o.sub, x + optW / 2, optY + 45);
  });

  ctx.fillStyle = '#6a8a6a';
  ctx.font = '13px Segoe UI, system-ui, sans-serif';
  ctx.fillText('← → escolher modo · Enter (ou toque) para começar · clubes fictícios', canvas.width / 2, 610);

  if (chosen >= 0) startMode(chosen);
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
  ctx.fillText('← → ↑ ↓ navegar · Enter (ou toque) confirmar · Esc voltar · adversário aleatório', canvas.width / 2, 90);

  const cols = 4;
  const cardW = 200;
  const cardH = 128;
  const gap = 20;
  const startX = (canvas.width - (cols * cardW + (cols - 1) * gap)) / 2;
  const startY = 124;

  if (consumeLeft()) selectedIndex = (selectedIndex + TEAMS.length - 1) % TEAMS.length;
  if (consumeRight()) selectedIndex = (selectedIndex + 1) % TEAMS.length;
  if (consumeUp()) selectedIndex = (selectedIndex + TEAMS.length - cols) % TEAMS.length;
  if (consumeDown()) selectedIndex = (selectedIndex + cols) % TEAMS.length;

  const t = consumeTap();
  let tapped = false;
  if (inRect(t, 20, 20, 110, 40) || isDown('Escape')) {
    screen = 'title';
    return;
  }
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(20, 20, 110, 40);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 14px Segoe UI, system-ui, sans-serif';
  ctx.fillText('← Voltar', 75, 41);

  TEAMS.forEach((team, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = startX + col * (cardW + gap);
    const y = startY + row * (cardH + gap);
    if (inRect(t, x, y, cardW, cardH)) {
      tapped = true;
      selectedIndex = i;
    }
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

  // Dificuldade
  const dW = 170;
  const dH = 46;
  const dGap = 18;
  const dX0 = (canvas.width - (DIFF_KEYS.length * dW + (DIFF_KEYS.length - 1) * dGap)) / 2;
  const dY = 470;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe066';
  ctx.font = 'bold 16px Segoe UI, system-ui, sans-serif';
  ctx.fillText('DIFICULDADE  (tecla D ou toque)', canvas.width / 2, dY - 16);
  if (consumeDifficulty()) {
    difficulty = DIFF_KEYS[(DIFF_KEYS.indexOf(difficulty) + 1) % DIFF_KEYS.length];
    try { localStorage.setItem('futba11.difficulty', difficulty); } catch { /* ignore */ }
    sfx.ui();
  }
  DIFF_KEYS.forEach((k, i) => {
    const x = dX0 + i * (dW + dGap);
    if (inRect(t, x, dY, dW, dH)) {
      difficulty = k;
      try { localStorage.setItem('futba11.difficulty', difficulty); } catch { /* ignore */ }
    }
    const on = k === difficulty;
    ctx.fillStyle = on ? 'rgba(255,224,102,0.25)' : 'rgba(0,0,0,0.35)';
    ctx.fillRect(x, dY, dW, dH);
    ctx.strokeStyle = on ? '#ffe066' : 'rgba(255,255,255,0.2)';
    ctx.lineWidth = on ? 3 : 1;
    ctx.strokeRect(x, dY, dW, dH);
    ctx.fillStyle = on ? '#ffe066' : '#e8eef7';
    ctx.font = 'bold 18px Segoe UI, system-ui, sans-serif';
    ctx.fillText(DIFFICULTIES[k].label, x + dW / 2, dY + dH / 2 + 1);
  });
  ctx.fillStyle = '#7f9f7f';
  ctx.font = '13px Segoe UI, system-ui, sans-serif';
  ctx.fillText('Na partida: H mostra os comandos · Q troca de jogador · M liga/desliga o som', canvas.width / 2, 560);

  if (consumeEnter() || tapped) {
    const home = TEAMS[selectedIndex];
    const away = pickAwayTeam(home);
    match = createMatch(home, away, difficulty);
    sfx.whistle('short');
    screen = 'match';
    setMode('match');
    ensureMatch3d();
    touch.show(useTouch);
  }
}

let dLatch = false;
function consumeDifficulty() {
  const down = isDown('KeyD');
  if (down && !dLatch) {
    dLatch = true;
    return true;
  }
  if (!down) dLatch = false;
  return false;
}

// Gancho só para testes automatizados (?debug=1)
if (new URLSearchParams(location.search).has('debug')) {
  window.__futba11 = { getMatch: () => match, getScreen: () => screen, foul: (a, b, k) => debugFoul(match, a, b, k) };
}

let last = performance.now();

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  beginInputFrame();
  setMatchActions(screen === 'match');

  if (screen === 'title') {
    setMode('menu');
    drawTitle(dt);
  } else if (screen === 'select') {
    setMode('menu');
    drawSelect();
  } else if (screen === 'match' && match) {
    setMode('match');
    if (consumeSwitch()) {
      // Q/L1 segurado durante a carga do passe = um-dois, não troca de jogador
      const charging = match.chargeAction === 'pass' || match._switchSuppress;
      match._switchSuppress = 0;
      if (!charging) manualSwitch(match);
    }
    if (consumeMuteKey()) touch.setMutedIcon(toggleMute());
    if (consumeKeyEdge('KeyV', 'v') && match3d) showToast(`Câmera: ${match3d.cycleZoom()}`);
    if (consumeKeyEdge('KeyG', 'g') && match3d) {
      const q = match3d.cycleQuality();
      showToast(`Gráficos: ${q === 'baixa' ? 'Baixa' : q === 'media' ? 'Média' : 'Alta'}`);
    }

    updateMatch(match, dt);
    playSfxQueue(match);
    setCrowd(match.phase === 'fulltime' ? 0 : 0.5);
    if (!match3d) {
      ensureMatch3d();
      clear(ctx, canvas);
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#ffe066';
      ctx.font = 'bold 22px Segoe UI, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Carregando campo 3D…', canvas.width / 2, canvas.height / 2);
    } else {
      match3d.setVisible(true);
      match3d.render(match);
      drawMatchHud(ctx, canvas, match, match.ball.x, match3d.project);
    if (toastT > 0) {
      toastT -= dt;
      ctx.save();
      ctx.font = 'bold 16px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const tw = ctx.measureText(toastText).width + 28;
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(canvas.width / 2 - tw / 2, canvas.height - 150, tw, 30);
      ctx.fillStyle = '#ffe066';
      ctx.fillText(toastText, canvas.width / 2, canvas.height - 135);
      ctx.restore();
    }
    }
    const t = consumeTap();
    if (isDown('Escape')) {
      backToTitle();
    } else if (match.phase === 'fulltime' && (consumeEnter() || t)) {
      backToTitle();
    }
    if (screen !== 'match') setCrowd(0);
  }

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
