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

function updateCamera(match, canvas) {
  const target = match.ball.x;
  cam.x += (target - cam.x) * 0.08;
  const halfView = 310;
  cam.x = clamp(cam.x, halfView * 0.85, PITCH.w - halfView * 0.85);
  cam.halfView = halfView;
  cam.canvas = canvas;
}

/**
 * World → screen. y=0 far (top, smaller), y=PITCH.h near (bottom, larger).
 */
function worldToScreen(wx, wy) {
  const canvas = cam.canvas;
  const depthT = clamp(wy / PITCH.h, -0.05, 1.05);
  const persp = 0.72 + 0.46 * depthT;
  const baseZoom = canvas.width / (cam.halfView * 2);
  const zoom = baseZoom * persp;
  const sx = canvas.width / 2 + (wx - cam.x) * zoom;
  const topMargin = 58;
  const bottomMargin = 108;
  const usableH = canvas.height - topMargin - bottomMargin;
  const sy = topMargin + Math.pow(clamp(depthT, 0, 1), 0.88) * usableH;
  return { x: sx, y: sy, scale: zoom, depthT, persp };
}

export function clear(ctx, canvas) {
  ctx.fillStyle = '#0a1520';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

function shade(hex, amount) {
  // amount > 0 lighten, < 0 darken; hex #rrggbb
  const n = hex.replace('#', '');
  if (n.length !== 6) return hex;
  const r = clamp(parseInt(n.slice(0, 2), 16) + amount, 0, 255);
  const g = clamp(parseInt(n.slice(2, 4), 16) + amount, 0, 255);
  const b = clamp(parseInt(n.slice(4, 6), 16) + amount, 0, 255);
  return `rgb(${r},${g},${b})`;
}

function luminance(hex) {
  const n = hex.replace('#', '');
  if (n.length !== 6) return 0.5;
  const r = parseInt(n.slice(0, 2), 16) / 255;
  const g = parseInt(n.slice(2, 4), 16) / 255;
  const b = parseInt(n.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function kitColors(team, isGK) {
  if (isGK) {
    return {
      shirt: '#e67e22',
      shorts: '#1c2833',
      socks: '#e67e22',
      skin: '#e0b089',
    };
  }
  const shirt = team.primary;
  // White-ish shorts when shirt is saturated (classic WE look); else secondary
  const shorts =
    luminance(team.secondary) > 0.55
      ? team.secondary
      : luminance(shirt) > 0.55
        ? '#1a1a2e'
        : '#f2f4f6';
  return {
    shirt,
    shorts,
    socks: shirt,
    skin: '#e0b089',
  };
}

function drawStadiumBg(ctx, canvas) {
  const g = ctx.createLinearGradient(0, 0, 0, canvas.height);
  g.addColorStop(0, '#2a3344');
  g.addColorStop(0.12, '#3a4050');
  g.addColorStop(0.22, '#4a4550');
  g.addColorStop(0.32, '#1a2818');
  g.addColorStop(1, '#0c1810');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Crowd stand band (muted PS1 dither look)
  const crowdH = 52;
  ctx.fillStyle = '#3d3842';
  ctx.fillRect(0, 0, canvas.width, crowdH);
  // Row tiers
  for (let row = 0; row < 5; row++) {
    const y = 4 + row * 9;
    for (let i = 0; i < canvas.width; i += 3) {
      const n = ((i * 17 + row * 31) % 97) / 97;
      if (n < 0.55) continue;
      const shadeC =
        n > 0.85 ? '#6a5a58' : n > 0.7 ? '#5a4a4e' : n > 0.6 ? '#4a5868' : '#3a3a48';
      ctx.fillStyle = shadeC;
      ctx.fillRect(i + ((row * 2) % 3), y + (i % 2), 2, 3 + (n > 0.8 ? 1 : 0));
    }
  }
  // Advertising board strip under crowd
  ctx.fillStyle = '#2a3540';
  ctx.fillRect(0, crowdH, canvas.width, 8);
  ctx.fillStyle = 'rgba(200, 180, 60, 0.35)';
  for (let i = 0; i < 8; i++) {
    ctx.fillRect(20 + i * 120, crowdH + 1, 70, 5);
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
  const stripes = 16;
  const stripeW = PITCH.w / stripes;

  for (let i = 0; i < stripes; i++) {
    const x0 = i * stripeW;
    const x1 = (i + 1) * stripeW + 0.5;
    const pts = projectPoly([
      [x0, 0],
      [x1, 0],
      [x1, PITCH.h],
      [x0, PITCH.h],
    ]);
    // WE-like alternating mow stripes
    ctx.fillStyle = i % 2 === 0 ? '#3aad55' : '#2f9448';
    fillPoly(ctx, pts);
  }

  // Soft pitch edge shadow near far sideline
  const farL = worldToScreen(0, 0);
  const farR = worldToScreen(PITCH.w, 0);
  const nearish = worldToScreen(PITCH.w / 2, PITCH.h * 0.08);
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  ctx.beginPath();
  ctx.moveTo(farL.x, farL.y);
  ctx.lineTo(farR.x, farR.y);
  ctx.lineTo(farR.x, nearish.y + 6);
  ctx.lineTo(farL.x, nearish.y + 6);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(255,255,255,0.88)';
  ctx.lineWidth = 1.25;
  ctx.lineJoin = 'miter';
  strokePoly(
    ctx,
    projectPoly([
      [0, 0],
      [PITCH.w, 0],
      [PITCH.w, PITCH.h],
      [0, PITCH.h],
    ]),
  );

  strokePoly(
    ctx,
    projectPoly([
      [PITCH.w / 2, 0],
      [PITCH.w / 2, PITCH.h],
    ]),
    false,
  );

  drawEllipseMark(ctx, PITCH.w / 2, PITCH.h / 2, 91.5, 91.5);
  const c = worldToScreen(PITCH.w / 2, PITCH.h / 2);
  ctx.beginPath();
  ctx.arc(c.x, c.y, Math.max(1.5, 2.2 * c.scale * 0.12), 0, Math.PI * 2);
  ctx.fillStyle = '#fff';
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
    ctx.arc(s.x, s.y, Math.max(1.2, 1.8 * s.scale * 0.12), 0, Math.PI * 2);
    ctx.fillStyle = '#fff';
    ctx.fill();
  }

  drawGoal(ctx, 0, -1);
  drawGoal(ctx, PITCH.w, 1);
}

function drawEllipseMark(ctx, cx, cy, rx, ry) {
  const steps = 40;
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const p = worldToScreen(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.88)';
  ctx.lineWidth = 1.25;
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
  ctx.fillStyle = 'rgba(210, 220, 230, 0.2)';
  fillPoly(ctx, posts);
  // Net mesh hint
  ctx.strokeStyle = 'rgba(220,230,240,0.25)';
  ctx.lineWidth = 0.8;
  for (let i = 1; i < 4; i++) {
    const t = i / 4;
    const a = worldToScreen(goalX + dir * depth * t, gy0);
    const b = worldToScreen(goalX + dir * depth * t, gy1);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.strokeStyle = '#e8eef4';
  ctx.lineWidth = 2;
  strokePoly(ctx, posts);
}

/** Thick limb segment (capsule-ish) from (x0,y0) to (x1,y1). */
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

function drawHumanoid(ctx, p, controlled, match) {
  const sp = worldToScreen(p.x, p.y);
  // Base body scale — readable “person” size at mid depth
  const s = Math.max(0.55, sp.scale * 0.95);
  const kits = kitColors(p.team, p.isGK);
  const facing = p.facing ?? (p.teamSide === 'home' ? 0 : Math.PI);
  const flip = Math.cos(facing) >= 0 ? 1 : -1;
  // Slight lean into depth for 3/4 feel
  const depthLean = (sp.depthT - 0.5) * 0.08;

  const flat = p.sliding > 0 || p.down > 0;
  const kicking = (p.kickTimer || 0) > 0;
  const charging =
    controlled &&
    match &&
    match.ball?.owner === p &&
    (match.chargePower || 0) > 0.05;

  const spd = Math.hypot(p.vx || 0, p.vy || 0);
  const runAmt = clamp(spd / 160, 0, 1);
  const phase = p.animPhase || 0;
  const swing = Math.sin(phase) * runAmt;
  const swingOpp = Math.sin(phase + Math.PI) * runAmt;

  // Feet anchor
  const feetX = sp.x;
  const feetY = sp.y;

  // Shadow
  ctx.beginPath();
  ctx.ellipse(
    feetX,
    feetY + 1,
    (flat ? 14 : 9) * s,
    (flat ? 4.5 : 3.2) * s,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.fill();

  if (flat) {
    drawPronePlayer(ctx, feetX, feetY, s, flip, kits, p.sliding > 0);
    if (controlled) drawControlTriangle(ctx, feetX, feetY - 10 * s, s, p.number || 1);
    return;
  }

  // Proportions (chunky PS1): total height ~28*s
  const hipY = feetY - 11 * s;
  const shoulderY = hipY - 9 * s;
  const headR = 3.4 * s;
  const headY = shoulderY - headR * 1.15;
  const torsoW = 7.2 * s;
  const torsoH = 9.2 * s;

  // --- Legs (far then near for simple occlusion by flip) ---
  const thighLen = 6.2 * s;
  const shinLen = 5.8 * s;
  const legW = 2.6 * s;

  function leg(side, swingT, kickExtend) {
    // side: -1 left of body (screen), +1 right — but flip for facing
    const hipX = feetX + side * 2.1 * s * flip + depthLean * 4;
    let kneeAngle = swingT * 0.55;
    let ankleExtra = swingT * 0.35;
    if (kickExtend && side * flip > 0) {
      // Kicking leg: extend forward
      kneeAngle = -0.85 * flip;
      ankleExtra = -0.5 * flip;
    } else if ((kicking || charging) && side * flip < 0) {
      // Plant leg
      kneeAngle = 0.15;
      ankleExtra = 0.1;
    }
    const kneeX = hipX + Math.sin(kneeAngle) * thighLen * 0.15 * flip;
    const kneeY = hipY + thighLen * (0.85 + Math.abs(swingT) * 0.08);
    const footX =
      kneeX +
      flip * (2.2 * s * swingT + (kickExtend && side * flip > 0 ? 5 * s : 0));
    const footY = feetY - Math.max(0, -swingT) * 1.5 * s + Math.abs(ankleExtra) * 0.5;

    // Shorts thigh (upper)
    drawLimb(ctx, hipX, hipY, kneeX, kneeY * 0.55 + hipY * 0.45, legW * 1.15, kits.shorts);
    // Sock / shin
    drawLimb(ctx, kneeX, kneeY * 0.55 + hipY * 0.45, footX, footY - 1.5 * s, legW * 0.95, kits.socks);
    // Boot
    ctx.beginPath();
    ctx.ellipse(footX + flip * 1.2 * s, footY, 2.4 * s, 1.15 * s, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#1a1a1a';
    ctx.fill();
  }

  const kickExt = kicking || charging;
  // Draw back leg first
  if (flip > 0) {
    leg(-1, swingOpp, false);
    leg(1, swing, kickExt);
  } else {
    leg(1, swingOpp, false);
    leg(-1, swing, kickExt);
  }

  // Shorts block
  ctx.fillStyle = kits.shorts;
  ctx.fillRect(feetX - torsoW * 0.42, hipY - 1.5 * s, torsoW * 0.84, 5.5 * s);

  // --- Arms ---
  const armW = 2.1 * s;
  const armLen = 7.5 * s;
  function arm(side, swingT, kickRaise) {
    const sx0 = feetX + side * (torsoW * 0.48) * flip;
    const sy0 = shoulderY + 1.2 * s;
    let ex = sx0 + flip * (swingT * 3.5 * s + side * 0.5 * s);
    let ey = sy0 + armLen * 0.85;
    if (kickRaise && side * flip > 0) {
      ex = sx0 + flip * 4 * s;
      ey = sy0 + armLen * 0.35;
    }
    if (charging && side * flip < 0) {
      // Balance arm back
      ex = sx0 - flip * 3 * s;
      ey = sy0 + armLen * 0.5;
    }
    drawLimb(ctx, sx0, sy0, ex, ey, armW, kits.shirt);
    // Hand
    ctx.beginPath();
    ctx.arc(ex, ey, 1.35 * s, 0, Math.PI * 2);
    ctx.fillStyle = kits.skin;
    ctx.fill();
  }
  if (flip > 0) {
    arm(-1, swing, false);
  } else {
    arm(1, swing, false);
  }

  // --- Torso (shirt) ---
  const tx = feetX + depthLean * 3;
  const ty = shoulderY;
  // Torso as rounded trapezoid
  ctx.beginPath();
  ctx.moveTo(tx - torsoW * 0.48, ty);
  ctx.lineTo(tx + torsoW * 0.48, ty);
  ctx.lineTo(tx + torsoW * 0.4, ty + torsoH);
  ctx.lineTo(tx - torsoW * 0.4, ty + torsoH);
  ctx.closePath();
  ctx.fillStyle = kits.shirt;
  ctx.fill();
  // Subtle shirt shade
  ctx.fillStyle = shade(kits.shirt.startsWith('#') ? kits.shirt : '#888888', -25);
  ctx.globalAlpha = 0.25;
  ctx.fillRect(tx - torsoW * 0.1, ty + 1, torsoW * 0.45, torsoH - 2);
  ctx.globalAlpha = 1;
  // Collar
  ctx.fillStyle = shade(kits.shirt.startsWith('#') ? kits.shirt : '#888888', 30);
  ctx.fillRect(tx - 2.2 * s, ty, 4.4 * s, 1.4 * s);

  // Front arm (over torso)
  if (flip > 0) {
    arm(1, swingOpp, kickExt);
  } else {
    arm(-1, swingOpp, kickExt);
  }

  // --- Head ---
  ctx.beginPath();
  ctx.arc(tx + flip * 0.4 * s, headY, headR, 0, Math.PI * 2);
  ctx.fillStyle = kits.skin;
  ctx.fill();
  // Simple hair cap
  ctx.beginPath();
  ctx.arc(tx + flip * 0.4 * s, headY - headR * 0.15, headR * 0.95, Math.PI * 1.05, Math.PI * 1.95);
  ctx.fillStyle = '#3b2a1e';
  ctx.fill();
  // Ear hint
  ctx.beginPath();
  ctx.arc(tx - flip * headR * 0.75, headY + 0.3 * s, headR * 0.28, 0, Math.PI * 2);
  ctx.fillStyle = shade('#e0b089', -15);
  ctx.fill();

  // Control triangle + shirt number
  if (controlled) {
    drawControlTriangle(ctx, tx, headY - headR - 2 * s, s, p.number || 1);
  }
}

function drawPronePlayer(ctx, feetX, feetY, s, flip, kits, sliding) {
  // Body stretched along facing (horizontal)
  const len = 22 * s;
  const cx = feetX + flip * (sliding ? 4 * s : 0);
  const cy = feetY - 3 * s;

  // Legs
  drawLimb(
    ctx,
    cx - flip * len * 0.15,
    cy + 1.5 * s,
    cx - flip * len * 0.55,
    cy + 2.5 * s,
    2.4 * s,
    kits.socks,
  );
  drawLimb(
    ctx,
    cx - flip * len * 0.15,
    cy - 0.5 * s,
    cx - flip * len * 0.5,
    cy - 2 * s,
    2.4 * s,
    kits.socks,
  );
  // Shorts / torso
  ctx.fillStyle = kits.shorts;
  ctx.fillRect(cx - 5 * s, cy - 3 * s, 8 * s, 6 * s);
  ctx.fillStyle = kits.shirt;
  ctx.fillRect(cx + flip * 1 * s, cy - 3.2 * s, 10 * s, 6.4 * s);
  // Head
  ctx.beginPath();
  ctx.arc(cx + flip * 12 * s, cy, 3.2 * s, 0, Math.PI * 2);
  ctx.fillStyle = kits.skin;
  ctx.fill();
  // Arm outstretched
  drawLimb(
    ctx,
    cx + flip * 4 * s,
    cy - 2 * s,
    cx + flip * 14 * s,
    cy - 5 * s,
    2 * s,
    kits.shirt,
  );
}

function drawControlTriangle(ctx, x, y, s, number) {
  const bob = Math.sin(performance.now() / 160) * 1.5;
  const ay = y - 6 * s + bob;
  const w = 7 * s;
  const h = 8 * s;
  ctx.beginPath();
  ctx.moveTo(x, ay + h);
  ctx.lineTo(x - w, ay);
  ctx.lineTo(x + w, ay);
  ctx.closePath();
  ctx.fillStyle = '#2ee0ff';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 1;
  ctx.stroke();
  // Number inside triangle
  ctx.fillStyle = '#0a3050';
  ctx.font = `bold ${Math.max(8, Math.floor(8 * s))}px Segoe UI, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(number), x, ay + h * 0.38);
}

function drawBall(ctx, ball) {
  const sp = worldToScreen(ball.x, ball.y);
  const r = Math.max(3.2, ball.r * sp.scale * 0.62);

  // Shadow
  ctx.beginPath();
  ctx.ellipse(sp.x, sp.y + r * 0.95, r * 1.2, r * 0.38, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fill();

  // Sphere body with shading
  const grd = ctx.createRadialGradient(
    sp.x - r * 0.35,
    sp.y - r * 0.4,
    r * 0.1,
    sp.x,
    sp.y,
    r,
  );
  grd.addColorStop(0, '#ffffff');
  grd.addColorStop(0.45, '#f0f2f4');
  grd.addColorStop(1, '#9aa0a6');
  ctx.beginPath();
  ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
  ctx.fillStyle = grd;
  ctx.fill();

  // Simple panel patches (PS1-ish)
  ctx.fillStyle = 'rgba(25,25,28,0.85)';
  ctx.beginPath();
  ctx.arc(sp.x - r * 0.15, sp.y - r * 0.1, r * 0.32, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(sp.x + r * 0.35, sp.y + r * 0.25, r * 0.22, r * 0.18, 0.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
  ctx.stroke();

  // Specular
  ctx.beginPath();
  ctx.arc(sp.x - r * 0.4, sp.y - r * 0.45, r * 0.18, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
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

  // Camera FOV box on radar
  const half = cam.halfView || 310;
  const fovX0 = clamp((cam.x - half) / PITCH.w, 0, 1);
  const fovX1 = clamp((cam.x + half) / PITCH.w, 0, 1);
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.strokeRect(ix + fovX0 * iw, iy, (fovX1 - fovX0) * iw, ih);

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

function drawPlayerBar(ctx, canvas, name, power, side, opts = {}) {
  const {
    contextLabel = null,
    chargeAction = null,
    emphasizeShoot = false,
  } = opts;

  const shootMode = emphasizeShoot && chargeAction === 'shoot';
  const barW = shootMode ? 200 : 168;
  const barH = shootMode ? 52 : contextLabel ? 44 : 36;
  const margin = 14;
  const x = side === 'left' ? margin : canvas.width - margin - barW;
  const y = canvas.height - barH - 14;

  if (shootMode) {
    ctx.fillStyle = 'rgba(40, 20, 10, 0.92)';
    ctx.strokeStyle = '#ffe066';
    ctx.lineWidth = 2;
  } else {
    ctx.fillStyle = 'rgba(12, 14, 18, 0.78)';
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1;
  }
  ctx.fillRect(x, y, barW, barH);
  ctx.strokeRect(x, y, barW, barH);

  ctx.textAlign = side === 'left' ? 'left' : 'right';
  ctx.textBaseline = 'middle';
  const tx = side === 'left' ? x + 8 : x + barW - 8;

  if (contextLabel) {
    ctx.fillStyle = contextLabel === 'ATAQUE' ? '#6dff9a' : '#ff9a8a';
    ctx.font = 'bold 9px Segoe UI, system-ui, sans-serif';
    ctx.fillText(contextLabel, tx, y + 9);
  }

  ctx.fillStyle = '#e8eef4';
  ctx.font = 'bold 12px Segoe UI, system-ui, sans-serif';
  const nameY = contextLabel ? y + 22 : y + 13;
  ctx.fillText(name || '—', tx, nameY);

  const meterX = x + 8;
  const meterY = shootMode ? y + barH - 16 : y + barH - 10;
  const meterW = barW - 16;
  const meterH = shootMode ? 8 : 4;

  if (shootMode) {
    ctx.fillStyle = '#ffe066';
    ctx.font = 'bold 10px Segoe UI, system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('CHUTE  ·  segura K', meterX, meterY - 6);
  } else if (chargeAction === 'pass' && power > 0) {
    ctx.fillStyle = '#8ec8ff';
    ctx.font = 'bold 9px Segoe UI, system-ui, sans-serif';
    ctx.textAlign = side === 'left' ? 'left' : 'right';
    ctx.fillText('PASSE', tx, meterY - 5);
  } else if (chargeAction === 'cross' && power > 0) {
    ctx.fillStyle = '#c9a0ff';
    ctx.font = 'bold 9px Segoe UI, system-ui, sans-serif';
    ctx.textAlign = side === 'left' ? 'left' : 'right';
    ctx.fillText('CRUZ.', tx, meterY - 5);
  }

  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  ctx.fillRect(meterX, meterY, meterW, meterH);
  const fill = clamp(power, 0, 1);
  if (fill > 0) {
    const grad = ctx.createLinearGradient(meterX, 0, meterX + meterW, 0);
    if (shootMode || chargeAction === 'shoot') {
      grad.addColorStop(0, '#f5e64a');
      grad.addColorStop(0.55, '#f0a020');
      grad.addColorStop(1, '#e74c3c');
    } else if (chargeAction === 'cross') {
      grad.addColorStop(0, '#a078ff');
      grad.addColorStop(1, '#6a40d0');
    } else {
      grad.addColorStop(0, '#3dcf5a');
      grad.addColorStop(0.7, '#e8d44a');
      grad.addColorStop(1, '#e74c3c');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(meterX, meterY, meterW * fill, meterH);
    if (shootMode) {
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 1;
      ctx.strokeRect(meterX, meterY, meterW, meterH);
    }
  }
}

/** Classic WE-style power gauge floating near controlled player (shoot). */
function drawShootPowerNearPlayer(ctx, match, player) {
  if (!player || match.chargeAction !== 'shoot') return;
  const power = match.chargePower || 0;
  if (power <= 0) return;

  const sp = worldToScreen(player.x, player.y);
  const s = Math.max(0.55, sp.scale * 0.95);
  const barW = 56 * s;
  const barH = 7 * s;
  const bx = sp.x - barW / 2;
  const by = sp.y - 36 * s;

  // Label
  ctx.font = `bold ${Math.max(9, Math.floor(10 * s))}px Segoe UI, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillText('CHUTE', sp.x + 1, by - 2);
  ctx.fillStyle = '#ffe066';
  ctx.fillText('CHUTE', sp.x, by - 3);

  // Frame
  ctx.fillStyle = 'rgba(10,10,14,0.85)';
  ctx.fillRect(bx - 2, by - 2, barW + 4, barH + 4);
  ctx.strokeStyle = '#ffe066';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(bx - 2, by - 2, barW + 4, barH + 4);

  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(bx, by, barW, barH);

  const fill = clamp(power, 0, 1);
  const grad = ctx.createLinearGradient(bx, 0, bx + barW, 0);
  grad.addColorStop(0, '#f5e64a');
  grad.addColorStop(0.55, '#f0a020');
  grad.addColorStop(1, '#e74c3c');
  ctx.fillStyle = grad;
  ctx.fillRect(bx, by, barW * fill, barH);

  // Tick marks
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    const tx = bx + (barW * i) / 4;
    ctx.beginPath();
    ctx.moveTo(tx, by);
    ctx.lineTo(tx, by + barH);
    ctx.stroke();
  }
}

function controlStripAlpha(match) {
  if (match.helpPinned) return 1;
  const play = match.playAccum || 0;
  const boostUntil = match.hintBoostUntil || 0;
  if (play < boostUntil) return 1;
  // Fade after intro / boost
  if (play < 8) return 1;
  if (play < 12) return clamp(1 - (play - 8) / 4, 0.22, 1);
  return 0.22;
}

function drawControlStrip(ctx, canvas, match) {
  const alpha = controlStripAlpha(match);
  if (alpha < 0.05 && !match.helpPinned) return;

  const ctxMode = match.controlContext || 'attack';
  const pad = 8;
  const h = match.helpPinned ? 52 : 28;
  const y = 46;
  const x = canvas.width / 2 - 290;
  const w = 580;

  ctx.save();
  ctx.globalAlpha = alpha;

  ctx.fillStyle = 'rgba(8, 12, 16, 0.72)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle =
    ctxMode === 'attack' ? 'rgba(109,255,154,0.45)' : 'rgba(255,154,138,0.45)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x, y, w, h);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  const tag = ctxMode === 'attack' ? 'ATAQUE' : 'DEFESA';
  ctx.fillStyle = ctxMode === 'attack' ? '#6dff9a' : '#ff9a8a';
  ctx.font = 'bold 11px Segoe UI, system-ui, sans-serif';
  ctx.fillText(tag, x + pad, y + (match.helpPinned ? 14 : h / 2));

  ctx.fillStyle = '#e8eef7';
  ctx.font = '11px Segoe UI, system-ui, sans-serif';

  if (match.helpPinned) {
    ctx.fillText('L passe · K chute (segura) · O cruzamento · P sprint', x + 78, y + 14);
    ctx.fillText('Defesa: K desarme · ; carrinho · P sprint   |   H oculta', x + 78, y + 34);
  } else if (ctxMode === 'attack') {
    ctx.fillText('L passe · K chute (segura K) · O cruzamento · P sprint', x + 78, y + h / 2);
  } else {
    ctx.fillText('K desarme · ; carrinho · P sprint', x + 78, y + h / 2);
  }

  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(200,210,220,0.7)';
  ctx.font = '10px Segoe UI, system-ui, sans-serif';
  ctx.fillText(match.helpPinned ? '' : 'H dicas', x + w - pad, y + h / 2);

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

  drawPlayerBar(ctx, canvas, controlled?.name || 'Jogador', power, 'left', {
    contextLabel: ctxLabel,
    chargeAction: action,
    emphasizeShoot: action === 'shoot',
  });
  drawPlayerBar(ctx, canvas, opp?.name || '—', 0, 'right', {});

  // Floating shoot power over controlled player
  drawShootPowerNearPlayer(ctx, match, controlled);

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

  // Depth sort: players + ball (far → near)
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

  drawHud(ctx, canvas, match);
}
