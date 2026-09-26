/**
 * Futball 11 — match simulation (WE2002-spirited football).
 * Authoritative 2D pitch + ball height; render3d syncs visuals.
 */
import { FORMATION_442 } from './teams.js';
import {
  moveVector,
  consumePass,
  consumeShoot,
  consumeCross,
  consumeTackle,
  consumeSlide,
  wantsSprint,
  wantsPass,
  wantsShoot,
  wantsCross,
  isDown,
  resetLatches,
} from './input.js';

export const PITCH = {
  w: 1050,
  h: 680,
  goalW: 80,
  goalD: 24,
  boxW: 165,
  boxH: 403,
  sixW: 55,
  sixH: 183,
};

const PLAYER_NAMES = [
  'R. Silva', 'M. Costa', 'A. Lima', 'J. Santos', 'P. Rocha',
  'L. Alves', 'F. Dias', 'C. Nunes', 'D. Melo', 'T. Freitas',
  'N. Barros', 'G. Pinto', 'E. Castro', 'V. Ramos', 'H. Teixeira',
  'S. Duarte', 'B. Correia', 'I. Fonseca', 'O. Mendes', 'U. Peixoto',
  'K. Andrade', 'W. Braga',
];

const HALF_REAL_SEC = 75;
const HALF_GAME_MIN = 45;
const BALL_REST_Z = 2.9;
const BALL_GRAVITY = 480;
const HEAD_Z_MIN = 10;
const HEAD_Z_MAX = 27;
const MAX_BALL_XY = 780;
const GROUND_FRICTION = 0.978;
const AIR_DRAG = 0.992;
const BOUNCE_RESTITUTION = 0.48;

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function normalize(x, y) {
  const len = Math.hypot(x, y) || 1;
  return { x: x / len, y: y / len };
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function dot(ax, ay, bx, by) {
  return ax * bx + ay * by;
}

function attackDirOf(side) {
  return side === 'home' ? 1 : -1;
}

function oppGoalX(side) {
  return side === 'home' ? PITCH.w : 0;
}

function ownGoalX(side) {
  return side === 'home' ? 0 : PITCH.w;
}

function inPenaltyBox(x, y, side) {
  const gx = ownGoalX(side);
  const inX = side === 'home' ? x < PITCH.boxW : x > PITCH.w - PITCH.boxW;
  const inY = Math.abs(y - PITCH.h / 2) < PITCH.boxH / 2;
  return inX && inY;
}

function createPlayers(team, side, isHuman) {
  const players = [];
  const nameOffset = side === 'home' ? 0 : 11;
  for (let i = 0; i < FORMATION_442.length; i++) {
    const slot = FORMATION_442[i];
    const x = side === 'home' ? slot.x * PITCH.w : (1 - slot.x) * PITCH.w;
    const y = slot.y * PITCH.h;
    players.push({
      id: `${side}-${i}`,
      teamSide: side,
      team,
      role: slot.role,
      isGK: slot.role === 'GK',
      isHumanSide: isHuman,
      name: PLAYER_NAMES[(nameOffset + i) % PLAYER_NAMES.length],
      x,
      y,
      vx: 0,
      vy: 0,
      homeX: x,
      homeY: y,
      baseSpeed: slot.role === 'GK' ? 140 : 168 + (i % 4) * 7,
      speed: 168,
      radius: slot.role === 'GK' ? 12 : 11,
      stamina: 1,
      cool: 0,
      sliding: 0,
      down: 0,
      facing: side === 'home' ? 0 : Math.PI,
      animPhase: (i * 1.7 + nameOffset) % 6.28,
      number: i + 1,
      kickTimer: 0,
      runTarget: null,
      markId: null,
      touchSkill: 0.55 + (i % 5) * 0.06,
    });
    players[players.length - 1].speed = players[players.length - 1].baseSpeed;
  }
  return players;
}

export function createMatch(homeTeam, awayTeam) {
  const home = createPlayers(homeTeam, 'home', true);
  const away = createPlayers(awayTeam, 'away', false);
  const match = {
    homeTeam,
    awayTeam,
    players: [...home, ...away],
    ball: {
      x: PITCH.w / 2,
      y: PITCH.h / 2,
      z: BALL_REST_Z,
      vx: 0,
      vy: 0,
      vz: 0,
      r: 7,
      owner: null,
      lastTouch: null,
      aerial: false,
      spin: 0,
      looseUntil: 0,
      passReceiverId: null,
    },
    headerReady: false,
    controlledId: home.find((p) => p.role === 'ST').id,
    score: { home: 0, away: 0 },
    half: 1,
    clockSec: 0,
    realElapsed: 0,
    phase: 'kickoff',
    phaseTimer: 1.5,
    kickoffSide: 'home',
    setPiece: null, // { type, side, x, y }
    message: 'COMEÇA O JOGO!',
    lastPassTime: 0,
    chargePower: 0,
    chargeAction: null,
    controlContext: 'attack',
    hintBoostUntil: 10,
    helpPinned: false,
    _helpLatch: false,
    playAccum: 0,
    _headerMsgT: 0,
    _switchLock: 0,
    _lastControlledId: null,
  };
  resetLatches();
  placeKickoff(match, 'home');
  return match;
}

function resetBallAt(match, x, y, owner = null) {
  const b = match.ball;
  b.x = x;
  b.y = y;
  b.z = BALL_REST_Z;
  b.vx = 0;
  b.vy = 0;
  b.vz = 0;
  b.spin = 0;
  b.aerial = false;
  b.owner = owner;
  b.looseUntil = 0;
  b.passReceiverId = null;
}

function placeKickoff(match, side) {
  match.phase = 'kickoff';
  match.phaseTimer = 1.6;
  match.kickoffSide = side;
  match.setPiece = null;
  match.message = side === 'home' ? 'SAÍDA DE BOLA' : 'SAÍDA DE BOLA (ADVERSÁRIO)';
  match.chargePower = 0;
  match.chargeAction = null;
  match.headerReady = false;
  resetBallAt(match, PITCH.w / 2, PITCH.h / 2, null);

  for (const p of match.players) {
    const slot = FORMATION_442[parseInt(p.id.split('-')[1], 10)];
    if (p.teamSide === 'home') {
      p.x = slot.x * PITCH.w;
      p.y = slot.y * PITCH.h;
    } else {
      p.x = (1 - slot.x) * PITCH.w;
      p.y = slot.y * PITCH.h;
    }
    if (p.teamSide !== side && !p.isGK) {
      const mid = PITCH.w / 2;
      if (p.teamSide === 'home' && p.x > mid - 55) p.x = mid - 65;
      if (p.teamSide === 'away' && p.x < mid + 55) p.x = mid + 65;
    }
    p.vx = 0;
    p.vy = 0;
    p.homeX = p.x;
    p.homeY = p.y;
    p.runTarget = null;
    p.sliding = 0;
    p.down = 0;
    p.cool = 0;
  }

  const takers = match.players.filter((p) => p.teamSide === side && p.role === 'ST');
  const taker = takers[0];
  if (taker) {
    taker.x = PITCH.w / 2 + (side === 'home' ? -18 : 18);
    taker.y = PITCH.h / 2;
    match.ball.owner = taker;
    match.ball.lastTouch = taker;
    if (side === 'home') match.controlledId = taker.id;
  }
}

function placeSetPiece(match, type, forSide, x, y) {
  match.phase = type; // 'throwin' | 'goalkick' | 'corner'
  match.phaseTimer = 1.4;
  match.setPiece = { type, side: forSide, x, y };
  match.chargePower = 0;
  match.chargeAction = null;
  match.headerReady = false;

  const labels = {
    throwin: 'LATERAL',
    goalkick: 'TIRO DE META',
    corner: 'ESCANTEIO',
  };
  match.message = labels[type] || '';

  // Soft reset shape toward set piece
  for (const p of match.players) {
    p.vx = 0;
    p.vy = 0;
    p.sliding = 0;
    p.runTarget = null;
    if (p.isGK) continue;
    const slot = FORMATION_442[parseInt(p.id.split('-')[1], 10)];
    let bx = p.teamSide === 'home' ? slot.x * PITCH.w : (1 - slot.x) * PITCH.w;
    let by = slot.y * PITCH.h;
    // Compress toward ball side a bit
    bx = lerp(bx, x, 0.22);
    by = lerp(by, y, 0.18);
    p.x = clamp(bx, 20, PITCH.w - 20);
    p.y = clamp(by, 24, PITCH.h - 24);
  }

  let taker = null;
  if (type === 'goalkick') {
    taker = match.players.find((p) => p.teamSide === forSide && p.isGK);
    if (taker) {
      taker.x = forSide === 'home' ? 28 : PITCH.w - 28;
      taker.y = PITCH.h / 2;
    }
  } else if (type === 'corner') {
    const wing = y < PITCH.h / 2 ? 'RM' : 'LM';
    taker =
      match.players.find((p) => p.teamSide === forSide && p.role === wing) ||
      match.players.find((p) => p.teamSide === forSide && (p.role === 'RB' || p.role === 'LB'));
    if (taker) {
      taker.x = x + (forSide === 'home' ? -12 : 12);
      taker.y = clamp(y + (y < PITCH.h / 2 ? 14 : -14), 20, PITCH.h - 20);
    }
  } else {
    // throw-in: nearest outfield
    let bestD = Infinity;
    for (const p of match.players) {
      if (p.teamSide !== forSide || p.isGK) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) {
        bestD = d;
        taker = p;
      }
    }
    if (taker) {
      taker.x = clamp(x + (x < 20 ? 14 : -14), 16, PITCH.w - 16);
      taker.y = clamp(y, 18, PITCH.h - 18);
    }
  }

  resetBallAt(match, x, y, taker);
  if (taker) {
    match.ball.lastTouch = taker;
    if (taker.isHumanSide && !taker.isGK) match.controlledId = taker.id;
    if (taker.isGK && forSide === 'home') {
      // keep controlled as nearest outfield for throw-like feel after GK kick
      const near = match.players
        .filter((p) => p.isHumanSide && !p.isGK)
        .sort((a, b) => dist(a, match.ball) - dist(b, match.ball))[0];
      if (near) match.controlledId = near.id;
    }
  }
}

function gameClockDisplay(match) {
  const progress = match.realElapsed / HALF_REAL_SEC;
  const mins = Math.floor(progress * HALF_GAME_MIN);
  const secs = Math.floor((progress * HALF_GAME_MIN - mins) * 60);
  const base = match.half === 1 ? 0 : 45;
  const m = base + Math.min(mins, HALF_GAME_MIN);
  const s = mins >= HALF_GAME_MIN ? 0 : secs;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function getControlled(match) {
  return match.players.find((p) => p.id === match.controlledId);
}

function facingVector(player) {
  const spd = Math.hypot(player.vx || 0, player.vy || 0);
  if (spd > 16) return normalize(player.vx, player.vy);
  const f = player.facing ?? (player.teamSide === 'home' ? 0 : Math.PI);
  return { x: Math.cos(f), y: Math.sin(f) };
}

function openness(match, player) {
  let minOpp = 420;
  for (const o of match.players) {
    if (o.teamSide === player.teamSide) continue;
    minOpp = Math.min(minOpp, dist(o, player));
  }
  return clamp(minOpp / 130, 0, 1);
}

function nearestTeammate(match, player, excludeId) {
  let best = null;
  let bestD = Infinity;
  for (const p of match.players) {
    if (p.teamSide !== player.teamSide || p.id === player.id || p.id === excludeId) continue;
    const d = dist(p, player);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

function bestPassTarget(match, player) {
  const ad = attackDirOf(player.teamSide);
  let best = null;
  let bestScore = -Infinity;
  for (const p of match.players) {
    if (p.teamSide !== player.teamSide || p.id === player.id || p.isGK) continue;
    const d = dist(p, player);
    if (d < 36 || d > 360) continue;
    const forward = (p.x - player.x) * ad;
    const score = forward * 1.15 + openness(match, p) * 90 - d * 0.12;
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }
  return best || nearestTeammate(match, player);
}

/**
 * Facing-cone pass target with lead preference for runners into space.
 */
function bestPassTargetFacing(match, player, throughBias = 0) {
  const face = facingVector(player);
  const cosHalf = Math.cos((60 * Math.PI) / 180);
  const ad = attackDirOf(player.teamSide);
  let best = null;
  let bestScore = -Infinity;

  for (const p of match.players) {
    if (p.teamSide !== player.teamSide || p.id === player.id || p.isGK) continue;
    // Aim at predicted position
    const leadT = 0.28 + throughBias * 0.45;
    const predX = p.x + p.vx * leadT + (p.runTarget ? (p.runTarget.x - p.x) * 0.15 : 0);
    const predY = p.y + p.vy * leadT;
    const dx = predX - player.x;
    const dy = predY - player.y;
    const d = Math.hypot(dx, dy);
    if (d < 28 || d > 420) continue;
    const nd = normalize(dx, dy);
    const align = nd.x * face.x + nd.y * face.y;
    if (align < cosHalf) continue;
    const forward = dx * ad;
    const runner =
      Math.hypot(p.vx, p.vy) > 40 || (p.runTarget && p.runTarget.t > 0) ? 1 : 0;
    const spaceAhead = openness(match, { x: predX + ad * 40, y: predY });
    const score =
      align * 120 +
      forward * (0.9 + throughBias) +
      openness(match, p) * 70 +
      runner * 35 * (0.5 + throughBias) +
      spaceAhead * 50 * throughBias -
      d * 0.1;
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }
  if (best) return best;
  return bestPassTarget(match, player) || nearestTeammate(match, player);
}

function clampBallSpeed(ball) {
  const s = Math.hypot(ball.vx, ball.vy);
  if (s > MAX_BALL_XY) {
    const n = normalize(ball.vx, ball.vy);
    ball.vx = n.x * MAX_BALL_XY;
    ball.vy = n.y * MAX_BALL_XY;
  }
}

function releaseBall(match, player, speed, aimX, aimY, opts = {}) {
  const ball = match.ball;
  const loft = opts.loft || 0;
  const startZ = opts.startZ != null ? opts.startZ : loft > 0 ? BALL_REST_Z + 4 : BALL_REST_Z;
  const n = normalize(aimX - player.x, aimY - player.y);
  // Side spin from facing vs aim (light curve)
  const face = facingVector(player);
  const cross = face.x * n.y - face.y * n.x;
  ball.owner = null;
  ball.x = player.x + n.x * (player.radius + ball.r + 3);
  ball.y = player.y + n.y * (player.radius + ball.r + 3);
  ball.z = startZ;
  ball.vx = n.x * speed;
  ball.vy = n.y * speed;
  ball.vz = loft;
  ball.spin = clamp(cross * 55 + (opts.spin || 0), -90, 90);
  ball.aerial = loft > 35 || startZ > BALL_REST_Z + 5;
  ball.lastTouch = player;
  ball.looseUntil = match.playAccum + (opts.looseTime || 0.18);
  ball.passReceiverId = opts.receiverId || null;
  player.cool = opts.cool != null ? opts.cool : 0.22;
  player.kickTimer = 0.34;
  match.headerReady = false;
  clampBallSpeed(ball);
}

function tryPass(match, player, through = false, powerMul = 0.55) {
  // High charge + forward facing → through-ball bias
  const face = facingVector(player);
  const ad = attackDirOf(player.teamSide);
  const forwardFace = face.x * ad;
  const throughBias = through || (powerMul > 0.72 && forwardFace > 0.55) ? 1 : powerMul > 0.55 ? 0.35 : 0;
  const target = bestPassTargetFacing(match, player, throughBias);
  if (!target) return;

  const leadT = 0.22 + throughBias * 0.5 + powerMul * 0.2;
  const aimX = target.x + target.vx * leadT + ad * (8 + throughBias * 48);
  const aimY = target.y + target.vy * leadT;
  const d = Math.hypot(aimX - player.x, aimY - player.y);
  // Power maps to distance — WE-weighty, not laser
  const mul = clamp(0.42 + powerMul * 0.9, 0.42, 1.28);
  const base = throughBias > 0.7 ? 300 + d * 0.55 : 250 + d * 0.48;
  const speed = clamp(base * mul, 180, 620);
  const loft = throughBias > 0.7 ? 18 + powerMul * 25 : powerMul > 0.85 ? 12 : 0;
  releaseBall(match, player, speed, aimX, aimY, {
    loft,
    startZ: BALL_REST_Z + (loft > 0 ? 3 : 0),
    receiverId: target.id,
    looseTime: 0.16,
  });
  match.lastPassTime = match.playAccum;
  // Teammate makes a supporting run if through
  if (throughBias > 0.5) {
    target.runTarget = {
      x: clamp(aimX + ad * 30, 30, PITCH.w - 30),
      y: clamp(aimY, 30, PITCH.h - 30),
      t: 1.6,
    };
  }
}

function tryShoot(match, player, powerMul = 0.65) {
  const goalX = oppGoalX(player.teamSide);
  const goalCy = PITCH.h / 2;
  const face = facingVector(player);
  // Placement vs power: low power hugs facing toward near post option
  const angleOff = Math.atan2(player.y - goalCy, goalX - player.x);
  const faceAng = Math.atan2(face.y, face.x);
  let aimBias = (faceAng - angleOff) * (1.1 - powerMul * 0.7);
  // Harder from wide angles
  const toGoal = normalize(goalX - player.x, goalCy - player.y);
  const approach = Math.abs(toGoal.x);
  const widePenalty = clamp(1.15 - approach, 0, 0.7);
  const scatter = (Math.random() - 0.5) * (28 + powerMul * 42 + widePenalty * 50);
  const aimY = goalCy + Math.sin(aimBias) * 36 + scatter;
  const d = Math.abs(goalX - player.x);
  const mul = clamp(0.48 + powerMul * 0.95, 0.48, 1.38);
  const power = clamp(440 + (1 - d / PITCH.w) * 160 - widePenalty * 80, 360, 700) * mul;
  const loft = 22 + powerMul * 48 + widePenalty * 20;
  releaseBall(match, player, power, goalX, clamp(aimY, goalCy - PITCH.goalW * 0.55, goalCy + PITCH.goalW * 0.55), {
    loft,
    startZ: BALL_REST_Z + 4,
    cool: 0.28,
    looseTime: 0.2,
  });
}

function tryCross(match, player, powerMul = 0.7) {
  const ad = attackDirOf(player.teamSide);
  const boxX = player.teamSide === 'home' ? PITCH.w - PITCH.boxW * 0.45 : PITCH.boxW * 0.45;
  const boxYMin = PITCH.h / 2 - PITCH.boxH * 0.4;
  const boxYMax = PITCH.h / 2 + PITCH.boxH * 0.4;
  const farPostY =
    player.y < PITCH.h / 2 ? PITCH.h / 2 + PITCH.goalW * 0.4 : PITCH.h / 2 - PITCH.goalW * 0.4;

  let target = null;
  let bestScore = -Infinity;
  for (const p of match.players) {
    if (p.teamSide !== player.teamSide || p.id === player.id || p.isGK) continue;
    const inBoxX =
      player.teamSide === 'home' ? p.x > PITCH.w - PITCH.boxW - 60 : p.x < PITCH.boxW + 60;
    const nearBoxY = p.y > boxYMin - 60 && p.y < boxYMax + 60;
    const forward = (p.x - player.x) * ad;
    if (forward < 30) continue;
    const score =
      (inBoxX ? 150 : 20) +
      (nearBoxY ? 80 : 0) +
      (40 - Math.abs(p.y - farPostY) * 0.12) +
      forward * 0.5 -
      dist(p, player) * 0.07 +
      openness(match, p) * 40;
    if (score > bestScore) {
      bestScore = score;
      target = p;
    }
  }

  // Trigger box runs for strikers / far midfielder
  for (const p of match.players) {
    if (p.teamSide !== player.teamSide || p.isGK || p.id === player.id) continue;
    if (p.role === 'ST' || p.role === 'CM' || p.role === 'RM' || p.role === 'LM') {
      const runY =
        p.role === 'ST'
          ? lerp(p.y, farPostY, 0.55)
          : lerp(p.y, player.y < PITCH.h / 2 ? boxYMax - 40 : boxYMin + 40, 0.4);
      p.runTarget = {
        x: clamp(boxX + ad * (p.role === 'ST' ? 10 : -20), 40, PITCH.w - 40),
        y: clamp(runY, boxYMin, boxYMax),
        t: 2.2,
      };
    }
  }

  let aimX;
  let aimY;
  if (target) {
    aimX = target.x + ad * 22;
    aimY = clamp(target.y + (farPostY - target.y) * 0.25, boxYMin, boxYMax);
  } else {
    aimX = boxX;
    aimY = clamp(farPostY, boxYMin, boxYMax);
  }

  const d = Math.hypot(aimX - player.x, aimY - player.y);
  const mul = clamp(0.52 + powerMul * 0.88, 0.52, 1.32);
  const speed = (185 + d * 0.38) * mul;
  const loft = clamp(220 + d * 0.2 + powerMul * 95, 220, 380);
  releaseBall(match, player, speed, aimX, aimY, {
    loft,
    startZ: BALL_REST_Z + 9,
    receiverId: target ? target.id : null,
    looseTime: 0.25,
    cool: 0.26,
  });
}

function canHeader(match, player) {
  const ball = match.ball;
  if (ball.owner) return false;
  if (player.cool > 0 || player.sliding > 0 || player.down > 0) return false;
  const z = ball.z ?? BALL_REST_Z;
  if (z < HEAD_Z_MIN || z > HEAD_Z_MAX) return false;
  return dist(player, ball) < player.radius + 28;
}

function tryHeader(match, player) {
  const ball = match.ball;
  if (!canHeader(match, player)) return false;
  const ownX = ownGoalX(player.teamSide);
  const oppX = oppGoalX(player.teamSide);
  const ad = attackDirOf(player.teamSide);
  const face = facingVector(player);
  const nearOwnBox = Math.abs(player.x - ownX) < PITCH.boxW + 90;
  const nearOppBox = Math.abs(player.x - oppX) < PITCH.boxW + 110;

  let aimX;
  let aimY;
  let speed;
  let loft;
  if (nearOwnBox && (!ball.lastTouch || ball.lastTouch.teamSide !== player.teamSide)) {
    // Clearance — along facing / away from goal
    aimX = player.x + (face.x * ad > 0 ? face.x : ad) * 300;
    aimY = player.y + face.y * 120 + (Math.random() - 0.5) * 80;
    speed = 360;
    loft = 230;
    match.message = 'CORTE DE CABEÇA!';
  } else if (nearOppBox) {
    // At goal — directional by facing
    aimX = oppX;
    aimY = PITCH.h / 2 + face.y * 55 + (Math.random() - 0.5) * 28;
    speed = 400 + Math.abs(face.x) * 40;
    loft = 45;
    match.message = 'CABECEIO!';
  } else {
    aimX = player.x + ad * 180 + face.x * 40;
    aimY = player.y + face.y * 80;
    speed = 320;
    loft = 110;
    match.message = 'CABECEIO!';
  }

  const n = normalize(aimX - player.x, aimY - player.y);
  ball.owner = null;
  ball.x = player.x + n.x * (player.radius + 5);
  ball.y = player.y + n.y * (player.radius + 5);
  ball.z = clamp(ball.z, HEAD_Z_MIN, HEAD_Z_MAX);
  ball.vx = n.x * speed;
  ball.vy = n.y * speed;
  ball.vz = loft;
  ball.spin = 0;
  ball.aerial = true;
  ball.lastTouch = player;
  ball.looseUntil = match.playAccum + 0.2;
  player.cool = 0.32;
  player.kickTimer = 0.3;
  match.headerReady = false;
  match._headerMsgT = 0.9;
  return true;
}

function humanNearBall(match, player) {
  const ball = match.ball;
  if (ball.owner === player) return true;
  if (!ball.owner && dist(player, ball) < player.radius + ball.r + 16) return true;
  return false;
}

/** Standing tackle — timing + approach angle matter. */
function tryStandingTackle(match, player) {
  if (player.cool > 0 || player.sliding > 0 || player.down > 0) return;
  const ball = match.ball;
  const owner = ball.owner;
  player.cool = 0.32;
  player.kickTimer = 0.2;

  if (owner && owner.teamSide !== player.teamSide) {
    const d = dist(player, owner);
    const reach = player.radius + owner.radius + 12;
    if (d > reach) {
      player.down = Math.max(player.down, 0.12);
      return;
    }
    const toBall = normalize(owner.x - player.x, owner.y - player.y);
    const face = facingVector(player);
    const angle = clamp(dot(face.x, face.y, toBall.x, toBall.y), -1, 1);
    const close = 1 - d / reach;
    const chance = clamp(0.28 + close * 0.4 + Math.max(0, angle) * 0.32, 0.15, 0.82);
    if (Math.random() < chance) {
      // Clean poke — ball loose slightly ahead of tackler
      ball.owner = null;
      ball.lastTouch = player;
      ball.x = player.x + face.x * 16;
      ball.y = player.y + face.y * 16;
      ball.vx = face.x * 90 + (Math.random() - 0.5) * 40;
      ball.vy = face.y * 90 + (Math.random() - 0.5) * 40;
      ball.vz = 20;
      ball.looseUntil = match.playAccum + 0.12;
      owner.cool = 0.4;
      owner.down = 0.22;
      if (player.isHumanSide && !player.isGK) match.controlledId = player.id;
    } else if (Math.random() < 0.45) {
      // Fail — stumble
      player.down = 0.28;
    } else {
      // Weak contact — deflect ball slightly
      if (ball.owner === owner) {
        ball.owner = null;
        ball.vx += (Math.random() - 0.5) * 120;
        ball.vy += (Math.random() - 0.5) * 120;
        ball.looseUntil = match.playAccum + 0.1;
      }
      owner.cool = 0.12;
    }
    return;
  }

  if (!owner && (ball.z ?? BALL_REST_Z) <= BALL_REST_Z + 8) {
    const d = dist(player, ball);
    if (d < player.radius + ball.r + 14) {
      attemptFirstTouch(match, player, true);
    }
  }
}

function trySlideTackle(match, player) {
  if (player.cool > 0 || player.sliding > 0 || player.down > 0) return;
  const ball = match.ball;
  const aim = ball.owner || ball;
  const n = normalize(aim.x - player.x, aim.y - player.y);
  const burst = player.speed * 2.35;
  player.vx = n.x * burst;
  player.vy = n.y * burst;
  player.sliding = 0.48;
  player.cool = 0.95;
  player._slideHit = false;
  player.stamina = clamp(player.stamina - 0.04, 0.25, 1);
}

function updateSlide(match, player, dt) {
  if (!(player.sliding > 0)) return;
  player.sliding -= dt;
  const ball = match.ball;
  const aim = ball.owner || ball;
  const n = normalize(aim.x - player.x, aim.y - player.y);
  const spd = Math.hypot(player.vx, player.vy);
  if (spd < player.speed * 1.3) {
    player.vx = n.x * player.speed * 1.75;
    player.vy = n.y * player.speed * 1.75;
  }

  if (!player._slideHit) {
    const owner = ball.owner;
    if (owner && owner.teamSide !== player.teamSide) {
      const d = dist(player, owner);
      if (d < player.radius + owner.radius + 30) {
        player._slideHit = true;
        const toO = normalize(owner.x - player.x, owner.y - player.y);
        const face = facingVector(player);
        const align = dot(face.x, face.y, toO.x, toO.y);
        const chance = clamp(0.35 + Math.max(0, align) * 0.35, 0.25, 0.75);
        if (Math.random() < chance) {
          ball.owner = null;
          ball.lastTouch = player;
          ball.vx = face.x * 140;
          ball.vy = face.y * 140;
          ball.vz = 30;
          ball.looseUntil = match.playAccum + 0.15;
          owner.down = 0.65;
          owner.cool = 0.55;
          if (player.isHumanSide && !player.isGK) match.controlledId = player.id;
        } else {
          // Miss — foul-ish, opponent keeps / stumbles lightly
          owner.cool = 0.18;
          player.down = Math.max(player.down, 0.35);
        }
      }
    } else if (!owner && dist(player, ball) < player.radius + ball.r + 24) {
      player._slideHit = true;
      ball.owner = null;
      ball.lastTouch = player;
      const face = facingVector(player);
      ball.vx = face.x * 110 + ball.vx * 0.3;
      ball.vy = face.y * 110 + ball.vy * 0.3;
      ball.looseUntil = match.playAccum + 0.1;
      if (player.isHumanSide && !player.isGK) match.controlledId = player.id;
    }
  }

  if (player.sliding <= 0) {
    player.sliding = 0;
    if (Math.random() < 0.5 || !player._slideHit) {
      player.down = Math.max(player.down, player._slideHit ? 0.5 : 0.8);
    } else {
      player.cool = Math.max(player.cool, 0.45);
    }
    player._slideHit = false;
  }
}

/**
 * First touch — trap vs bobble based on approach speed/angle.
 * Returns true if player gained control.
 */
function attemptFirstTouch(match, player, poke = false) {
  const ball = match.ball;
  if (ball.owner) return false;
  if (match.playAccum < (ball.looseUntil || 0) && ball.lastTouch === player) return false;
  if (player.cool > 0 || player.down > 0 || player.sliding > 0) return false;

  const z = ball.z ?? BALL_REST_Z;
  if (z > BALL_REST_Z + 9 && !player.isGK) return false;

  const d = dist(player, ball);
  const reach = player.radius + ball.r + (player.isGK ? 12 : poke ? 10 : 5);
  if (d > reach) return false;

  const relVx = ball.vx - player.vx;
  const relVy = ball.vy - player.vy;
  const relSpd = Math.hypot(relVx, relVy);
  const toBall = normalize(ball.x - player.x, ball.y - player.y);
  const face = facingVector(player);
  const approach = dot(face.x, face.y, toBall.x, toBall.y);
  const skill = player.touchSkill || 0.6;

  // Heavy ball / bad angle → bobble (deflection, no ownership)
  const trapChance = clamp(
    0.35 + skill * 0.4 + Math.max(0, approach) * 0.25 - relSpd / 900 - (z - BALL_REST_Z) * 0.03,
    0.08,
    0.95,
  );

  if (!poke && relSpd > 320 && Math.random() > trapChance) {
    // Bobble — deflect
    ball.vx = ball.vx * 0.35 + face.x * 60 + (Math.random() - 0.5) * 80;
    ball.vy = ball.vy * 0.35 + face.y * 60 + (Math.random() - 0.5) * 80;
    ball.vz = 40 + Math.random() * 40;
    ball.z = Math.max(ball.z, BALL_REST_Z + 2);
    ball.lastTouch = player;
    ball.looseUntil = match.playAccum + 0.2;
    player.cool = 0.15;
    return false;
  }

  if (Math.random() > trapChance && !player.isGK) {
    // Soft bobble into dribble path
    ball.owner = null;
    ball.x = player.x + face.x * (player.radius + 10);
    ball.y = player.y + face.y * (player.radius + 10);
    ball.vx = face.x * (70 + relSpd * 0.15);
    ball.vy = face.y * (70 + relSpd * 0.15);
    ball.vz = 15;
    ball.lastTouch = player;
    ball.looseUntil = match.playAccum + 0.14;
    player.cool = 0.12;
    return false;
  }

  // Clean trap
  ball.owner = player;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  ball.z = BALL_REST_Z;
  ball.spin = 0;
  ball.aerial = false;
  ball.lastTouch = player;
  ball.passReceiverId = null;
  if (player.isHumanSide && !player.isGK) match.controlledId = player.id;
  if (player.isGK) player.cool = 0.4;
  return true;
}

function updateChargeAction(match, player, sprint, dt) {
  const passDown = wantsPass();
  const shootDown = wantsShoot();
  const crossDown = wantsCross();

  if (shootDown || passDown || crossDown) {
    const action = shootDown ? 'shoot' : crossDown ? 'cross' : 'pass';
    if (match.chargeAction !== action) {
      match.chargeAction = action;
      match.chargePower = 0.1;
    } else {
      const rate = action === 'shoot' ? 0.9 : action === 'cross' ? 1.15 : 1.3;
      match.chargePower = clamp(match.chargePower + dt * rate, 0, 1);
    }
    consumePass();
    consumeShoot();
    consumeCross();
    return;
  }

  if (match.chargeAction && match.chargePower > 0) {
    const pow = match.chargePower;
    const action = match.chargeAction;
    match.chargePower = 0;
    match.chargeAction = null;
    if (action === 'shoot') tryShoot(match, player, pow);
    else if (action === 'cross') tryCross(match, player, pow);
    else tryPass(match, player, false, pow);
    return;
  }

  match.chargePower = 0;
  match.chargeAction = null;
}

function updateHuman(match, dt) {
  const player = getControlled(match);
  if (!player || !player.isHumanSide) return;

  if (player.down > 0) {
    player.vx = 0;
    player.vy = 0;
    match.chargePower = 0;
    match.chargeAction = null;
    consumePass();
    consumeShoot();
    consumeCross();
    consumeTackle();
    consumeSlide();
    return;
  }

  if (player.sliding > 0) {
    match.chargePower = 0;
    match.chargeAction = null;
    consumePass();
    consumeShoot();
    consumeCross();
    consumeTackle();
    consumeSlide();
    return;
  }

  const mv = moveVector();
  const sprint = wantsSprint() && !player.isGK;
  const defending =
    match.ball.owner && match.ball.owner.teamSide !== player.teamSide;
  // Jockey: slower when defending without sprint
  let spdMul = 1;
  if (defending && !sprint) spdMul = 0.7;
  else if (sprint) spdMul = 1.32;
  const spd = player.speed * spdMul * (0.55 + 0.45 * player.stamina);

  player.vx = mv.x * spd;
  player.vy = mv.y * spd;

  if (sprint && (Math.abs(mv.x) > 0.1 || Math.abs(mv.y) > 0.1)) {
    player.stamina = clamp(player.stamina - dt * 0.085, 0.28, 1);
  } else {
    player.stamina = clamp(player.stamina + dt * 0.045, 0.28, 1);
  }

  const withBall =
    match.ball.owner === player ||
    (humanNearBall(match, player) &&
      (!match.ball.owner || match.ball.owner.teamSide === player.teamSide));

  match.headerReady = false;

  // Set pieces: allow pass/cross/shoot from taker
  const setPhases = ['kickoff', 'throwin', 'goalkick', 'corner'];
  const onSetPiece = setPhases.includes(match.phase);

  if (match.ball.owner === player) {
    updateChargeAction(match, player, sprint, dt);
    // Sprint dribble risk — occasional heavy touch
    if (sprint && Math.hypot(player.vx, player.vy) > 120 && Math.random() < dt * 0.55) {
      maybeHeavyDribbleTouch(match, player);
    }
  } else if (!match.ball.owner && canHeader(match, player)) {
    match.headerReady = true;
    match.chargePower = 0;
    match.chargeAction = null;
    if (consumeShoot()) tryHeader(match, player);
    consumePass();
    consumeCross();
    consumeTackle();
    consumeSlide();
  } else if (withBall && !match.ball.owner) {
    if ((match.ball.z ?? BALL_REST_Z) <= BALL_REST_Z + 7) {
      if (wantsShoot() || wantsPass() || wantsCross()) {
        attemptFirstTouch(match, player, true);
        consumePass();
        consumeShoot();
        consumeCross();
      } else {
        match.chargePower = 0;
        match.chargeAction = null;
        if (consumeTackle()) tryStandingTackle(match, player);
        if (consumeSlide()) trySlideTackle(match, player);
        consumePass();
        consumeCross();
      }
    } else {
      match.chargePower = 0;
      match.chargeAction = null;
      consumePass();
      consumeShoot();
      consumeCross();
    }
  } else {
    match.chargePower = 0;
    match.chargeAction = null;
    if (consumeTackle()) tryStandingTackle(match, player);
    if (consumeSlide()) trySlideTackle(match, player);
    consumePass();
    consumeShoot();
    consumeCross();
  }

  if (onSetPiece && match.ball.owner === player && (match.chargeAction || false)) {
    // once ball released, phase goes to play in updateBall/release
  }
}

function maybeHeavyDribbleTouch(match, player) {
  const ball = match.ball;
  if (ball.owner !== player) return;
  const face = facingVector(player);
  ball.owner = null;
  ball.x = player.x + face.x * (player.radius + 14);
  ball.y = player.y + face.y * (player.radius + 14);
  ball.vx = face.x * (130 + Math.random() * 40) + player.vx * 0.4;
  ball.vy = face.y * (130 + Math.random() * 40) + player.vy * 0.4;
  ball.vz = 25;
  ball.lastTouch = player;
  ball.looseUntil = match.playAccum + 0.22;
  player.cool = 0.1;
}

/* ───────────── AI ───────────── */

function seek(p, tx, ty, speed) {
  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  if (d < 4) {
    p.vx *= 0.5;
    p.vy *= 0.5;
    return;
  }
  const n = normalize(dx, dy);
  // Turn rate limit — WE weighty, not instant spin
  const cur = Math.hypot(p.vx, p.vy);
  const desiredX = n.x * speed;
  const desiredY = n.y * speed;
  const blend = cur > 30 ? 0.18 : 0.28;
  p.vx = lerp(p.vx, desiredX, blend);
  p.vy = lerp(p.vy, desiredY, blend);
}

function isClosestToBall(match, p) {
  const d = dist(p, match.ball);
  for (const o of match.players) {
    if (o.teamSide !== p.teamSide || o.id === p.id || o.isGK) continue;
    if (dist(o, match.ball) + 8 < d) return false;
  }
  return true;
}

function isSecondClosestToBall(match, p) {
  const mine = dist(p, match.ball);
  let closer = 0;
  for (const o of match.players) {
    if (o.teamSide !== p.teamSide || o.id === p.id || o.isGK) continue;
    if (dist(o, match.ball) + 6 < mine) closer += 1;
  }
  return closer === 1;
}

function shapeTarget(match, p, teamHasBall) {
  const ball = match.ball;
  const ad = attackDirOf(p.teamSide);
  let shiftX = 0;
  if (teamHasBall) {
    const push =
      p.role === 'ST' ? 70 :
      p.role === 'RM' || p.role === 'LM' ? 45 :
      p.role === 'CM' ? 35 :
      p.role === 'RB' || p.role === 'LB' ? 28 : 12;
    shiftX = ad * push;
  } else {
    // Compact toward ball side without collapsing
    shiftX = (ball.x - PITCH.w / 2) * 0.2;
    if (p.teamSide === 'away') shiftX *= 0.85;
    // Drop ST deeper when defending
    if (p.role === 'ST') shiftX -= ad * 40;
  }

  // Width: hold lanes; STs can drift diagonally when attacking
  let lanePull = 0.1;
  if (p.role === 'GK') lanePull = 0.4;
  else if (p.role === 'ST' && teamHasBall) lanePull = 0.22;
  else if (p.role === 'RB' || p.role === 'LB') lanePull = 0.08;

  let ty = lerp(p.homeY, ball.y, lanePull);
  let tx = p.homeX + shiftX;

  if (teamHasBall && (p.role === 'ST')) {
    // Diagonal run lane toward far post channel
    const far = p.homeY < PITCH.h / 2 ? PITCH.h * 0.62 : PITCH.h * 0.38;
    ty = lerp(ty, far, 0.25);
  }
  if (teamHasBall && (p.role === 'RB' || p.role === 'LB') && Math.random() < 0.002) {
    // Occasional overlap trigger
    p.runTarget = {
      x: clamp(p.x + ad * 120, 40, PITCH.w - 40),
      y: p.role === 'RB' ? Math.min(p.y, 80) : Math.max(p.y, PITCH.h - 80),
      t: 2.5,
    };
  }

  // Mark: CBs pick nearest unmarked ST
  if (!teamHasBall && (p.role === 'CB' || p.role === 'RB' || p.role === 'LB')) {
    const threat = findMarkTarget(match, p);
    if (threat) {
      tx = lerp(tx, threat.x - ad * 18, 0.45);
      ty = lerp(ty, threat.y, 0.5);
      p.markId = threat.id;
    }
  }

  return {
    x: clamp(tx, 28, PITCH.w - 28),
    y: clamp(ty, 36, PITCH.h - 36),
  };
}

function findMarkTarget(match, defender) {
  let best = null;
  let bestD = Infinity;
  for (const a of match.players) {
    if (a.teamSide === defender.teamSide || a.isGK) continue;
    if (a.role !== 'ST' && a.role !== 'CM' && a.role !== 'RM' && a.role !== 'LM') continue;
    // Already marked by nearer teammate?
    let marked = false;
    for (const mate of match.players) {
      if (mate.teamSide !== defender.teamSide || mate.id === defender.id) continue;
      if (mate.markId === a.id && dist(mate, a) + 20 < dist(defender, a)) {
        marked = true;
        break;
      }
    }
    if (marked) continue;
    const d = dist(defender, a);
    const goalBias = Math.abs(a.x - ownGoalX(defender.teamSide));
    const score = d + goalBias * 0.15;
    if (score < bestD) {
      bestD = score;
      best = a;
    }
  }
  return best;
}

function updateGK(match, p, dt) {
  const ball = match.ball;
  const ownX = ownGoalX(p.teamSide);
  const oppX = oppGoalX(p.teamSide);
  let targetY = clamp(ball.y, PITCH.h / 2 - 75, PITCH.h / 2 + 75);
  let targetX = p.teamSide === 'home' ? 32 : PITCH.w - 32;

  // Come off line when ball in box / cross arriving
  const boxThreat = inPenaltyBox(ball.x, ball.y, p.teamSide) || (
    ball.aerial && Math.abs(ball.x - ownX) < PITCH.boxW + 40
  );
  if (boxThreat && (!ball.owner || ball.owner.teamSide !== p.teamSide)) {
    targetX = lerp(targetX, ball.x, 0.4);
    targetY = lerp(PITCH.h / 2, ball.y, 0.55);
  }
  seek(p, targetX, clamp(targetY, PITCH.h / 2 - 90, PITCH.h / 2 + 90), p.speed * 0.92);

  // Claim crosses / loose balls in box
  if (!ball.owner && inPenaltyBox(ball.x, ball.y, p.teamSide)) {
    const d = dist(p, ball);
    const z = ball.z ?? BALL_REST_Z;
    if (d < p.radius + 22 && z < 22) {
      if (z > 8 || Math.hypot(ball.vx, ball.vy) < 280) {
        attemptFirstTouch(match, p, false);
      }
    }
  }

  if (ball.owner === p) {
    p.cool -= dt;
    if (p.cool <= 0) {
      // Distribute — prefer wide teammate
      const mate = bestPassTarget(match, p);
      if (mate) tryPass(match, p, false, 0.7);
      else releaseBall(match, p, 340, oppX, PITCH.h / 2 + (Math.random() - 0.5) * 100, { loft: 80 });
      p.cool = 0.35;
    }
  }
}

function updateAIPlayer(match, p, dt) {
  if (p.down > 0 || p.sliding > 0) return;
  const ball = match.ball;
  const ad = attackDirOf(p.teamSide);
  const oppX = oppGoalX(p.teamSide);

  if (p.runTarget) {
    p.runTarget.t -= dt;
    if (p.runTarget.t <= 0) p.runTarget = null;
  }

  if (p.isGK) {
    updateGK(match, p, dt);
    return;
  }

  const hasBall = ball.owner === p;
  const teamHasBall = ball.owner && ball.owner.teamSide === p.teamSide;
  const distBall = dist(p, ball);

  // Stamina AI
  if (Math.hypot(p.vx, p.vy) > p.baseSpeed * 0.95) {
    p.stamina = clamp(p.stamina - dt * 0.04, 0.35, 1);
  } else {
    p.stamina = clamp(p.stamina + dt * 0.03, 0.35, 1);
  }
  p.speed = p.baseSpeed * (0.6 + 0.4 * p.stamina);

  if (hasBall) {
    const goalDist = Math.abs(oppX - p.x);
    const inShootRange = goalDist < 200 && Math.abs(p.y - PITCH.h / 2) < 150;
    const underPressure = openness(match, p) < 0.35;
    p.cool -= dt;
    if (p.cool <= 0) {
      if (inShootRange && Math.random() < (underPressure ? 0.35 : 0.55)) {
        tryShoot(match, p, 0.55 + Math.random() * 0.35);
      } else if (underPressure || Math.random() < 0.4) {
        // Build-up: short pass; direct when space
        const through = !underPressure && Math.random() < 0.35;
        tryPass(match, p, through, through ? 0.8 : 0.45 + Math.random() * 0.3);
      } else if (
        (p.role === 'RM' || p.role === 'LM' || p.role === 'RB' || p.role === 'LB') &&
        goalDist < 320 &&
        Math.random() < 0.25
      ) {
        tryCross(match, p, 0.65 + Math.random() * 0.25);
      } else {
        // Carry — drive into space
        const laneY = lerp(p.y, PITCH.h / 2, 0.15);
        seek(p, oppX, laneY + (Math.random() - 0.5) * 40, p.speed * 0.82);
      }
      p.cool = 0.18 + Math.random() * 0.28;
    } else {
      const carryY = lerp(p.y, PITCH.h / 2, 0.12);
      seek(p, p.x + ad * 80, carryY, p.speed * 0.78);
    }
    return;
  }

  // AI header
  if (!ball.owner && canHeader(match, p) && !p.isHumanSide && Math.random() < dt * 1.8) {
    tryHeader(match, p);
    return;
  }

  // Chase run target (box runs / overlaps)
  if (p.runTarget && teamHasBall) {
    seek(p, p.runTarget.x, p.runTarget.y, p.speed * 0.95);
    return;
  }

  const shape = shapeTarget(match, p, teamHasBall);

  if (!teamHasBall) {
    const closest = isClosestToBall(match, p);
    const second = isSecondClosestToBall(match, p);
    if (closest && distBall < 220) {
      seek(p, ball.x, ball.y, p.speed * 1.02);
      // AI standing tackle attempt
      if (
        ball.owner &&
        ball.owner.teamSide !== p.teamSide &&
        dist(p, ball.owner) < 28 &&
        Math.random() < dt * 1.2
      ) {
        tryStandingTackle(match, p);
      }
    } else if (second && distBall < 160) {
      seek(p, lerp(shape.x, ball.x, 0.4), lerp(shape.y, ball.y, 0.22), p.speed * 0.88);
    } else {
      seek(p, shape.x, shape.y, p.speed * 0.7);
    }
  } else {
    // Support — offer lane, keep width
    let sx = shape.x;
    let sy = shape.y;
    if (p.isHumanSide && ball.owner && ball.owner.isHumanSide) {
      // Intelligent support for human: show for pass in facing cone
      const owner = ball.owner;
      const face = facingVector(owner);
      sx = owner.x + face.x * 90 + ad * 40;
      sy = clamp(owner.y + face.y * 70 + (p.homeY - PITCH.h / 2) * 0.25, 40, PITCH.h - 40);
      sx = clamp(sx, 40, PITCH.w - 40);
    }
    seek(p, sx, sy, p.speed * 0.72);
  }
}

function updateOffHumanAI(match, p, dt) {
  if (p.id === match.controlledId) return;
  updateAIPlayer(match, p, dt);
}

function integratePlayers(match, dt) {
  for (const p of match.players) {
    if (p.cool > 0) p.cool -= dt;
    if (p.kickTimer > 0) p.kickTimer -= dt;
    if (p.down > 0) {
      p.down -= dt;
      p.vx = 0;
      p.vy = 0;
    }
    if (p.sliding > 0) updateSlide(match, p, dt);

    if (!(p.down > 0)) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    const spd = Math.hypot(p.vx, p.vy);
    if (spd > 16) {
      p.facing = Math.atan2(p.vy, p.vx);
      p.animPhase = (p.animPhase || 0) + spd * dt * 0.085;
    }

    const minX = p.isGK ? -5 : 12;
    const maxX = p.isGK ? PITCH.w + 5 : PITCH.w - 12;
    p.x = clamp(p.x, minX, maxX);
    p.y = clamp(p.y, 16, PITCH.h - 16);

    if (p.sliding > 0) {
      p.vx *= 0.93;
      p.vy *= 0.93;
    } else {
      p.vx *= 0.82;
      p.vy *= 0.82;
    }
  }

  // Soft separation
  const list = match.players;
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const minD = a.radius + b.radius + 9;
      if (d > 0 && d < minD) {
        const push = (minD - d) * 0.5;
        const nx = dx / d;
        const ny = dy / d;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
      }
    }
  }
}

/** Dribble carry — ball ahead of facing, not glued to center. */
function updateDribbleCarry(match, dt) {
  const ball = match.ball;
  const o = ball.owner;
  if (!o) return;
  const face = facingVector(o);
  const spd = Math.hypot(o.vx, o.vy);
  const sprinting = spd > o.baseSpeed * 0.95;
  const ahead = o.radius + (sprinting ? 9 : 5) + ball.r * 0.15;
  const side = Math.sin((o.animPhase || 0) * 0.5) * (sprinting ? 2.5 : 1.2);
  // Perpendicular nudge for slight touch left/right
  const px = -face.y;
  const py = face.x;
  ball.x = o.x + face.x * ahead + px * side;
  ball.y = o.y + face.y * ahead + py * side;
  ball.z = BALL_REST_Z;
  ball.vx = o.vx;
  ball.vy = o.vy;
  ball.vz = 0;
  ball.spin *= 0.9;
  ball.aerial = false;
}

function deflectOffPlayer(match, p) {
  const ball = match.ball;
  if (ball.owner) return;
  const z = ball.z ?? BALL_REST_Z;
  if (z > BALL_REST_Z + 12) return;
  const d = dist(p, ball);
  if (d > p.radius + ball.r + 2 || d < 0.1) return;
  if (match.playAccum < (ball.looseUntil || 0) && ball.lastTouch === p) return;

  const n = normalize(ball.x - p.x, ball.y - p.y);
  const impact = Math.hypot(ball.vx - p.vx, ball.vy - p.vy);
  // Push ball out along normal + inherit some player velocity
  ball.x = p.x + n.x * (p.radius + ball.r + 3);
  ball.y = p.y + n.y * (p.radius + ball.r + 3);
  const along = dot(ball.vx, ball.vy, n.x, n.y);
  if (along < 0) {
    ball.vx -= n.x * along * 1.4;
    ball.vy -= n.y * along * 1.4;
  }
  ball.vx = ball.vx * 0.55 + p.vx * 0.35 + n.x * (40 + impact * 0.08);
  ball.vy = ball.vy * 0.55 + p.vy * 0.35 + n.y * (40 + impact * 0.08);
  ball.vz = Math.max(ball.vz, 20);
  ball.lastTouch = p;
  ball.looseUntil = match.playAccum + 0.08;
  clampBallSpeed(ball);
}

function checkOutOfPlay(match) {
  const ball = match.ball;
  if (ball.owner) return false;
  const gy1 = PITCH.h / 2 - PITCH.goalW / 2;
  const gy2 = PITCH.h / 2 + PITCH.goalW / 2;
  const underBar = ball.z < 30;
  const last = ball.lastTouch;
  const lastSide = last ? last.teamSide : 'home';

  // Goals
  if (ball.x < -ball.r) {
    if (underBar && ball.y > gy1 && ball.y < gy2) {
      scoreGoal(match, 'away');
      return true;
    }
    // End line — corner or goal kick for home
    if (lastSide === 'away') placeSetPiece(match, 'corner', 'home', 12, ball.y < PITCH.h / 2 ? 12 : PITCH.h - 12);
    else placeSetPiece(match, 'goalkick', 'home', 40, PITCH.h / 2);
    return true;
  }
  if (ball.x > PITCH.w + ball.r) {
    if (underBar && ball.y > gy1 && ball.y < gy2) {
      scoreGoal(match, 'home');
      return true;
    }
    if (lastSide === 'home') placeSetPiece(match, 'corner', 'away', PITCH.w - 12, ball.y < PITCH.h / 2 ? 12 : PITCH.h - 12);
    else placeSetPiece(match, 'goalkick', 'away', PITCH.w - 40, PITCH.h / 2);
    return true;
  }

  // Touchlines → throw-in
  if (ball.y < -ball.r) {
    const forSide = lastSide === 'home' ? 'away' : 'home';
    placeSetPiece(match, 'throwin', forSide, clamp(ball.x, 40, PITCH.w - 40), 10);
    return true;
  }
  if (ball.y > PITCH.h + ball.r) {
    const forSide = lastSide === 'home' ? 'away' : 'home';
    placeSetPiece(match, 'throwin', forSide, clamp(ball.x, 40, PITCH.w - 40), PITCH.h - 10);
    return true;
  }
  return false;
}

function updateBall(match, dt) {
  const ball = match.ball;
  if (ball.z == null) ball.z = BALL_REST_Z;
  if (ball.vz == null) ball.vz = 0;
  if (ball.spin == null) ball.spin = 0;

  if (match._headerMsgT > 0) {
    match._headerMsgT -= dt;
    if (match._headerMsgT <= 0) {
      match._headerMsgT = 0;
      if (match.message === 'CABECEIO!' || match.message === 'CORTE DE CABEÇA!') {
        match.message = '';
      }
    }
  }

  if (ball.owner) {
    updateDribbleCarry(match, dt);
    // Carry out of play
    const o = ball.owner;
    if (ball.y < 0 || ball.y > PITCH.h || ball.x < 0 || ball.x > PITCH.w) {
      const lastSide = o.teamSide;
      ball.owner = null;
      ball.lastTouch = o;
      if (ball.y < 0 || ball.y > PITCH.h) {
        const forSide = lastSide === 'home' ? 'away' : 'home';
        placeSetPiece(
          match,
          'throwin',
          forSide,
          clamp(ball.x, 40, PITCH.w - 40),
          ball.y < 0 ? 10 : PITCH.h - 10,
        );
      } else if (ball.x < 0) {
        if (lastSide === 'away') placeSetPiece(match, 'corner', 'home', 12, ball.y < PITCH.h / 2 ? 12 : PITCH.h - 12);
        else placeSetPiece(match, 'goalkick', 'home', 40, PITCH.h / 2);
      } else if (ball.x > PITCH.w) {
        if (lastSide === 'home') placeSetPiece(match, 'corner', 'away', PITCH.w - 12, ball.y < PITCH.h / 2 ? 12 : PITCH.h - 12);
        else placeSetPiece(match, 'goalkick', 'away', PITCH.w - 40, PITCH.h / 2);
      }
    }
    return;
  }

  // Free ball physics
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.z += ball.vz * dt;
  ball.vz -= BALL_GRAVITY * dt;

  // Light swerve from spin (perpendicular)
  if (Math.abs(ball.spin) > 1) {
    const spd = Math.hypot(ball.vx, ball.vy) || 1;
    const nx = -ball.vy / spd;
    const ny = ball.vx / spd;
    ball.vx += nx * ball.spin * dt * 2.2;
    ball.vy += ny * ball.spin * dt * 2.2;
    ball.spin *= 0.985;
  }

  const grounded = ball.z <= BALL_REST_Z + 0.5;
  if (grounded) {
    ball.vx *= GROUND_FRICTION;
    ball.vy *= GROUND_FRICTION;
  } else {
    ball.vx *= AIR_DRAG;
    ball.vy *= AIR_DRAG;
  }

  if (ball.z <= BALL_REST_Z) {
    ball.z = BALL_REST_Z;
    if (ball.vz < -55) {
      ball.vz *= -BOUNCE_RESTITUTION;
      ball.vx *= 0.88;
      ball.vy *= 0.88;
      ball.aerial = true;
    } else {
      ball.vz = 0;
      ball.aerial = false;
    }
  } else {
    ball.aerial = ball.z > BALL_REST_Z + 4 || Math.abs(ball.vz) > 25;
  }

  if (Math.hypot(ball.vx, ball.vy) < 10 && !ball.aerial) {
    ball.vx = 0;
    ball.vy = 0;
  }

  clampBallSpeed(ball);

  // Soft pitch edge bounce before out-of-play (helps feel)
  if (ball.y < ball.r && ball.y > -ball.r) {
    // still on pitch fringe
  }

  if (checkOutOfPlay(match)) return;

  // Keep ball visually on pitch during play bounce (not out yet)
  if (ball.y < ball.r && match.phase === 'play') {
    // allow going out — only reflect tiny overshoot when still barely in
  }

  // Player collisions / deflections
  for (const p of match.players) {
    if (p.down > 0) continue;
    deflectOffPlayer(match, p);
  }

  tryPossession(match);
}

function tryPossession(match) {
  const ball = match.ball;
  if (ball.owner) return;
  if (match.playAccum < (ball.looseUntil || 0)) {
    // Still allow opponents to challenge
  }

  const z = ball.z ?? BALL_REST_Z;
  if (z > BALL_REST_Z + 8) {
    for (const p of match.players) {
      if (p.isHumanSide) continue;
      if (!canHeader(match, p)) continue;
      if (Math.random() < 0.02) {
        tryHeader(match, p);
        return;
      }
    }
    return;
  }

  // Prefer intended pass receiver if close
  if (ball.passReceiverId) {
    const recv = match.players.find((p) => p.id === ball.passReceiverId);
    if (recv && dist(recv, ball) < recv.radius + ball.r + 18) {
      if (attemptFirstTouch(match, recv, false)) return;
    }
  }

  let closest = null;
  let closestD = Infinity;
  for (const p of match.players) {
    if (p.cool > 0 && !p.isGK) continue;
    const d = dist(p, ball);
    const reach = p.radius + ball.r + (p.isGK ? 11 : 3);
    if (d < reach && d < closestD) {
      closestD = d;
      closest = p;
    }
  }
  if (!closest) return;
  attemptFirstTouch(match, closest, false);
}

function scoreGoal(match, side) {
  if (!['play', 'kickoff', 'throwin', 'corner', 'goalkick'].includes(match.phase)) return;
  match.score[side] += 1;
  match.phase = 'goal';
  match.phaseTimer = 2.6;
  match.message = side === 'home' ? 'GOOOOL!' : 'GOL DO ADVERSÁRIO';
  match.ball.owner = null;
  match.ball.vx = 0;
  match.ball.vy = 0;
  match.ball.vz = 0;
  match.ball.z = BALL_REST_Z;
  match.ball.aerial = false;
  match.ball.spin = 0;
  match.setPiece = null;
  match.kickoffSide = side === 'home' ? 'away' : 'home';
}

function updateAIKickoff(match) {
  if (match.kickoffSide !== 'away') return;
  const owner = match.ball.owner;
  if (owner && owner.teamSide === 'away') {
    tryPass(match, owner, false, 0.4);
  }
}

function updateAISetPiece(match) {
  const sp = match.setPiece;
  if (!sp || sp.side === 'home') return;
  const owner = match.ball.owner;
  if (!owner || owner.teamSide !== 'away') return;
  if (sp.type === 'goalkick') {
    tryPass(match, owner, false, 0.75);
  } else if (sp.type === 'corner') {
    tryCross(match, owner, 0.8);
  } else {
    tryPass(match, owner, false, 0.5);
  }
}

/** Smarter auto-switch with hysteresis. */
function autoSwitchControl(match, dt) {
  match._switchLock = Math.max(0, (match._switchLock || 0) - dt);
  const ball = match.ball;
  const cur = getControlled(match);

  // Prefer pass receiver shortly after pass
  if (ball.passReceiverId && match.playAccum - (match.lastPassTime || 0) < 1.2) {
    const recv = match.players.find((p) => p.id === ball.passReceiverId && p.isHumanSide);
    if (recv && !recv.isGK) {
      match.controlledId = recv.id;
      match._switchLock = 0.35;
      return;
    }
  }

  // Header candidate
  if (ball.aerial || (ball.z ?? 0) > HEAD_Z_MIN) {
    let header = null;
    let headerD = Infinity;
    for (const p of match.players) {
      if (!p.isHumanSide || p.isGK) continue;
      if (!canHeader(match, p)) continue;
      const d = dist(p, ball);
      if (d < headerD) {
        headerD = d;
        header = p;
      }
    }
    if (header) {
      match.controlledId = header.id;
      return;
    }
  }

  if (match._switchLock > 0) return;

  // Defensive danger / nearest to ball
  let best = null;
  let bestScore = Infinity;
  const opponentHas = ball.owner && ball.owner.teamSide !== 'home';
  for (const p of match.players) {
    if (!p.isHumanSide || p.isGK) continue;
    let score = dist(p, ball);
    if (opponentHas && ball.owner) {
      // Prefer players between ball and own goal
      const goalX = 0;
      const between = p.x < ball.owner.x + 30;
      if (between) score *= 0.75;
      score += Math.abs(p.y - ball.owner.y) * 0.15;
    }
    // Stickiness: prefer current if close enough
    if (cur && p.id === cur.id) score *= 0.82;
    if (score < bestScore) {
      bestScore = score;
      best = p;
    }
  }
  if (best && (!cur || best.id !== cur.id)) {
    if (!cur || dist(cur, ball) > dist(best, ball) + 35) {
      match.controlledId = best.id;
      match._switchLock = 0.4;
    }
  }
}

function updateControlHints(match, dt) {
  match.playAccum = (match.playAccum || 0) + dt;
  const hDown = isDown('KeyH');
  if (hDown && !match._helpLatch) {
    match._helpLatch = true;
    match.helpPinned = !match.helpPinned;
  }
  if (!hDown) match._helpLatch = false;

  const owner = match.ball.owner;
  let ctx = match.controlContext || 'attack';
  if (owner) ctx = owner.teamSide === 'home' ? 'attack' : 'defense';
  if (ctx !== match.controlContext) {
    match.controlContext = ctx;
    match.hintBoostUntil = Math.max(match.hintBoostUntil || 0, match.playAccum + 3.5);
  } else {
    match.controlContext = ctx;
  }
}

function beginPlayFromSetPiece(match) {
  if (['throwin', 'goalkick', 'corner', 'kickoff'].includes(match.phase)) {
    if (!match.ball.owner) {
      match.phase = 'play';
      match.message = '';
      match.setPiece = null;
    }
  }
}

export function updateMatch(match, dt) {
  if (match.phase === 'fulltime') return;

  const setPhases = ['kickoff', 'throwin', 'goalkick', 'corner'];

  if (setPhases.includes(match.phase)) {
    updateControlHints(match, dt);
    match.phaseTimer -= dt;
    updateHuman(match, dt);

    // Human releasing ball ends set piece
    if (match.kickoffSide === 'home' || (match.setPiece && match.setPiece.side === 'home')) {
      if (!match.ball.owner && match.phase !== 'play') {
        beginPlayFromSetPiece(match);
      }
    }

    if (match.phaseTimer <= 0 && setPhases.includes(match.phase)) {
      if (match.phase === 'kickoff' && match.kickoffSide === 'away') {
        match.phase = 'play';
        match.message = '';
        updateAIKickoff(match);
      } else if (match.setPiece && match.setPiece.side === 'away') {
        updateAISetPiece(match);
        match.phase = 'play';
        match.message = '';
        match.setPiece = null;
      } else if (match.phase === 'kickoff') {
        match.phase = 'play';
        match.message = '';
      }
    }

    for (const p of match.players) {
      if (!p.isHumanSide) updateAIPlayer(match, p, dt);
      else updateOffHumanAI(match, p, dt);
    }
    integratePlayers(match, dt);
    updateBall(match, dt);
    if (!match.ball.owner && setPhases.includes(match.phase)) {
      beginPlayFromSetPiece(match);
    }
    return;
  }

  if (match.phase === 'goal' || match.phase === 'halftime') {
    match.phaseTimer -= dt;
    if (match.phaseTimer <= 0) {
      if (match.phase === 'halftime') {
        match.half = 2;
        match.realElapsed = 0;
        placeKickoff(match, 'away');
      } else {
        placeKickoff(match, match.kickoffSide);
      }
    }
    return;
  }

  // play
  updateControlHints(match, dt);
  match.realElapsed += dt;
  if (match.realElapsed >= HALF_REAL_SEC) {
    if (match.half === 1) {
      match.phase = 'halftime';
      match.phaseTimer = 2.5;
      match.message = 'INTERVALO';
      match.realElapsed = HALF_REAL_SEC;
      return;
    }
    match.phase = 'fulltime';
    match.message = 'FIM DE JOGO';
    match.realElapsed = HALF_REAL_SEC;
    return;
  }

  updateHuman(match, dt);
  for (const p of match.players) {
    if (p.isHumanSide) updateOffHumanAI(match, p, dt);
    else updateAIPlayer(match, p, dt);
  }
  integratePlayers(match, dt);
  updateBall(match, dt);

  if (!match.ball.owner || match.ball.owner.teamSide !== 'home') {
    autoSwitchControl(match, dt);
  } else if (match.ball.owner && match.ball.owner.isHumanSide && !match.ball.owner.isGK) {
    // Stick to owner when we have the ball
    match.controlledId = match.ball.owner.id;
  }
}

export function matchHud(match) {
  return {
    home: match.homeTeam,
    away: match.awayTeam,
    score: match.score,
    clock: gameClockDisplay(match),
    half: match.half,
    phase: match.phase,
    message: match.message,
    controlledId: match.controlledId,
  };
}
