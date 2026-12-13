/** Canvas 2D HUD overlay for the WebGL match view. */
import { PITCH } from './match.js';

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

function luminance(hex) {
  const n = (hex || '#888').replace('#', '');
  if (n.length !== 6) return 0.5;
  const r = parseInt(n.slice(0, 2), 16) / 255;
  const g = parseInt(n.slice(2, 4), 16) / 255;
  const b = parseInt(n.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const HALF_REAL_SEC = 75; // igual ao match.js (duração real de cada tempo)
const HALF_GAME_MIN = 45;

function formatClock(match) {
  const progress = match.realElapsed / HALF_REAL_SEC;
  const mins = Math.floor(progress * HALF_GAME_MIN);
  const secs = Math.floor((progress * HALF_GAME_MIN - mins) * 60);
  const base = match.half === 1 ? 0 : 45;
  const m = base + Math.min(mins, HALF_GAME_MIN);
  const s = mins >= HALF_GAME_MIN ? 0 : secs;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function periodLabel(match) {
  if (match.phase === 'halftime') return 'HT';
  if (match.phase === 'fulltime') return 'FT';
  return match.half === 1 ? '1ºT' : '2ºT';
}

function roleTag(role) {
  if (role === 'GK') return 'GOL';
  if (role === 'ST') return 'ATA';
  if (role === 'CM' || role === 'LM' || role === 'RM') return 'MEI';
  return 'DEF';
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawCrest(ctx, x, y, w, h, team) {
  ctx.fillStyle = team.primary;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  ctx.fillStyle = luminance(team.primary) > 0.55 ? '#1a1a22' : '#ffffff';
  ctx.font = `bold ${Math.floor(h * 0.42)}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(team.short.slice(0, 3), x + w / 2, y + h / 2 + 0.5);
}

/** Cartões: ícone grande quando mostrado + marcas vermelhas no placar. */
function drawCards(ctx, canvas, match) {
  const cs = match.cardShow;
  ctx.save();
  if (cs) {
    const w = 34;
    const h = 46;
    const x = canvas.width / 2 - w / 2;
    const y = canvas.height / 2 - 80;
    ctx.translate(x + w / 2, y + h / 2);
    ctx.rotate(-0.12);
    ctx.fillStyle = cs.card === 'yellow' ? '#ffd60a' : '#e63946';
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 2;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.strokeRect(-w / 2, -h / 2, w, h);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
  // vermelhos acumulados por time ao lado do placar
  const so = match.sentOff || {};
  const sides = [['home', 12 + 62 - 10], ['away', 12 + 62 * 2 + 30 - 10]];
  for (const [side, x0] of sides) {
    for (let i = 0; i < (so[side] || 0); i++) {
      ctx.fillStyle = '#e63946';
      ctx.fillRect(x0 - i * 9, 42, 7, 10);
    }
  }
  ctx.restore();
}

function drawScoreboard(ctx, canvas, match) {
  // Placar estilo Winning Eleven: faixa no canto superior esquerdo
  const x = 12;
  const y = 12;
  const h = 28;
  const nameW = 62;
  const scoreW = 30;
  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  const teams = [
    { t: match.homeTeam, s: match.score.home },
    { t: match.awayTeam, s: match.score.away },
  ];
  let cx = x;
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(x - 2, y - 2, nameW * 2 + scoreW * 2 + 4, h + 4);
  for (const { t, s: sc } of teams) {
    ctx.fillStyle = t.primary || '#335';
    ctx.fillRect(cx, y, nameW, h);
    ctx.fillStyle = luminance(t.primary || '#335') > 0.55 ? '#111' : '#fff';
    ctx.font = 'bold 15px "Segoe UI", Arial, sans-serif';
    ctx.fillText((t.short || t.name).slice(0, 3).toUpperCase(), cx + nameW / 2, y + h / 2 + 1);
    cx += nameW;
    ctx.fillStyle = '#f4f4f4';
    ctx.fillRect(cx, y, scoreW, h);
    ctx.fillStyle = '#111';
    ctx.font = 'bold 18px "Segoe UI", Arial, sans-serif';
    ctx.fillText(String(sc), cx + scoreW / 2, y + h / 2 + 1);
    cx += scoreW;
  }
  ctx.restore();
}

function drawClock(ctx, canvas, match) {
  const label = `${periodLabel(match)}  ${formatClock(match)}`;
  ctx.font = '600 14px "Segoe UI", Georgia, serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  const tw = ctx.measureText(label).width + 18;
  const x = canvas.width - 14 - tw;
  ctx.fillStyle = 'rgba(12, 16, 22, 0.72)';
  roundRect(ctx, x, 12, tw, 26, 3);
  ctx.fill();
  ctx.fillStyle = '#f4f6f8';
  ctx.fillText(label, canvas.width - 22, 25);
}

function drawRadar(ctx, canvas, match, camX = PITCH.w / 2) {
  const rw = 230;
  const rh = 74;
  const rx = (canvas.width - rw) / 2;
  const ry = canvas.height - rh - 12;
  ctx.fillStyle = 'rgba(220, 228, 236, 0.22)';
  roundRect(ctx, rx, ry, rw, rh, 4);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.stroke();
  const pad = 7;
  const ix = rx + pad;
  const iy = ry + pad;
  const iw = rw - pad * 2;
  const ih = rh - pad * 2;
  ctx.strokeStyle = 'rgba(255,255,255,0.4)';
  ctx.strokeRect(ix, iy, iw, ih);
  ctx.beginPath();
  ctx.moveTo(ix + iw / 2, iy);
  ctx.lineTo(ix + iw / 2, iy + ih);
  ctx.stroke();
  const half = 280;
  const fovX0 = clamp((camX - half) / PITCH.w, 0, 1);
  const fovX1 = clamp((camX + half) / PITCH.w, 0, 1);
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.strokeRect(ix + fovX0 * iw, iy + 1, Math.max(4, (fovX1 - fovX0) * iw), ih - 2);
  const toRadar = (wx, wy) => ({
    x: ix + (wx / PITCH.w) * iw,
    y: iy + (wy / PITCH.h) * ih,
  });
  for (const p of match.players) {
    const pos = toRadar(p.x, p.y);
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, 2.3, 0, Math.PI * 2);
    ctx.fillStyle = p.teamSide === 'home' ? match.homeTeam.primary : match.awayTeam.primary;
    ctx.fill();
  }
  const b = toRadar(match.ball.x, match.ball.y);
  ctx.beginPath();
  ctx.arc(b.x, b.y, 2.6, 0, Math.PI * 2);
  ctx.fillStyle = '#5ec8ff';
  ctx.fill();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 0.8;
  ctx.stroke();
}

function drawPlayerBar(ctx, canvas, player, power, side, opts = {}) {
  const { chargeAction = null, emphasizeShoot = false, contextLabel = null } = opts;
  const shootMode = emphasizeShoot && chargeAction === 'shoot';
  const name = player?.name || '—';
  const tag = player ? roleTag(player.role) : '—';
  const teamColor = player?.team?.primary || '#666';
  const barW = shootMode ? 210 : 178;
  const barH = shootMode ? 48 : 40;
  const margin = 14;
  const x = side === 'left' ? margin : canvas.width - margin - barW;
  const y = canvas.height - barH - 14;
  ctx.fillStyle = shootMode ? 'rgba(35, 22, 12, 0.9)' : 'rgba(10, 14, 20, 0.78)';
  roundRect(ctx, x, y, barW, barH, 3);
  ctx.fill();
  if (shootMode) {
    ctx.strokeStyle = '#ffe066';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  const tagW = 26;
  const tagH = 16;
  const tagX = side === 'left' ? x + 6 : x + barW - 6 - tagW;
  const tagY = y + 6;
  ctx.fillStyle = teamColor;
  ctx.fillRect(tagX, tagY, tagW, tagH);
  ctx.fillStyle = luminance(teamColor) > 0.55 ? '#111' : '#fff';
  ctx.font = 'bold 9px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(tag, tagX + tagW / 2, tagY + tagH / 2 + 0.5);

  ctx.textAlign = side === 'left' ? 'left' : 'right';
  const nx = side === 'left' ? tagX + tagW + 6 : tagX - 6;
  if (contextLabel) {
    ctx.fillStyle = contextLabel === 'ATAQUE' ? '#6dff9a' : '#ff9a8a';
    ctx.font = 'bold 8px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(contextLabel, nx, y + 8);
  }
  ctx.fillStyle = '#f0f3f6';
  ctx.font = '600 12px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(name, nx, y + (contextLabel ? 22 : 14));

  const meterX = x + 6;
  const meterY = y + barH - (shootMode ? 14 : 10);
  const meterW = barW - 12;
  const meterH = shootMode ? 7 : 4;
  if (shootMode) {
    ctx.fillStyle = '#ffe066';
    ctx.font = 'bold 9px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('CHUTE · segura K', meterX, meterY - 5);
  } else if (opts.headerReady) {
    ctx.fillStyle = '#7ec8ff';
    ctx.font = 'bold 9px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = side === 'left' ? 'left' : 'right';
    ctx.fillText('CABEÇA · K', nx, meterY - 5);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(meterX, meterY, meterW, meterH);
  const fill = clamp(power, 0, 1);
  if (fill > 0) {
    const grad = ctx.createLinearGradient(meterX, 0, meterX + meterW, 0);
    if (shootMode || chargeAction === 'shoot') {
      grad.addColorStop(0, '#f5e64a');
      grad.addColorStop(0.55, '#f0a020');
      grad.addColorStop(1, '#e74c3c');
    } else {
      grad.addColorStop(0, '#e88a9a');
      grad.addColorStop(1, '#c0392b');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(meterX, meterY, meterW * fill, meterH);
  }
}

function controlStripAlpha(match) {
  if (match.helpPinned) return 1;
  const play = match.playAccum || 0;
  const boostUntil = match.hintBoostUntil || 0;
  if (play < boostUntil) return 1;
  if (play < 8) return 1;
  if (play < 12) return clamp(1 - (play - 8) / 4, 0.2, 1);
  return 0.2;
}

function drawControlStrip(ctx, canvas, match) {
  const alpha = controlStripAlpha(match);
  if (alpha < 0.05 && !match.helpPinned) return;
  const ctxMode = match.controlContext || 'attack';
  const h = 26;
  const y = 44;
  const w = 600;
  const x = canvas.width / 2 - w / 2;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(8, 12, 18, 0.7)';
  roundRect(ctx, x, y, w, h, 3);
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = ctxMode === 'attack' ? '#6dff9a' : '#ff9a8a';
  ctx.font = 'bold 10px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(ctxMode === 'attack' ? 'ATAQUE' : 'DEFESA', x + 10, y + h / 2);
  ctx.fillStyle = '#e8eef7';
  ctx.font = '11px "Segoe UI", system-ui, sans-serif';
  if (ctxMode === 'attack') {
    ctx.fillText('A passe · S profundidade · D chute (segurar) · W lançamento · Shift corrida', x + 70, y + h / 2);
  } else {
    ctx.fillText('A pressão/desarme (segurar) · S 2º marcador · E carrinho · Shift corrida', x + 70, y + h / 2);
  }
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(200,210,220,0.65)';
  ctx.font = '10px "Segoe UI", system-ui, sans-serif';
  if (!match.helpPinned) ctx.fillText('H comandos', x + w - 10, y + h / 2);
  ctx.restore();
}

/** Painel de comandos estilo Winning Eleven (tecla H). */
export const CONTROLS_ROWS = [
  ['Mover', 'Setas', 'Analógico / direcional', 'Alavanca'],
  ['Passe curto', 'A (ou L)', 'X / A', 'PASSE'],
  ['Passe em profundidade', 'S · Shift+S = alto', 'Triângulo / Y', 'PROF.'],
  ['Chute (segurar = força)', 'D (ou K)', 'Quadrado / X', 'CHUTE'],
  ['Lançamento / cruzamento', 'W (ou O)', 'Círculo / B', 'CRUZ.'],
  ['Corrida', 'Shift (ou P)', 'R1 / RB', 'CORRE'],
  ['Drible curto / domínio', 'C ou Espaço', 'R2 / RT', 'DOMÍN.'],
  ['Trocar jogador', 'Q (ou J)', 'L1 / LB', 'TROCA'],
  ['Um-dois (tabela)', 'Q durante o passe', 'L1 durante o passe', 'TROCA durante o passe'],
  ['Pressão / desarme', 'A (segurar = perseguir)', 'X / A', 'PASSE'],
  ['Chamar 2º marcador', 'S (segurar)', 'Triângulo / Y', 'PROF.'],
  ['Carrinho', 'E (ou ;)', 'Círculo / B', 'CARR.'],
  ['Cabeceio / voleio', 'D quando a bola vem alta', 'Quadrado / X', 'CHUTE'],
  ['Zoom da câmera / gráficos', 'V / G', '—', '—'],
];

function drawControlsOverlay(ctx, canvas, match) {
  if (!match.helpPinned) return;
  const w = 720;
  const rowH = 24;
  const h = 64 + CONTROLS_ROWS.length * rowH + 30;
  const x = (canvas.width - w) / 2;
  const y = (canvas.height - h) / 2;
  ctx.save();
  ctx.fillStyle = 'rgba(6, 14, 10, 0.9)';
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = '#ffe066';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe066';
  ctx.font = 'bold 22px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('COMANDOS', canvas.width / 2, y + 26);
  const cols = [x + 18, x + 250, x + 440, x + 590];
  ctx.font = 'bold 13px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#9fd3ff';
  ctx.textAlign = 'left';
  ['AÇÃO', 'TECLADO', 'CONTROLE', 'TOQUE'].forEach((t, i) => ctx.fillText(t, cols[i], y + 52));
  ctx.font = '13px "Segoe UI", system-ui, sans-serif';
  CONTROLS_ROWS.forEach((r, i) => {
    const ry = y + 64 + i * rowH + rowH / 2;
    if (i % 2 === 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.fillRect(x + 10, ry - rowH / 2, w - 20, rowH);
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillText(r[0], cols[0], ry);
    ctx.fillStyle = '#d8e6d8';
    ctx.fillText(r[1], cols[1], ry);
    ctx.fillText(r[2], cols[2], ry);
    ctx.fillText(r[3], cols[3], ry);
  }
  );
  ctx.textAlign = 'center';
  ctx.fillStyle = '#9ab89a';
  ctx.font = '12px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('H fecha · M som · V câmera (zoom) · G qualidade gráfica · Esc menu', canvas.width / 2, y + h - 16);
  ctx.restore();
}

function nearestOpponent(match, player) {
  if (!player) return null;
  let best = null;
  let bestD = Infinity;
  for (const p of match.players) {
    if (p.teamSide === player.teamSide) continue;
    const d = Math.hypot(p.x - player.x, p.y - player.y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

/** Screen-space CHUTE bar near bottom-center when charging shoot. */
function drawShootPowerBanner(ctx, canvas, match) {
  if (match.chargeAction !== 'shoot') return;
  const power = match.chargePower || 0;
  if (power <= 0) return;
  const barW = 160;
  const barH = 14;
  const x = canvas.width / 2 - barW / 2;
  const y = canvas.height / 2 + 120;
  ctx.fillStyle = 'rgba(10,10,14,0.75)';
  roundRect(ctx, x - 8, y - 22, barW + 16, 40, 4);
  ctx.fill();
  ctx.fillStyle = '#ffe066';
  ctx.font = 'bold 12px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('CHUTE · segura K', canvas.width / 2, y - 8);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(x, y, barW, barH);
  const grad = ctx.createLinearGradient(x, 0, x + barW, 0);
  grad.addColorStop(0, '#f5e64a');
  grad.addColorStop(0.55, '#f0a020');
  grad.addColorStop(1, '#e74c3c');
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, barW * clamp(power, 0, 1), barH);
  ctx.strokeStyle = '#ffe066';
  ctx.strokeRect(x, y, barW, barH);
}

/** Cue when airborne ball is headable with K. */
function drawHeaderCue(ctx, canvas, match) {
  if (!match.headerReady) return;
  const label = 'CABEÇA · K';
  ctx.font = 'bold 14px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const tw = ctx.measureText(label).width + 28;
  const x = canvas.width / 2 - tw / 2;
  const y = canvas.height / 2 + 88;
  ctx.fillStyle = 'rgba(20, 40, 70, 0.82)';
  roundRect(ctx, x, y - 14, tw, 28, 4);
  ctx.fill();
  ctx.strokeStyle = '#7ec8ff';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#b8e4ff';
  ctx.fillText(label, canvas.width / 2, y);
}

export function clearHud(ctx, canvas) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
}

function drawGoalBanner(ctx, canvas, match) {
  const side = match.goalSide || 'home';
  const team = side === 'home' ? match.homeTeam : match.awayTeam;
  const mine = side === 'home';
  const t = match.replayT || 0;
  const replay = match.replay && match.replay.length >= 2 && t <= 1.7;
  const pop = Math.min(1, t * 4);
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const cx = canvas.width / 2;
  const cy = replay ? canvas.height * 0.2 : canvas.height / 2;
  ctx.translate(cx, cy);
  ctx.scale(0.6 + 0.4 * pop, 0.6 + 0.4 * pop);
  const title = mine ? 'GOOOOL!' : 'GOL DO ADVERSÁRIO';
  ctx.font = `bold ${mine ? 64 : 40}px "Segoe UI", system-ui, sans-serif`;
  const w = Math.max(ctx.measureText(title).width + 80, 380);
  ctx.fillStyle = 'rgba(0,0,0,0.62)';
  roundRect(ctx, -w / 2, -58, w, 116, 14);
  ctx.fill();
  ctx.strokeStyle = mine ? '#ffe066' : '#ff8a7a';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = mine ? '#ffe066' : '#ffb0a4';
  ctx.fillText(title, 0, -18);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px "Segoe UI", system-ui, sans-serif';
  const scorer = match.scorer && match.scorer.teamSide === side ? match.scorer.name : null;
  const line = `${team.name}  ·  ${match.score.home} x ${match.score.away}${scorer ? `  ·  ⚽ ${scorer}` : ''}`;
  ctx.fillText(line, 0, 28);
  ctx.restore();
  if (replay) {
    ctx.fillStyle = 'rgba(200,0,0,0.75)';
    roundRect(ctx, canvas.width - 150, 52, 132, 28, 6);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 15px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('● REPLAY', canvas.width - 84, 66);
  }
}

/** Nome + barra de força logo abaixo do jogador controlado (estilo WE). */
function drawPlayerTag(ctx, canvas, match, project) {
  if (!project || match.phase === 'fulltime') return;
  const p = match.players.find((q) => q.id === match.controlledId);
  if (!p) return;
  const pt = project(p.x, 0, p.y);
  if (!pt.visible) return;
  const sx = (canvas.width / (canvas.clientWidth || canvas.width)) || 1;
  const x = pt.x * sx;
  const y = pt.y * sx + 14;
  const label = `${p.number ? p.number + ' ' : ''}${p.name || ''}`;
  ctx.save();
  ctx.font = 'bold 12px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const w = Math.max(56, ctx.measureText(label).width + 14);
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  roundRect(ctx, x - w / 2, y - 8, w, 16, 3);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillText(label, x, y);
  const stam = clamp(p.stamina ?? 1, 0, 1);
  const gw = w;
  const gy = y + 10;
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(x - gw / 2 - 1, gy - 1, gw + 2, 6);
  ctx.fillStyle = stam > 0.5 ? '#4cd964' : stam > 0.35 ? '#ffcc00' : '#ff3b30';
  ctx.fillRect(x - gw / 2, gy, gw * stam, 4);
  const power = match.chargePower || 0;
  if (power > 0 && match.ball.owner === p) {
    const py = gy + 7;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(x - gw / 2 - 1, py - 1, gw + 2, 8);
    const grad = ctx.createLinearGradient(x - gw / 2, 0, x + gw / 2, 0);
    grad.addColorStop(0, '#f5e64a');
    grad.addColorStop(0.6, '#f0a020');
    grad.addColorStop(1, '#e74c3c');
    ctx.fillStyle = grad;
    ctx.fillRect(x - gw / 2, py, gw * clamp(power, 0, 1), 6);
  }
  ctx.restore();
}

export function drawMatchHud(ctx, canvas, match, camX, project) {
  clearHud(ctx, canvas);
  drawScoreboard(ctx, canvas, match);
  drawCards(ctx, canvas, match);
  drawClock(ctx, canvas, match);
  if (match.difficulty) {
    const labels = { facil: 'Fácil', normal: 'Normal', dificil: 'Difícil' };
    ctx.font = '11px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillText(labels[match.difficulty] || '', canvas.width - 16, 50);
  }
  drawControlStrip(ctx, canvas, match);
  drawRadar(ctx, canvas, match, camX ?? match.ball.x);
  drawPlayerTag(ctx, canvas, match, project);

  const controlled = match.players.find((p) => p.id === match.controlledId);
  const opp = nearestOpponent(match, controlled);
  const power = match.chargePower || 0;
  const action = match.chargeAction;
  const ctxLabel = match.controlContext === 'defense' ? 'DEFESA' : 'ATAQUE';

  drawPlayerBar(ctx, canvas, controlled, power, 'left', {
    contextLabel: ctxLabel,
    chargeAction: action,
    emphasizeShoot: action === 'shoot',
    headerReady: !!match.headerReady,
  });
  drawPlayerBar(ctx, canvas, opp, 0, 'right', {});
  drawShootPowerBanner(ctx, canvas, match);
  drawHeaderCue(ctx, canvas, match);
  drawControlsOverlay(ctx, canvas, match);

  if (match.phase === 'goal') {
    drawGoalBanner(ctx, canvas, match);
  } else if (match.message && match.phase !== 'fulltime') {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 26px "Segoe UI", system-ui, sans-serif';
    const tw = ctx.measureText(match.message).width + 48;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(canvas.width / 2 - tw / 2, canvas.height / 2 - 28, tw, 56);
    ctx.fillStyle = '#ffe066';
    ctx.fillText(match.message, canvas.width / 2, canvas.height / 2);
  }

  if (match.phase === 'fulltime') {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 36px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('FIM DE JOGO', canvas.width / 2, canvas.height / 2 - 40);
    ctx.font = 'bold 22px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(
      `${match.homeTeam.name}  ${match.score.home}  x  ${match.score.away}  ${match.awayTeam.name}`,
      canvas.width / 2,
      canvas.height / 2 + 10,
    );
    let result = 'Empate';
    if (match.score.home > match.score.away) result = 'Vitória!';
    else if (match.score.home < match.score.away) result = 'Derrota';
    ctx.fillStyle = '#ffe066';
    ctx.font = '20px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(result, canvas.width / 2, canvas.height / 2 + 50);
    ctx.fillStyle = '#c8d6c8';
    ctx.font = '16px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('Enter (ou toque) para voltar ao menu', canvas.width / 2, canvas.height / 2 + 90);
  }
}
