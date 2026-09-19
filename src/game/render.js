import { PITCH } from './match.js';

function worldToScreen(x, y, canvas) {
  const topBar = 40;
  const scaleX = (canvas.width - 16) / PITCH.w;
  const scaleY = (canvas.height - topBar - 8) / PITCH.h;
  const scale = Math.min(scaleX, scaleY);
  const ox = (canvas.width - PITCH.w * scale) / 2;
  const oy = topBar + (canvas.height - topBar - PITCH.h * scale) / 2;
  return {
    x: ox + x * scale,
    y: oy + y * scale,
    scale,
  };
}

function formatClock(match) {
  const HALF_REAL_SEC = 60;
  const HALF_GAME_MIN = 45;
  const progress = match.realElapsed / HALF_REAL_SEC;
  const mins = Math.floor(progress * HALF_GAME_MIN);
  const secs = Math.floor((progress * HALF_GAME_MIN - mins) * 60);
  const base = match.half === 1 ? 0 : 45;
  const m = base + Math.min(mins, HALF_GAME_MIN);
  const s = mins >= HALF_GAME_MIN ? 0 : secs;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function clear(ctx, canvas) {
  ctx.fillStyle = '#071510';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

function drawPitch(ctx, canvas) {
  const tl = worldToScreen(0, 0, canvas);
  const s = tl.scale;
  const x = worldToScreen(0, 0, canvas).x;
  const y = worldToScreen(0, 0, canvas).y;
  const w = PITCH.w * s;
  const h = PITCH.h * s;

  const stripes = 12;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#1f7a3a' : '#1a6b33';
    ctx.fillRect(x + (w / stripes) * i, y, w / stripes + 1, h);
  }

  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = Math.max(1.5, 2 * s / 10);
  ctx.strokeRect(x, y, w, h);

  ctx.beginPath();
  ctx.moveTo(x + w / 2, y);
  ctx.lineTo(x + w / 2, y + h);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(x + w / 2, y + h / 2, 91.5 * s, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x + w / 2, y + h / 2, 3 * s, 0, Math.PI * 2);
  ctx.fillStyle = '#fff';
  ctx.fill();

  const boxW = PITCH.boxW * s;
  const boxH = PITCH.boxH * s;
  const boxY = y + (h - boxH) / 2;
  ctx.strokeRect(x, boxY, boxW, boxH);
  ctx.strokeRect(x + w - boxW, boxY, boxW, boxH);

  const sixW = PITCH.sixW * s;
  const sixH = PITCH.sixH * s;
  const sixY = y + (h - sixH) / 2;
  ctx.strokeRect(x, sixY, sixW, sixH);
  ctx.strokeRect(x + w - sixW, sixY, sixW, sixH);

  ctx.beginPath();
  ctx.arc(x + 110 * s, y + h / 2, 2.5 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x + w - 110 * s, y + h / 2, 2.5 * s, 0, Math.PI * 2);
  ctx.fill();

  const gw = PITCH.goalW * s;
  const gd = PITCH.goalD * s;
  const gy = y + (h - gw) / 2;
  ctx.fillStyle = 'rgba(220,230,240,0.25)';
  ctx.fillRect(x - gd, gy, gd, gw);
  ctx.fillRect(x + w, gy, gd, gw);
  ctx.strokeStyle = '#dfe6ee';
  ctx.lineWidth = 2;
  ctx.strokeRect(x - gd, gy, gd, gw);
  ctx.strokeRect(x + w, gy, gd, gw);
}

function drawPlayer(ctx, canvas, p, controlled) {
  const sp = worldToScreen(p.x, p.y, canvas);
  const r = p.radius * sp.scale;

  if (controlled) {
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y + r * 0.9, r * 1.35, r * 0.45, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 230, 80, 0.45)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, r + 4, 0, Math.PI * 2);
    ctx.strokeStyle = '#ffe066';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
  ctx.fillStyle = p.team.primary;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = p.team.secondary;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(sp.x, sp.y - r * 0.15, r * 0.45, 0, Math.PI * 2);
  ctx.fillStyle = p.team.accent;
  ctx.globalAlpha = 0.35;
  ctx.fill();
  ctx.globalAlpha = 1;

  if (p.isGK) {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(sp.x - r * 0.7, sp.y - r * 0.2, r * 1.4, r * 0.35);
  }
}

function drawBall(ctx, canvas, ball) {
  const sp = worldToScreen(ball.x, ball.y, canvas);
  const r = ball.r * sp.scale;
  ctx.beginPath();
  ctx.ellipse(sp.x, sp.y + r * 0.85, r * 1.1, r * 0.4, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
  ctx.fillStyle = '#f4f6f7';
  ctx.fill();
  ctx.strokeStyle = '#1a1a1a';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(sp.x - r * 0.2, sp.y - r * 0.15, r * 0.35, 0, Math.PI * 2);
  ctx.fillStyle = '#222';
  ctx.fill();
}

function drawHud(ctx, canvas, match) {
  const barH = 36;
  ctx.fillStyle = 'rgba(8, 16, 12, 0.82)';
  ctx.fillRect(0, 0, canvas.width, barH);

  const mid = canvas.width / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.font = 'bold 13px Segoe UI, system-ui, sans-serif';
  ctx.fillStyle = match.homeTeam.primary;
  ctx.fillText(match.homeTeam.short, mid - 90, barH / 2);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 18px Segoe UI, system-ui, sans-serif';
  ctx.fillText(`${match.score.home}  -  ${match.score.away}`, mid, barH / 2);
  ctx.font = 'bold 13px Segoe UI, system-ui, sans-serif';
  ctx.fillStyle = match.awayTeam.primary;
  ctx.fillText(match.awayTeam.short, mid + 90, barH / 2);

  ctx.fillStyle = '#c8d6c8';
  ctx.font = '12px Segoe UI, system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`${match.half}º T  ${formatClock(match)}`, 14, barH / 2);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#9ab89a';
  ctx.fillText(
    'WASD mover · Espaço/J passe · Shift/K chute · L sprint · L+passe lançamento',
    canvas.width - 14,
    barH / 2,
  );

  if (match.message && match.phase !== 'fulltime') {
    ctx.textAlign = 'center';
    ctx.font = 'bold 28px Segoe UI, system-ui, sans-serif';
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(canvas.width / 2 - 180, canvas.height / 2 - 28, 360, 56);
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
  clear(ctx, canvas);
  drawPitch(ctx, canvas);
  const sorted = [...match.players].sort((a, b) => a.y - b.y);
  for (const p of sorted) {
    drawPlayer(ctx, canvas, p, p.id === match.controlledId);
  }
  drawBall(ctx, canvas, match.ball);
  drawHud(ctx, canvas, match);
}
