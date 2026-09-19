import { PITCH } from './match.js';

/** Smooth camera state (mutated each frame). */
const cam = { x: PITCH.w / 2 };

const HALF_REAL_SEC = 60;
const HALF_GAME_MIN = 45;

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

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
  return match.half === 1 ? '1H' : '2H';
}

/**
 * Broadcast / tele side-on camera: elevated from near sideline,
 * slight 3/4 depth (near larger, far smaller). Tracks ball on X.
 */
function updateCamera(match, canvas) {
  const target = match.ball.x;
  cam.x += (target - cam.x) * 0.08;
  // Visible world half-width at mid-depth — wide enough for several players
  const halfView = 310;
  cam.x = clamp(cam.x, halfView * 0.85, PITCH.w - halfView * 0.85);
  cam.halfView = halfView;
  cam.canvas = canvas;
}

/**
 * World (x along pitch length, y across width) → screen.
 * y=0 far sideline (top, smaller), y=PITCH.h near sideline (bottom, larger).
 */
function worldToScreen(wx, wy) {
  const canvas = cam.canvas;
  const depthT = clamp(wy / PITCH.h, -0.05, 1.05);
  // Perspective scale: far ~0.72, near ~1.18
  const persp = 0.72 + 0.46 * depthT;
  const baseZoom = canvas.width / (cam.halfView * 2);
  const zoom = baseZoom * persp;

  const sx = canvas.width / 2 + (wx - cam.x) * zoom;

  const topMargin = 52;
  const bottomMargin = 108;
  const usableH = canvas.height - topMargin - bottomMargin;
  // Mild foreshortening so far band sits higher / tighter
  const sy = topMargin + Math.pow(clamp(depthT, 0, 1), 0.88) * usableH;

  return { x: sx, y: sy, scale: zoom, depthT, persp };
}

export function clear(ctx, canvas) {
  ctx.fillStyle = '#0a1520';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

function drawStadiumBg(ctx, canvas) {
  // Dark stands / sky above far sideline
  const g = ctx.createLinearGradient(0, 0, 0, canvas.height);
  g.addColorStop(0, '#1a2433');
  g.addColorStop(0.35, '#152018');
  g.addColorStop(1, '#0c1810');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Simple crowd band near top
  ctx.fillStyle = 'rgba(40, 50, 70, 0.55)';
  ctx.fillRect(0, 0, canvas.width, 48);
  ctx.fillStyle = 'rgba(60, 70, 90, 0.25)';
  for (let i = 0; i < 40; i++) {
    const x = (i / 40) * canvas.width + ((i * 17) % 13);
    ctx.fillRect(x, 8 + (i % 5), 3, 6 + (i % 4));
  }
}

function projectPoly(points) {
  return points.map(([x, y]) => worldToScreen(x, y));
}

function strokePoly(ctx, screenPts, close = true) {
  if (screenPts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(screenPts[0].x, screenPts[0].y);
  for (let i = 1; i < screenPts.length; i++) {
    ctx.lineTo(screenPts[i].x, screenPts[i].y);
  }
  if (close) ctx.closePath();
  ctx.stroke();
}

function fillPoly(ctx, screenPts) {
  if (screenPts.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(screenPts[0].x, screenPts[0].y);
  for (let i = 1; i < screenPts.length; i++) {
    ctx.lineTo(screenPts[i].x, screenPts[i].y);
  }
  ctx.closePath();
  ctx.fill();
}

function drawPitch(ctx) {
  const stripes = 14;
  const stripeW = PITCH.w / stripes;

  // Grass stripes as perspective quads (bands along pitch length)
  for (let i = 0; i < stripes; i++) {
    const x0 = i * stripeW;
    const x1 = (i + 1) * stripeW;
    const pts = projectPoly([
      [x0, 0],
      [x1, 0],
      [x1, PITCH.h],
      [x0, PITCH.h],
    ]);
    ctx.fillStyle = i % 2 === 0 ? '#2d9a4a' : '#268a40';
    fillPoly(ctx, pts);
  }

  // Outer touchline / goal lines
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 1.5;
  strokePoly(
    ctx,
    projectPoly([
      [0, 0],
      [PITCH.w, 0],
      [PITCH.w, PITCH.h],
      [0, PITCH.h],
    ]),
  );

  // Halfway line
  strokePoly(ctx, projectPoly([
    [PITCH.w / 2, 0],
    [PITCH.w / 2, PITCH.h],
  ]), false);

  // Center circle
  drawEllipseMark(ctx, PITCH.w / 2, PITCH.h / 2, 91.5, 91.5);
  // Center spot
  const c = worldToScreen(PITCH.w / 2, PITCH.h / 2);
  ctx.beginPath();
  ctx.arc(c.x, c.y, Math.max(2, 2.5 * c.scale * 0.15), 0, Math.PI * 2);
  ctx.fillStyle = '#fff';
  ctx.fill();

  // Penalty boxes
  const boxY0 = (PITCH.h - PITCH.boxH) / 2;
  const boxY1 = boxY0 + PITCH.boxH;
  strokePoly(
    ctx,
    projectPoly([
      [0, boxY0],
      [PITCH.boxW, boxY0],
      [PITCH.boxW, boxY1],
      [0, boxY1],
    ]),
  );
  strokePoly(
    ctx,
    projectPoly([
      [PITCH.w, boxY0],
      [PITCH.w - PITCH.boxW, boxY0],
      [PITCH.w - PITCH.boxW, boxY1],
      [PITCH.w, boxY1],
    ]),
  );

  // Six-yard boxes
  const sixY0 = (PITCH.h - PITCH.sixH) / 2;
  const sixY1 = sixY0 + PITCH.sixH;
  strokePoly(
    ctx,
    projectPoly([
      [0, sixY0],
      [PITCH.sixW, sixY0],
      [PITCH.sixW, sixY1],
      [0, sixY1],
    ]),
  );
  strokePoly(
    ctx,
    projectPoly([
      [PITCH.w, sixY0],
      [PITCH.w - PITCH.sixW, sixY0],
      [PITCH.w - PITCH.sixW, sixY1],
      [PITCH.w, sixY1],
    ]),
  );

  // Penalty spots
  for (const px of [110, PITCH.w - 110]) {
    const s = worldToScreen(px, PITCH.h / 2);
    ctx.beginPath();
    ctx.arc(s.x, s.y, Math.max(1.5, 2 * s.scale * 0.12), 0, Math.PI * 2);
    ctx.fillStyle = '#fff';
    ctx.fill();
  }

  // Goals (nets behind goal line)
  drawGoal(ctx, 0, -1);
  drawGoal(ctx, PITCH.w, 1);
}

function drawEllipseMark(ctx, cx, cy, rx, ry) {
  const steps = 48;
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const p = worldToScreen(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function drawGoal(ctx, goalX, dir) {
  const gy0 = PITCH.h / 2 - PITCH.goalW / 2;
  const gy1 = PITCH.h / 2 + PITCH.goalW / 2;
  const depth = PITCH.goalD;
  const backX = goalX + dir * depth;

  const posts = projectPoly([
    [goalX, gy0],
    [backX, gy0],
    [backX, gy1],
    [goalX, gy1],
  ]);
  ctx.fillStyle = 'rgba(200, 210, 220, 0.22)';
  fillPoly(ctx, posts);
  ctx.strokeStyle = '#dfe6ee';
  ctx.lineWidth = 2;
  strokePoly(ctx, posts);
}

function drawPlayer(ctx, p, controlled) {
  const sp = worldToScreen(p.x, p.y);
  const r = Math.max(5, p.radius * sp.scale * 0.55);
  const flat = (p.sliding > 0 || p.down > 0);

  // Soft ground shadow (ellipse, foreshortened)
  ctx.beginPath();
  ctx.ellipse(sp.x, sp.y + r * 0.85, r * (flat ? 1.45 : 1.1), r * 0.32, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fill();

  // Low-poly PS1-ish body: stacked ellipses / capsule
  const bodyH = r * (flat ? 0.7 : 1.55);
  const bodyY = sp.y - r * (flat ? 0.05 : 0.15);

  // Legs hint
  ctx.fillStyle = '#1a1a1a';
  ctx.fillRect(sp.x - r * 0.45, sp.y + r * 0.15, r * 0.35, r * 0.55);
  ctx.fillRect(sp.x + r * 0.1, sp.y + r * 0.15, r * 0.35, r * 0.55);

  // Torso
  ctx.beginPath();
  ctx.ellipse(sp.x, bodyY, r * 0.85, bodyH * 0.42, 0, 0, Math.PI * 2);
  ctx.fillStyle = p.team.primary;
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = p.team.secondary;
  ctx.stroke();

  // Kit stripe accent
  ctx.fillStyle = p.team.accent;
  ctx.globalAlpha = 0.4;
  ctx.fillRect(sp.x - r * 0.2, bodyY - bodyH * 0.25, r * 0.4, bodyH * 0.5);
  ctx.globalAlpha = 1;

  // Head
  ctx.beginPath();
  ctx.arc(sp.x, bodyY - bodyH * 0.55, r * 0.48, 0, Math.PI * 2);
  ctx.fillStyle = '#e8c4a0';
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 1;
  ctx.stroke();

  if (p.isGK) {
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.fillRect(sp.x - r * 0.55, bodyY - r * 0.15, r * 1.1, r * 0.28);
  }

  // Classic WE cyan downward triangle over controlled player
  if (controlled) {
    const ax = sp.x;
    const ay = bodyY - bodyH * 0.55 - r * 1.35;
    const bob = Math.sin(performance.now() / 180) * 2;
    ctx.beginPath();
    ctx.moveTo(ax, ay + 10 + bob);
    ctx.lineTo(ax - 7, ay - 2 + bob);
    ctx.lineTo(ax + 7, ay - 2 + bob);
    ctx.closePath();
    ctx.fillStyle = '#3de8ff';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

function drawBall(ctx, ball) {
  const sp = worldToScreen(ball.x, ball.y);
  const r = Math.max(3, ball.r * sp.scale * 0.55);

  ctx.beginPath();
  ctx.ellipse(sp.x, sp.y + r * 0.9, r * 1.15, r * 0.35, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
  ctx.fillStyle = '#f4f6f7';
  ctx.fill();
  ctx.strokeStyle = '#222';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(sp.x - r * 0.25, sp.y - r * 0.2, r * 0.35, 0, Math.PI * 2);
  ctx.fillStyle = '#1a1a1a';
  ctx.fill();
}

function drawCrest(ctx, x, y, w, h, team) {
  ctx.fillStyle = team.primary;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = team.secondary;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x, y, w, h);
  ctx.fillStyle = team.accent;
  ctx.font = `bold ${Math.floor(h * 0.45)}px Segoe UI, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(team.short.slice(0, 3), x + w / 2, y + h / 2);
}

function drawScoreboard(ctx, canvas, match) {
  const x = 12;
  const y = 10;
  const h = 28;
  const crestW = 34;
  const scoreW = 56;
  const w = crestW * 2 + scoreW + 8;

  ctx.fillStyle = 'rgba(20, 24, 30, 0.82)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, w, h);

  drawCrest(ctx, x + 2, y + 2, crestW, h - 4, match.homeTeam);
  drawCrest(ctx, x + crestW + scoreW + 4, y + 2, crestW, h - 4, match.awayTeam);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 16px Segoe UI, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    `${match.score.home} - ${match.score.away}`,
    x + crestW + 4 + scoreW / 2,
    y + h / 2,
  );
}

function drawClock(ctx, canvas, match) {
  const label = `${periodLabel(match)}  ${formatClock(match)}`;
  ctx.font = 'bold 15px Segoe UI, Consolas, monospace';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  // Soft shadow for readability
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillText(label, canvas.width - 13, 25);
  ctx.fillStyle = '#f0f4f8';
  ctx.fillText(label, canvas.width - 14, 24);
}

function drawRadar(ctx, canvas, match) {
  const rw = 220;
  const rh = 72;
  const rx = (canvas.width - rw) / 2;
  const ry = canvas.height - rh - 10;

  ctx.fillStyle = 'rgba(40, 48, 55, 0.72)';
  ctx.fillRect(rx, ry, rw, rh);
  ctx.strokeStyle = 'rgba(200, 210, 220, 0.45)';
  ctx.lineWidth = 1;
  ctx.strokeRect(rx, ry, rw, rh);

  // Pitch outline inside radar
  const pad = 6;
  const ix = rx + pad;
  const iy = ry + pad;
  const iw = rw - pad * 2;
  const ih = rh - pad * 2;
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.strokeRect(ix, iy, iw, ih);
  ctx.beginPath();
  ctx.moveTo(ix + iw / 2, iy);
  ctx.lineTo(ix + iw / 2, iy + ih);
  ctx.stroke();

  const toRadar = (wx, wy) => ({
    x: ix + (wx / PITCH.w) * iw,
    y: iy + (wy / PITCH.h) * ih,
  });

  for (const p of match.players) {
    const pos = toRadar(p.x, p.y);
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, 2.4, 0, Math.PI * 2);
    ctx.fillStyle = p.teamSide === 'home' ? match.homeTeam.primary : match.awayTeam.primary;
    ctx.fill();
  }

  const b = toRadar(match.ball.x, match.ball.y);
  ctx.beginPath();
  ctx.arc(b.x, b.y, 2.8, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#111';
  ctx.lineWidth = 0.8;
  ctx.stroke();
}

function drawPlayerBar(ctx, canvas, name, power, side) {
  const barW = 168;
  const barH = 36;
  const margin = 14;
  const x = side === 'left' ? margin : canvas.width - margin - barW;
  const y = canvas.height - barH - 14;

  ctx.fillStyle = 'rgba(12, 14, 18, 0.78)';
  ctx.fillRect(x, y, barW, barH);

  ctx.fillStyle = '#e8eef4';
  ctx.font = 'bold 12px Segoe UI, system-ui, sans-serif';
  ctx.textAlign = side === 'left' ? 'left' : 'right';
  ctx.textBaseline = 'middle';
  const tx = side === 'left' ? x + 8 : x + barW - 8;
  ctx.fillText(name || '—', tx, y + 13);

  // Thin power meter
  const meterX = x + 8;
  const meterY = y + 24;
  const meterW = barW - 16;
  const meterH = 4;
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  ctx.fillRect(meterX, meterY, meterW, meterH);
  const fill = clamp(power, 0, 1);
  if (fill > 0) {
    const grad = ctx.createLinearGradient(meterX, 0, meterX + meterW, 0);
    grad.addColorStop(0, '#3dcf5a');
    grad.addColorStop(0.7, '#e8d44a');
    grad.addColorStop(1, '#e74c3c');
    ctx.fillStyle = grad;
    ctx.fillRect(meterX, meterY, meterW * fill, meterH);
  }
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

function drawHud(ctx, canvas, match) {
  drawScoreboard(ctx, canvas, match);
  drawClock(ctx, canvas, match);
  drawRadar(ctx, canvas, match);

  const controlled = match.players.find((p) => p.id === match.controlledId);
  const opp = nearestOpponent(match, controlled);

  const power = match.chargePower || 0;
  drawPlayerBar(ctx, canvas, controlled?.name || 'Jogador', power, 'left');
  drawPlayerBar(ctx, canvas, opp?.name || '—', 0, 'right');

  if (match.message && match.phase !== 'fulltime') {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 26px Segoe UI, system-ui, sans-serif';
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
    ctx.font = 'bold 36px Segoe UI, system-ui, sans-serif';
    ctx.fillText('FIM DE JOGO', canvas.width / 2, canvas.height / 2 - 40);
    ctx.font = 'bold 22px Segoe UI, system-ui, sans-serif';
    ctx.fillText(
      `${match.homeTeam.name}  ${match.score.home}  x  ${match.score.away}  ${match.awayTeam.name}`,
      canvas.width / 2,
      canvas.height / 2 + 10,
    );
    let result = 'Empate';
    if (match.score.home > match.score.away) result = 'Vitória!';
    else if (match.score.home < match.score.away) result = 'Derrota';
    ctx.fillStyle = '#ffe066';
    ctx.font = '20px Segoe UI, system-ui, sans-serif';
    ctx.fillText(result, canvas.width / 2, canvas.height / 2 + 50);
    ctx.fillStyle = '#c8d6c8';
    ctx.font = '16px Segoe UI, system-ui, sans-serif';
    ctx.fillText('Pressione Enter para voltar ao título', canvas.width / 2, canvas.height / 2 + 90);
  }
}

export function renderMatch(ctx, canvas, match) {
  updateCamera(match, canvas);
  drawStadiumBg(ctx, canvas);
  drawPitch(ctx);

  // Draw far → near so nearer players occlude
  const sorted = [...match.players].sort((a, b) => a.y - b.y);
  for (const p of sorted) {
    drawPlayer(ctx, p, p.id === match.controlledId);
  }
  drawBall(ctx, match.ball);
  drawHud(ctx, canvas, match);
}
