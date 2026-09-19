import { PITCH } from './match.js';

/** Smooth camera state. */
const cam = { x: PITCH.w / 2, halfView: 310 };

const HALF_REAL_SEC = 60;
const HALF_GAME_MIN = 45;

/** Light direction (screen-space bias for shadows / shading). */
const LIGHT = { dx: 0.55, dy: 0.75 }; // shadow stretches bottom-right

let grassPattern = null;
let grassCanvas = null;
let rainDrops = null;
let rainT = 0;

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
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
  return match.half === 1 ? '1st' : '2nd';
}

function roleTag(role) {
  if (role === 'GK') return 'GK';
  if (role === 'ST') return 'FW';
  if (role === 'CM' || role === 'LM' || role === 'RM') return 'MF';
  return 'DF';
}

function shadeHex(hex, amount) {
  const n = (hex || '#888888').replace('#', '');
  if (n.length !== 6) return hex;
  const r = clamp(parseInt(n.slice(0, 2), 16) + amount, 0, 255);
  const g = clamp(parseInt(n.slice(2, 4), 16) + amount, 0, 255);
  const b = clamp(parseInt(n.slice(4, 6), 16) + amount, 0, 255);
  return `rgb(${r},${g},${b})`;
}

function luminance(hex) {
  const n = (hex || '#888').replace('#', '');
  if (n.length !== 6) return 0.5;
  const r = parseInt(n.slice(0, 2), 16) / 255;
  const g = parseInt(n.slice(2, 4), 16) / 255;
  const b = parseInt(n.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function kitColors(team, isGK) {
  if (isGK) {
    return { shirt: '#e67e22', shorts: '#1a2330', socks: '#e67e22', skin: '#d4a574' };
  }
  const shirt = team.primary;
  const shorts =
    luminance(team.secondary) > 0.55
      ? team.secondary
      : luminance(shirt) > 0.55
        ? '#1a1a28'
        : '#eef1f4';
  return { shirt, shorts, socks: shirt, skin: '#d4a574' };
}

/** Build a reusable grainy grass tile (once). */
function ensureGrassPattern() {
  if (grassPattern) return grassPattern;
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  // Base green
  g.fillStyle = '#2f8f45';
  g.fillRect(0, 0, size, size);
  // Blade / noise grain
  const img = g.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = ((Math.random() * 48) | 0) - 24;
    d[i] = clamp(d[i] + n * 0.4, 20, 80);
    d[i + 1] = clamp(d[i + 1] + n, 60, 180);
    d[i + 2] = clamp(d[i + 2] + n * 0.35, 20, 70);
  }
  // Fine vertical fiber streaks
  for (let x = 0; x < size; x += 2) {
    const dark = Math.random() > 0.55;
    for (let y = 0; y < size; y++) {
      const i = (y * size + x) * 4;
      const a = dark ? -10 : 8;
      d[i + 1] = clamp(d[i + 1] + a, 40, 200);
    }
  }
  g.putImageData(img, 0, 0);
  grassCanvas = c;
  grassPattern = g.createPattern(c, 'repeat');
  return grassPattern;
}

function ensureRain(canvas) {
  if (rainDrops && rainDrops.length) return;
  rainDrops = [];
  for (let i = 0; i < 70; i++) {
    rainDrops.push({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      len: 8 + Math.random() * 14,
      spd: 280 + Math.random() * 220,
    });
  }
}

function updateCamera(match, canvas) {
  const target = match.ball.x;
  cam.x += (target - cam.x) * 0.08;
  const halfView = 300;
  cam.x = clamp(cam.x, halfView * 0.85, PITCH.w - halfView * 0.85);
  cam.halfView = halfView;
  cam.canvas = canvas;
}

/**
 * World → screen. y=0 far (top), y=PITCH.h near (bottom).
 */
function worldToScreen(wx, wy) {
  const canvas = cam.canvas;
  const depthT = clamp(wy / PITCH.h, -0.05, 1.05);
  const persp = 0.7 + 0.48 * depthT;
  const baseZoom = canvas.width / (cam.halfView * 2);
  const zoom = baseZoom * persp;
  const sx = canvas.width / 2 + (wx - cam.x) * zoom;
  const topMargin = 56;
  const bottomMargin = 110;
  const usableH = canvas.height - topMargin - bottomMargin;
  const sy = topMargin + Math.pow(clamp(depthT, 0, 1), 0.9) * usableH;
  return { x: sx, y: sy, scale: zoom, depthT, persp };
}

export function clear(ctx, canvas) {
  ctx.fillStyle = '#060a10';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

function projectPoly(points) {
  return points.map(([x, y]) => worldToScreen(x, y));
}

function strokePoly(ctx, screenPts, close = true) {
  if (screenPts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(screenPts[0].x, screenPts[0].y);
  for (let i = 1; i < screenPts.length; i++) ctx.lineTo(screenPts[i].x, screenPts[i].y);
  if (close) ctx.closePath();
  ctx.stroke();
}

function fillPoly(ctx, screenPts) {
  if (screenPts.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(screenPts[0].x, screenPts[0].y);
  for (let i = 1; i < screenPts.length; i++) ctx.lineTo(screenPts[i].x, screenPts[i].y);
  ctx.closePath();
  ctx.fill();
}

function drawStadiumBg(ctx, canvas) {
  // Night sky → stands
  const g = ctx.createLinearGradient(0, 0, 0, canvas.height);
  g.addColorStop(0, '#0b1020');
  g.addColorStop(0.1, '#1a2035');
  g.addColorStop(0.2, '#2a2838');
  g.addColorStop(0.28, '#141820');
  g.addColorStop(0.4, '#0c1810');
  g.addColorStop(1, '#07120c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Floodlit haze over mid pitch area (behind grass)
  const hx = canvas.width * 0.5;
  const hy = canvas.height * 0.42;
  const flood = ctx.createRadialGradient(hx, hy, 20, hx, hy, canvas.width * 0.55);
  flood.addColorStop(0, 'rgba(180, 200, 220, 0.14)');
  flood.addColorStop(0.45, 'rgba(100, 130, 160, 0.06)');
  flood.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = flood;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Crowd tiers
  const crowdH = 50;
  ctx.fillStyle = '#252830';
  ctx.fillRect(0, 0, canvas.width, crowdH);
  for (let row = 0; row < 6; row++) {
    const y = 3 + row * 7.5;
    for (let i = 0; i < canvas.width; i += 2) {
      const n = ((i * 19 + row * 37) % 113) / 113;
      if (n < 0.4) continue;
      ctx.fillStyle =
        n > 0.88 ? '#7a6a60' : n > 0.72 ? '#5a5060' : n > 0.55 ? '#3a4860' : '#323840';
      ctx.fillRect(i + (row % 3), y + (i % 3) * 0.3, 1.6, 2.8);
    }
  }
  // Roof overhang
  ctx.fillStyle = 'rgba(10,12,18,0.55)';
  ctx.fillRect(0, 0, canvas.width, 10);
  // Ad boards
  ctx.fillStyle = '#1c2430';
  ctx.fillRect(0, crowdH, canvas.width, 9);
  const ads = ['#c9a227', '#2a6a9a', '#8a3030', '#3a7a4a', '#6a4a8a'];
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = ads[i % ads.length];
    ctx.globalAlpha = 0.45;
    ctx.fillRect(12 + i * 96, crowdH + 1.5, 72, 6);
  }
  ctx.globalAlpha = 1;
}

function drawPitch(ctx, canvas) {
  ensureGrassPattern();
  const stripes = 18;
  const stripeW = PITCH.w / stripes;

  // Base stripe quads (light/dark mow)
  for (let i = 0; i < stripes; i++) {
    const x0 = i * stripeW;
    const x1 = (i + 1) * stripeW + 0.8;
    const pts = projectPoly([
      [x0, 0],
      [x1, 0],
      [x1, PITCH.h],
      [x0, PITCH.h],
    ]);
    ctx.fillStyle = i % 2 === 0 ? '#3eb45a' : '#2d8f44';
    fillPoly(ctx, pts);
  }

  // Grain overlay clipped to pitch trapezoid
  const outline = projectPoly([
    [0, 0],
    [PITCH.w, 0],
    [PITCH.w, PITCH.h],
    [0, PITCH.h],
  ]);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(outline[0].x, outline[0].y);
  for (let i = 1; i < outline.length; i++) ctx.lineTo(outline[i].x, outline[i].y);
  ctx.closePath();
  ctx.clip();
  ctx.globalAlpha = 0.28;
  ctx.fillStyle = grassPattern;
  // Scale pattern softly
  ctx.save();
  ctx.setTransform(1.15, 0, 0, 1.05, 0, 0);
  ctx.fillRect(0, 0, canvas.width * 1.2, canvas.height * 1.2);
  ctx.restore();
  ctx.globalAlpha = 1;

  // Wet specular streaks (floodlight sheen)
  const mid = worldToScreen(cam.x, PITCH.h * 0.45);
  for (let i = 0; i < 7; i++) {
    const wx = cam.x - 180 + i * 60 + (i % 2) * 12;
    const a = worldToScreen(wx, PITCH.h * 0.15);
    const b = worldToScreen(wx + 28, PITCH.h * 0.85);
    const sheen = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
    sheen.addColorStop(0, 'rgba(255,255,255,0)');
    sheen.addColorStop(0.45, `rgba(220,235,255,${0.04 + (i % 3) * 0.015})`);
    sheen.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sheen;
    ctx.beginPath();
    const w0 = 18 + i * 2;
    ctx.moveTo(a.x - w0, a.y);
    ctx.lineTo(a.x + w0, a.y);
    ctx.lineTo(b.x + w0 * 1.4, b.y);
    ctx.lineTo(b.x - w0 * 1.4, b.y);
    ctx.closePath();
    ctx.fill();
  }

  // Soft center flood pool
  const pool = ctx.createRadialGradient(mid.x, mid.y, 10, mid.x, mid.y, 220);
  pool.addColorStop(0, 'rgba(255,255,240,0.07)');
  pool.addColorStop(0.5, 'rgba(180,200,220,0.03)');
  pool.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = pool;
  ctx.fillRect(mid.x - 240, mid.y - 160, 480, 320);

  // Far-side haze / mist
  const farL = worldToScreen(0, 0);
  const farR = worldToScreen(PITCH.w, 0);
  const nearBand = worldToScreen(PITCH.w / 2, PITCH.h * 0.22);
  const haze = ctx.createLinearGradient(0, farL.y - 4, 0, nearBand.y + 30);
  haze.addColorStop(0, 'rgba(160,175,195,0.22)');
  haze.addColorStop(0.55, 'rgba(120,140,160,0.08)');
  haze.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, farL.y - 8, canvas.width, nearBand.y - farL.y + 40);

  ctx.restore(); // end pitch clip

  // Lines
  ctx.strokeStyle = 'rgba(245,248,250,0.92)';
  ctx.lineWidth = 1.35;
  ctx.lineJoin = 'round';
  strokePoly(ctx, outline);
  strokePoly(ctx, projectPoly([[PITCH.w / 2, 0], [PITCH.w / 2, PITCH.h]]), false);
  drawEllipseMark(ctx, PITCH.w / 2, PITCH.h / 2, 91.5, 91.5);

  const c = worldToScreen(PITCH.w / 2, PITCH.h / 2);
  ctx.beginPath();
  ctx.arc(c.x, c.y, Math.max(1.4, 2 * c.scale * 0.11), 0, Math.PI * 2);
  ctx.fillStyle = '#f5f8fa';
  ctx.fill();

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

  for (const px of [110, PITCH.w - 110]) {
    const s = worldToScreen(px, PITCH.h / 2);
    ctx.beginPath();
    ctx.arc(s.x, s.y, Math.max(1.1, 1.6 * s.scale * 0.12), 0, Math.PI * 2);
    ctx.fillStyle = '#f5f8fa';
    ctx.fill();
  }

  drawGoal(ctx, 0, -1);
  drawGoal(ctx, PITCH.w, 1);
}

function drawEllipseMark(ctx, cx, cy, rx, ry) {
  const steps = 42;
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const p = worldToScreen(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.strokeStyle = 'rgba(245,248,250,0.92)';
  ctx.lineWidth = 1.35;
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
  ctx.fillStyle = 'rgba(200, 215, 230, 0.16)';
  fillPoly(ctx, posts);
  ctx.strokeStyle = 'rgba(230,240,250,0.3)';
  ctx.lineWidth = 0.7;
  for (let i = 1; i < 5; i++) {
    const t = i / 5;
    const a = worldToScreen(goalX + dir * depth * t, gy0);
    const b = worldToScreen(goalX + dir * depth * t, gy1);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.strokeStyle = '#e8eef6';
  ctx.lineWidth = 2.1;
  strokePoly(ctx, posts);
}

function drawLimb(ctx, x0, y0, x1, y1, width, color) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const hw = width * 0.5;
  ctx.beginPath();
  ctx.moveTo(x0 + nx * hw, y0 + ny * hw);
  ctx.lineTo(x1 + nx * hw, y1 + ny * hw);
  ctx.lineTo(x1 - nx * hw, y1 - ny * hw);
  ctx.lineTo(x0 - nx * hw, y0 - ny * hw);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x0, y0, hw, 0, Math.PI * 2);
  ctx.arc(x1, y1, hw, 0, Math.PI * 2);
  ctx.fill();
}

function drawElongatedShadow(ctx, feetX, feetY, s, flat) {
  // Soft shadow stretched bottom-right (stadium floodlights)
  const ox = LIGHT.dx * 14 * s;
  const oy = LIGHT.dy * 10 * s;
  ctx.save();
  ctx.translate(feetX + ox * 0.35, feetY + oy * 0.2);
  ctx.rotate(0.35);
  ctx.scale(1.55, 0.38);
  ctx.beginPath();
  ctx.ellipse(0, 0, (flat ? 16 : 10) * s, (flat ? 10 : 8) * s, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.38)';
  ctx.fill();
  ctx.restore();
  // Contact blob under feet
  ctx.beginPath();
  ctx.ellipse(feetX, feetY + 1, (flat ? 12 : 7) * s, 2.4 * s, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fill();
}

function drawHumanoid(ctx, p, controlled, match) {
  const sp = worldToScreen(p.x, p.y);
  const s = Math.max(0.58, sp.scale * 1.05);
  const kits = kitColors(p.team, p.isGK);
  const facing = p.facing ?? (p.teamSide === 'home' ? 0 : Math.PI);
  const flip = Math.cos(facing) >= 0 ? 1 : -1;
  const flat = p.sliding > 0 || p.down > 0;
  const kicking = (p.kickTimer || 0) > 0;
  const charging =
    controlled && match && match.ball?.owner === p && (match.chargePower || 0) > 0.05;

  const spd = Math.hypot(p.vx || 0, p.vy || 0);
  const runAmt = clamp(spd / 150, 0, 1);
  const phase = p.animPhase || 0;
  const swing = Math.sin(phase) * runAmt;
  const swingOpp = Math.sin(phase + Math.PI) * runAmt;

  // Lit / shaded kit colors from floodlight (top-left)
  const lit = 18;
  const dim = -28;
  const shirtL = shadeHex(kits.shirt, lit);
  const shirtD = shadeHex(kits.shirt, dim);
  const shortsL = shadeHex(kits.shorts, lit);
  const shortsD = shadeHex(kits.shorts, dim);
  const skinL = shadeHex(kits.skin, 12);
  const skinD = shadeHex(kits.skin, -20);

  const feetX = sp.x;
  const feetY = sp.y;
  drawElongatedShadow(ctx, feetX, feetY, s, flat);

  if (flat) {
    drawPronePlayer(ctx, feetX, feetY, s, flip, kits, p.sliding > 0, shirtD, shortsD, skinL);
    if (controlled) drawControlTriangle(ctx, feetX, feetY - 12 * s, s, p.number || 1);
    return;
  }

  // More realistic proportions (taller, slimmer than PS1 blobs)
  const hipY = feetY - 13.5 * s;
  const shoulderY = hipY - 11.5 * s;
  const headR = 2.9 * s;
  const headY = shoulderY - headR * 1.25;
  const torsoW = 6.2 * s;
  const torsoH = 11.2 * s;

  const thighLen = 7.2 * s;
  const legW = 2.15 * s;
  const kickExt = kicking || charging;

  function leg(side, swingT, kickExtend) {
    const hipX = feetX + side * 1.7 * s * flip;
    let kneeAngle = swingT * 0.62;
    if (kickExtend && side * flip > 0) kneeAngle = -0.95 * flip;
    else if ((kicking || charging) && side * flip < 0) kneeAngle = 0.18;
    const kneeX = hipX + Math.sin(kneeAngle) * thighLen * 0.12 * flip;
    const midY = hipY + thighLen * 0.55;
    const footX =
      kneeX + flip * (2.4 * s * swingT + (kickExtend && side * flip > 0 ? 5.5 * s : 0));
    const footY = feetY - Math.max(0, -swingT) * 2.2 * s;
    const upper = side * flip > 0 ? shortsL : shortsD;
    const sock = side * flip > 0 ? shadeHex(kits.socks, 10) : shadeHex(kits.socks, -20);
    drawLimb(ctx, hipX, hipY, kneeX, midY, legW * 1.05, upper);
    drawLimb(ctx, kneeX, midY, footX, footY - 1.2 * s, legW * 0.9, sock);
    ctx.beginPath();
    ctx.ellipse(footX + flip * 1.3 * s, footY, 2.5 * s, 1.05 * s, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#141418';
    ctx.fill();
  }

  if (flip > 0) {
    leg(-1, swingOpp, false);
    leg(1, swing, kickExt);
  } else {
    leg(1, swingOpp, false);
    leg(-1, swing, kickExt);
  }

  // Shorts
  ctx.fillStyle = shortsL;
  ctx.fillRect(feetX - torsoW * 0.38, hipY - 1.2 * s, torsoW * 0.76, 5.2 * s);
  ctx.fillStyle = shortsD;
  ctx.globalAlpha = 0.35;
  ctx.fillRect(feetX, hipY - 1.2 * s, torsoW * 0.38, 5.2 * s);
  ctx.globalAlpha = 1;

  const armW = 1.75 * s;
  const armLen = 8.5 * s;
  function arm(side, swingT, kickRaise) {
    const sx0 = feetX + side * (torsoW * 0.5) * flip;
    const sy0 = shoulderY + 1.4 * s;
    let ex = sx0 + flip * (swingT * 3.8 * s);
    let ey = sy0 + armLen * 0.88;
    if (kickRaise && side * flip > 0) {
      ex = sx0 + flip * 4.2 * s;
      ey = sy0 + armLen * 0.32;
    }
    if (charging && side * flip < 0) {
      ex = sx0 - flip * 3.2 * s;
      ey = sy0 + armLen * 0.48;
    }
    const col = side * flip > 0 ? shirtL : shirtD;
    drawLimb(ctx, sx0, sy0, ex, ey, armW, col);
    ctx.beginPath();
    ctx.arc(ex, ey, 1.2 * s, 0, Math.PI * 2);
    ctx.fillStyle = side * flip > 0 ? skinL : skinD;
    ctx.fill();
  }

  if (flip > 0) arm(-1, swing, false);
  else arm(1, swing, false);

  // Torso with light split
  const tx = feetX;
  const ty = shoulderY;
  ctx.beginPath();
  ctx.moveTo(tx - torsoW * 0.46, ty);
  ctx.lineTo(tx + torsoW * 0.46, ty);
  ctx.lineTo(tx + torsoW * 0.38, ty + torsoH);
  ctx.lineTo(tx - torsoW * 0.38, ty + torsoH);
  ctx.closePath();
  ctx.fillStyle = shirtL;
  ctx.fill();
  ctx.fillStyle = shirtD;
  ctx.globalAlpha = 0.4;
  ctx.beginPath();
  ctx.moveTo(tx, ty);
  ctx.lineTo(tx + torsoW * 0.46, ty);
  ctx.lineTo(tx + torsoW * 0.38, ty + torsoH);
  ctx.lineTo(tx, ty + torsoH);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;
  // Collar
  ctx.fillStyle = shadeHex(kits.shirt, 35);
  ctx.fillRect(tx - 1.8 * s, ty, 3.6 * s, 1.2 * s);

  if (flip > 0) arm(1, swingOpp, kickExt);
  else arm(-1, swingOpp, kickExt);

  // Head
  const hx = tx + flip * 0.35 * s;
  const hg = ctx.createRadialGradient(hx - headR * 0.3, headY - headR * 0.3, headR * 0.1, hx, headY, headR);
  hg.addColorStop(0, skinL);
  hg.addColorStop(1, skinD);
  ctx.beginPath();
  ctx.arc(hx, headY, headR, 0, Math.PI * 2);
  ctx.fillStyle = hg;
  ctx.fill();
  // Hair
  ctx.beginPath();
  ctx.arc(hx, headY - headR * 0.2, headR * 0.92, Math.PI * 1.05, Math.PI * 1.95);
  ctx.fillStyle = '#2a1e16';
  ctx.fill();

  if (controlled) {
    drawControlTriangle(ctx, hx, headY - headR - 2.5 * s, s, p.number || 1);
  }
}

function drawPronePlayer(ctx, feetX, feetY, s, flip, kits, sliding, shirtD, shortsD, skinL) {
  const cx = feetX + flip * (sliding ? 4 * s : 0);
  const cy = feetY - 3.2 * s;
  drawLimb(ctx, cx - flip * 3 * s, cy + 1.5 * s, cx - flip * 12 * s, cy + 2.8 * s, 2.1 * s, kits.socks);
  drawLimb(ctx, cx - flip * 3 * s, cy - 0.8 * s, cx - flip * 11 * s, cy - 2.4 * s, 2.1 * s, kits.socks);
  ctx.fillStyle = shortsD;
  ctx.fillRect(cx - 4.5 * s, cy - 2.8 * s, 7 * s, 5.5 * s);
  ctx.fillStyle = shirtD;
  ctx.fillRect(cx + flip * 0.5 * s, cy - 3 * s, 11 * s, 6 * s);
  ctx.beginPath();
  ctx.arc(cx + flip * 13 * s, cy, 2.8 * s, 0, Math.PI * 2);
  ctx.fillStyle = skinL;
  ctx.fill();
  drawLimb(ctx, cx + flip * 3 * s, cy - 2 * s, cx + flip * 14 * s, cy - 5 * s, 1.7 * s, kits.shirt);
}

function drawControlTriangle(ctx, x, y, s, number) {
  const bob = Math.sin(performance.now() / 160) * 1.4;
  const ay = y - 5.5 * s + bob;
  const w = 6.5 * s;
  const h = 7.5 * s;
  ctx.beginPath();
  ctx.moveTo(x, ay + h);
  ctx.lineTo(x - w, ay);
  ctx.lineTo(x + w, ay);
  ctx.closePath();
  // Translucent remaster-style blue
  ctx.fillStyle = 'rgba(40, 190, 255, 0.88)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = `bold ${Math.max(8, Math.floor(8.5 * s))}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(number), x, ay + h * 0.36);
}

function drawBall(ctx, ball) {
  const sp = worldToScreen(ball.x, ball.y);
  const r = Math.max(3.4, ball.r * sp.scale * 0.68);

  // Elongated shadow
  ctx.save();
  ctx.translate(sp.x + LIGHT.dx * 6, sp.y + LIGHT.dy * 5);
  ctx.rotate(0.3);
  ctx.scale(1.4, 0.4);
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.1, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fill();
  ctx.restore();

  const grd = ctx.createRadialGradient(
    sp.x - r * 0.4,
    sp.y - r * 0.45,
    r * 0.08,
    sp.x,
    sp.y + r * 0.15,
    r,
  );
  grd.addColorStop(0, '#ffffff');
  grd.addColorStop(0.35, '#f2f4f6');
  grd.addColorStop(0.75, '#b8c0c8');
  grd.addColorStop(1, '#6a7278');
  ctx.beginPath();
  ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
  ctx.fillStyle = grd;
  ctx.fill();

  ctx.fillStyle = 'rgba(20,22,26,0.88)';
  ctx.beginPath();
  ctx.arc(sp.x - r * 0.12, sp.y - r * 0.08, r * 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(sp.x + r * 0.32, sp.y + r * 0.22, r * 0.2, r * 0.16, 0.35, 0, Math.PI * 2);
  ctx.fill();

  // Wet highlight
  ctx.beginPath();
  ctx.arc(sp.x - r * 0.42, sp.y - r * 0.48, r * 0.2, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.3)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
  ctx.stroke();
}

function drawRain(ctx, canvas, dt) {
  ensureRain(canvas);
  rainT += dt;
  ctx.save();
  ctx.strokeStyle = 'rgba(200, 215, 235, 0.28)';
  ctx.lineWidth = 1;
  const ang = 0.35;
  for (const d of rainDrops) {
    d.y += d.spd * dt;
    d.x += d.spd * 0.35 * dt;
    if (d.y > canvas.height + 20) {
      d.y = -20;
      d.x = Math.random() * canvas.width;
    }
    if (d.x > canvas.width + 20) d.x = -10;
    ctx.beginPath();
    ctx.moveTo(d.x, d.y);
    ctx.lineTo(d.x + Math.sin(ang) * d.len, d.y + Math.cos(ang) * d.len);
    ctx.stroke();
  }
  ctx.restore();
}

function drawVignette(ctx, canvas) {
  const v = ctx.createRadialGradient(
    canvas.width / 2,
    canvas.height * 0.45,
    canvas.height * 0.2,
    canvas.width / 2,
    canvas.height * 0.5,
    canvas.width * 0.72,
  );
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(0.65, 'rgba(0,0,0,0.08)');
  v.addColorStop(1, 'rgba(0,0,0,0.55)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

function drawCrest(ctx, x, y, w, h, team) {
  ctx.fillStyle = team.primary;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  ctx.fillStyle = luminance(team.primary) > 0.55 ? '#1a1a22' : '#ffffff';
  ctx.font = `bold ${Math.floor(h * 0.42)}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(team.short.slice(0, 3), x + w / 2, y + h / 2 + 0.5);
}

function drawScoreboard(ctx, canvas, match) {
  const x = 14;
  const y = 12;
  const h = 26;
  const crestW = 32;
  const scoreW = 58;
  const w = crestW * 2 + scoreW + 10;

  ctx.fillStyle = 'rgba(12, 16, 22, 0.72)';
  roundRect(ctx, x, y, w, h, 3);
  ctx.fill();

  drawCrest(ctx, x + 3, y + 3, crestW, h - 6, match.homeTeam);
  drawCrest(ctx, x + crestW + scoreW + 5, y + 3, crestW, h - 6, match.awayTeam);

  ctx.fillStyle = '#f4f6f8';
  ctx.font = '600 15px "Segoe UI", "Iowan Old Style", Georgia, serif';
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
  ctx.font = '600 14px "Segoe UI", "Iowan Old Style", Georgia, serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  const tw = ctx.measureText(label).width + 18;
  const x = canvas.width - 14 - tw;
  const y = 12;
  ctx.fillStyle = 'rgba(12, 16, 22, 0.72)';
  roundRect(ctx, x, y, tw, 26, 3);
  ctx.fill();
  ctx.fillStyle = '#f4f6f8';
  ctx.fillText(label, canvas.width - 22, 25);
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

function drawRadar(ctx, canvas, match) {
  const rw = 230;
  const rh = 74;
  const rx = (canvas.width - rw) / 2;
  const ry = canvas.height - rh - 12;

  ctx.fillStyle = 'rgba(220, 228, 236, 0.22)';
  roundRect(ctx, rx, ry, rw, rh, 4);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1;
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

  const half = cam.halfView || 300;
  const fovX0 = clamp((cam.x - half) / PITCH.w, 0, 1);
  const fovX1 = clamp((cam.x + half) / PITCH.w, 0, 1);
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

  // Position tag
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
    } else if (chargeAction === 'cross') {
      grad.addColorStop(0, '#c9a0ff');
      grad.addColorStop(1, '#7a40d0');
    } else {
      grad.addColorStop(0, '#e88a9a');
      grad.addColorStop(1, '#c0392b');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(meterX, meterY, meterW * fill, meterH);
  }
}

function drawShootPowerNearPlayer(ctx, match, player) {
  if (!player || match.chargeAction !== 'shoot') return;
  const power = match.chargePower || 0;
  if (power <= 0) return;
  const sp = worldToScreen(player.x, player.y);
  const s = Math.max(0.55, sp.scale * 0.95);
  const barW = 58 * s;
  const barH = 7 * s;
  const bx = sp.x - barW / 2;
  const by = sp.y - 40 * s;

  ctx.font = `bold ${Math.max(9, Math.floor(10 * s))}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillText('CHUTE', sp.x + 1, by - 1);
  ctx.fillStyle = '#ffe066';
  ctx.fillText('CHUTE', sp.x, by - 2);

  ctx.fillStyle = 'rgba(10,10,14,0.88)';
  ctx.fillRect(bx - 2, by - 2, barW + 4, barH + 4);
  ctx.strokeStyle = '#ffe066';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(bx - 2, by - 2, barW + 4, barH + 4);
  ctx.fillStyle = 'rgba(255,255,255,0.1)';
  ctx.fillRect(bx, by, barW, barH);
  const fill = clamp(power, 0, 1);
  const grad = ctx.createLinearGradient(bx, 0, bx + barW, 0);
  grad.addColorStop(0, '#f5e64a');
  grad.addColorStop(0.55, '#f0a020');
  grad.addColorStop(1, '#e74c3c');
  ctx.fillStyle = grad;
  ctx.fillRect(bx, by, barW * fill, barH);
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
  const h = match.helpPinned ? 50 : 26;
  const y = 44;
  const x = canvas.width / 2 - 290;
  const w = 580;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(8, 12, 18, 0.7)';
  roundRect(ctx, x, y, w, h, 3);
  ctx.fill();
  ctx.strokeStyle =
    ctxMode === 'attack' ? 'rgba(109,255,154,0.4)' : 'rgba(255,154,138,0.4)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = ctxMode === 'attack' ? '#6dff9a' : '#ff9a8a';
  ctx.font = 'bold 10px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(ctxMode === 'attack' ? 'ATAQUE' : 'DEFESA', x + 10, y + (match.helpPinned ? 13 : h / 2));
  ctx.fillStyle = '#e8eef7';
  ctx.font = '11px "Segoe UI", system-ui, sans-serif';
  if (match.helpPinned) {
    ctx.fillText('L passe · K chute (segura) · O cruzamento · P sprint', x + 78, y + 13);
    ctx.fillText('Defesa: K desarme · ; carrinho · P sprint  |  H oculta', x + 78, y + 33);
  } else if (ctxMode === 'attack') {
    ctx.fillText('L passe · K chute (segura K) · O cruzamento · P sprint', x + 78, y + h / 2);
  } else {
    ctx.fillText('K desarme · ; carrinho · P sprint', x + 78, y + h / 2);
  }
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(200,210,220,0.65)';
  ctx.font = '10px "Segoe UI", system-ui, sans-serif';
  if (!match.helpPinned) ctx.fillText('H dicas', x + w - 10, y + h / 2);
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

function drawHud(ctx, canvas, match) {
  drawScoreboard(ctx, canvas, match);
  drawClock(ctx, canvas, match);
  drawControlStrip(ctx, canvas, match);
  drawRadar(ctx, canvas, match);

  const controlled = match.players.find((p) => p.id === match.controlledId);
  const opp = nearestOpponent(match, controlled);
  const power = match.chargePower || 0;
  const action = match.chargeAction;
  const ctxLabel = match.controlContext === 'defense' ? 'DEFESA' : 'ATAQUE';

  drawPlayerBar(ctx, canvas, controlled, power, 'left', {
    contextLabel: ctxLabel,
    chargeAction: action,
    emphasizeShoot: action === 'shoot',
  });
  drawPlayerBar(ctx, canvas, opp, 0, 'right', {});
  drawShootPowerNearPlayer(ctx, match, controlled);

  if (match.message && match.phase !== 'fulltime') {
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
    ctx.fillText('Pressione Enter para voltar ao título', canvas.width / 2, canvas.height / 2 + 90);
  }
}

let lastRainTs = 0;

export function renderMatch(ctx, canvas, match) {
  const now = performance.now();
  const dt = lastRainTs ? Math.min(0.05, (now - lastRainTs) / 1000) : 0.016;
  lastRainTs = now;

  updateCamera(match, canvas);
  drawStadiumBg(ctx, canvas);
  drawPitch(ctx, canvas);

  const sprites = match.players.map((p) => ({
    y: p.y,
    draw: () => drawHumanoid(ctx, p, p.id === match.controlledId, match),
  }));
  sprites.push({
    y: match.ball.y + 0.01,
    draw: () => drawBall(ctx, match.ball),
  });
  sprites.sort((a, b) => a.y - b.y);
  for (const s of sprites) s.draw();

  drawRain(ctx, canvas, dt);
  drawVignette(ctx, canvas);
  drawHud(ctx, canvas, match);
}
