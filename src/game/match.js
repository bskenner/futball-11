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

/** Pitch in world units (approx 105x68 ratio). */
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

/** Fictional short display names (original — not licensed). */
const PLAYER_NAMES = [
  'R. Silva', 'M. Costa', 'A. Lima', 'J. Santos', 'P. Rocha',
  'L. Alves', 'F. Dias', 'C. Nunes', 'D. Melo', 'T. Freitas',
  'N. Barros', 'G. Pinto', 'E. Castro', 'V. Ramos', 'H. Teixeira',
  'S. Duarte', 'B. Correia', 'I. Fonseca', 'O. Mendes', 'U. Peixoto',
  'K. Andrade', 'W. Braga',
];

const HALF_REAL_SEC = 60; // real seconds per half
const HALF_GAME_MIN = 45;
const BALL_REST_Z = 2.9;
const BALL_GRAVITY = 520;
const HEAD_Z_MIN = 11;
const HEAD_Z_MAX = 26;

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

function createPlayers(team, side, isHuman) {
  const players = [];
  const nameOffset = side === 'home' ? 0 : 11;
  for (let i = 0; i < FORMATION_442.length; i++) {
    const slot = FORMATION_442[i];
    let x;
    if (side === 'home') {
      x = slot.x * PITCH.w;
    } else {
      x = (1 - slot.x) * PITCH.w;
    }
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
      speed: slot.role === 'GK' ? 145 : 175 + (i % 3) * 8,
      radius: slot.role === 'GK' ? 12 : 11,
      stamina: 1,
      cool: 0,
      sliding: 0,
      down: 0,
      facing: side === 'home' ? 0 : Math.PI,
      animPhase: (i * 1.7 + nameOffset) % 6.28,
      number: i + 1,
      kickTimer: 0,
    });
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
      z: 2.9, // height above pitch (center); resting on ground
      vx: 0,
      vy: 0,
      vz: 0,
      r: 7,
      owner: null,
      lastTouch: null,
      aerial: false,
    },
    headerReady: false,
    controlledId: home.find((p) => p.role === 'ST').id,
    score: { home: 0, away: 0 },
    half: 1,
    clockSec: 0, // game clock in "minutes" fraction → display mm:ss of 45
    realElapsed: 0,
    phase: 'kickoff', // kickoff | play | goal | halftime | fulltime
    phaseTimer: 1.5,
    kickoffSide: 'home',
    message: 'COMEÇA O JOGO!',
    lastPassTime: 0,
    chargePower: 0,
    chargeAction: null, // 'pass' | 'shoot' | 'cross' | null
    controlContext: 'attack', // 'attack' | 'defense'
    hintBoostUntil: 10, // seconds of match clock to keep strip bright
    helpPinned: false,
    _helpLatch: false,
    playAccum: 0,
  };
  resetLatches();
  placeKickoff(match, 'home');
  return match;
}

function placeKickoff(match, side) {
  match.phase = 'kickoff';
  match.phaseTimer = 1.6;
  match.kickoffSide = side;
  match.message = side === 'home' ? 'SAÍDA DE BOLA' : 'SAÍDA DE BOLA (ADVERSÁRIO)';
  match.ball.x = PITCH.w / 2;
  match.ball.y = PITCH.h / 2;
  match.ball.z = 2.9;
  match.ball.vx = 0;
  match.ball.vy = 0;
  match.ball.vz = 0;
  match.ball.aerial = false;
  match.ball.owner = null;
  match.chargePower = 0;
  match.chargeAction = null;
  match.headerReady = false;

  for (const p of match.players) {
    const slot = FORMATION_442[parseInt(p.id.split('-')[1], 10)];
    if (p.teamSide === 'home') {
      p.x = slot.x * PITCH.w;
      p.y = slot.y * PITCH.h;
    } else {
      p.x = (1 - slot.x) * PITCH.w;
      p.y = slot.y * PITCH.h;
    }
    // Pull non-kickoff team slightly back from center circle
    if (p.teamSide !== side && !p.isGK) {
      const mid = PITCH.w / 2;
      if (p.teamSide === 'home' && p.x > mid - 60) p.x = mid - 70;
      if (p.teamSide === 'away' && p.x < mid + 60) p.x = mid + 70;
    }
    p.vx = 0;
    p.vy = 0;
    p.homeX = p.x;
    p.homeY = p.y;
  }

  // Place kickoff taker near ball
  const takers = match.players.filter(
    (p) => p.teamSide === side && p.role === 'ST',
  );
  const taker = takers[0];
  if (taker) {
    taker.x = PITCH.w / 2 + (side === 'home' ? -18 : 18);
    taker.y = PITCH.h / 2;
    match.ball.owner = taker;
    if (side === 'home') match.controlledId = taker.id;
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
  const attackDir = player.teamSide === 'home' ? 1 : -1;
  let best = null;
  let bestScore = -Infinity;
  for (const p of match.players) {
    if (p.teamSide !== player.teamSide || p.id === player.id || p.isGK) continue;
    const d = dist(p, player);
    if (d < 40 || d > 320) continue;
    const forward = (p.x - player.x) * attackDir;
    const open = openness(match, p);
    const score = forward * 1.2 + open * 80 - d * 0.15;
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }
  return best || nearestTeammate(match, player);
}

/** Facing from move stick if moving, else player.facing angle. */
function facingVector(player) {
  const spd = Math.hypot(player.vx || 0, player.vy || 0);
  if (spd > 18) return normalize(player.vx, player.vy);
  const f = player.facing ?? (player.teamSide === 'home' ? 0 : Math.PI);
  return { x: Math.cos(f), y: Math.sin(f) };
}

/**
 * Nearest teammate inside a forward cone along facing.
 * Falls back to global nearest / bestPassTarget if cone empty.
 */
function bestPassTargetFacing(match, player) {
  const face = facingVector(player);
  const cosHalf = Math.cos((58 * Math.PI) / 180); // ~116° cone
  let best = null;
  let bestD = Infinity;
  for (const p of match.players) {
    if (p.teamSide !== player.teamSide || p.id === player.id || p.isGK) continue;
    const dx = p.x - player.x;
    const dy = p.y - player.y;
    const d = Math.hypot(dx, dy);
    if (d < 32 || d > 400) continue;
    const nd = normalize(dx, dy);
    const dot = nd.x * face.x + nd.y * face.y;
    if (dot < cosHalf) continue;
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  if (best) return best;
  return bestPassTarget(match, player) || nearestTeammate(match, player);
}

function openness(match, player) {
  let minOpp = 400;
  for (const o of match.players) {
    if (o.teamSide === player.teamSide) continue;
    minOpp = Math.min(minOpp, dist(o, player));
  }
  return clamp(minOpp / 120, 0, 1);
}

function autoSwitchControl(match) {
  const ball = match.ball;
  // Prefer a teammate who can header the aerial ball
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
  let best = null;
  let bestD = Infinity;
  for (const p of match.players) {
    if (!p.isHumanSide || p.isGK) continue;
    const d = dist(p, ball);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  if (best) match.controlledId = best.id;
}

function releaseBall(match, player, speed, aimX, aimY, opts = {}) {
  const ball = match.ball;
  const loft = opts.loft || 0;
  const startZ = opts.startZ != null ? opts.startZ : loft > 0 ? BALL_REST_Z + 5 : BALL_REST_Z;
  const n = normalize(aimX - player.x, aimY - player.y);
  ball.owner = null;
  ball.x = player.x + n.x * (player.radius + ball.r + 2);
  ball.y = player.y + n.y * (player.radius + ball.r + 2);
  ball.z = startZ;
  ball.vx = n.x * speed;
  ball.vy = n.y * speed;
  ball.vz = loft;
  ball.aerial = loft > 40 || startZ > BALL_REST_Z + 6;
  ball.lastTouch = player;
  player.cool = 0.25;
  player.kickTimer = 0.32;
  match.headerReady = false;
}

function tryPass(match, player, through = false, powerMul = 0.55) {
  const target = bestPassTargetFacing(match, player);
  if (!target) return;
  const lead = through ? 55 : 10;
  const attackDir = player.teamSide === 'home' ? 1 : -1;
  const aimX = target.x + (through ? attackDir * lead : target.vx * 0.12);
  const aimY = target.y + target.vy * 0.08;
  const d = dist(player, target);
  const mul = clamp(0.45 + powerMul * 0.85, 0.45, 1.3);
  const speed = (through ? 420 + d * 0.35 : 320 + d * 0.4) * mul;
  // Ground pass — no loft
  releaseBall(match, player, speed, aimX, aimY, { loft: 0, startZ: BALL_REST_Z });
}

function tryShoot(match, player, powerMul = 0.65) {
  const goalX = player.teamSide === 'home' ? PITCH.w : 0;
  const goalY = PITCH.h / 2 + (Math.random() - 0.5) * 40;
  const d = Math.abs(goalX - player.x);
  const mul = clamp(0.5 + powerMul * 0.9, 0.5, 1.35);
  const power = clamp(520 + (1 - d / PITCH.w) * 180, 480, 720) * mul;
  releaseBall(match, player, power, goalX, goalY, {
    loft: 35 + powerMul * 55,
    startZ: BALL_REST_Z + 3,
  });
}

/** High bola alta cross into the box / toward far-post teammate. */
function tryCross(match, player, powerMul = 0.7) {
  const attackDir = player.teamSide === 'home' ? 1 : -1;
  const boxX =
    player.teamSide === 'home'
      ? PITCH.w - PITCH.boxW * 0.4
      : PITCH.boxW * 0.4;
  const boxYMin = PITCH.h / 2 - PITCH.boxH * 0.38;
  const boxYMax = PITCH.h / 2 + PITCH.boxH * 0.38;
  // Far-post preference based on which wing the crosser is on
  const farPostY =
    player.y < PITCH.h / 2
      ? PITCH.h / 2 + PITCH.goalW * 0.35
      : PITCH.h / 2 - PITCH.goalW * 0.35;

  let target = null;
  let bestScore = -Infinity;
  for (const p of match.players) {
    if (p.teamSide !== player.teamSide || p.id === player.id || p.isGK) continue;
    const inBoxX =
      player.teamSide === 'home'
        ? p.x > PITCH.w - PITCH.boxW - 50
        : p.x < PITCH.boxW + 50;
    const nearBoxY = p.y > boxYMin - 50 && p.y < boxYMax + 50;
    const forward = (p.x - player.x) * attackDir;
    if (forward < 40) continue;
    const farPostBonus = 40 - Math.abs(p.y - farPostY) * 0.15;
    const score =
      (inBoxX ? 140 : 0) +
      (nearBoxY ? 70 : 0) +
      farPostBonus +
      forward * 0.45 -
      dist(p, player) * 0.08 +
      openness(match, p) * 35;
    if (score > bestScore) {
      bestScore = score;
      target = p;
    }
  }

  let aimX;
  let aimY;
  if (target) {
    aimX = target.x + attackDir * 18;
    aimY = clamp(target.y, boxYMin, boxYMax);
  } else {
    aimX = boxX;
    aimY = clamp(farPostY, boxYMin, boxYMax);
  }

  const d = Math.hypot(aimX - player.x, aimY - player.y);
  const mul = clamp(0.55 + powerMul * 0.85, 0.55, 1.35);
  // Slower ground speed + strong vertical loft = clear aerial arc
  const speed = (210 + d * 0.42) * mul;
  const loft = clamp(200 + d * 0.22 + powerMul * 90, 210, 360);
  releaseBall(match, player, speed, aimX, aimY, {
    loft,
    startZ: BALL_REST_Z + 8,
  });
}

function canHeader(match, player) {
  const ball = match.ball;
  if (ball.owner) return false;
  if (player.cool > 0 || player.sliding > 0 || player.down > 0) return false;
  const z = ball.z ?? BALL_REST_Z;
  if (z < HEAD_Z_MIN || z > HEAD_Z_MAX) return false;
  const d = dist(player, ball);
  return d < player.radius + 26;
}

/** Cabeceio — K when ball is in the air near head height. */
function tryHeader(match, player) {
  const ball = match.ball;
  if (!canHeader(match, player)) return false;
  const ownGoalX = player.teamSide === 'home' ? 0 : PITCH.w;
  const oppGoalX = player.teamSide === 'home' ? PITCH.w : 0;
  const attackDir = player.teamSide === 'home' ? 1 : -1;
  const nearOwnBox = Math.abs(player.x - ownGoalX) < PITCH.boxW + 80;
  const nearOppBox = Math.abs(player.x - oppGoalX) < PITCH.boxW + 100;

  let aimX;
  let aimY;
  let speed;
  let loft;
  if (nearOwnBox && (!ball.lastTouch || ball.lastTouch.teamSide !== player.teamSide)) {
    // Defensive clear — high and long
    aimX = player.x + attackDir * 280;
    aimY = PITCH.h / 2 + (Math.random() - 0.5) * 160;
    speed = 380;
    loft = 240;
  } else if (nearOppBox) {
    // Attacking header at goal
    aimX = oppGoalX;
    aimY = PITCH.h / 2 + (Math.random() - 0.5) * 50;
    speed = 420;
    loft = 60;
  } else {
    // Neutral redirect toward attack
    aimX = player.x + attackDir * 200;
    aimY = PITCH.h / 2 + (player.y - PITCH.h / 2) * 0.4;
    speed = 340;
    loft = 120;
  }

  const n = normalize(aimX - player.x, aimY - player.y);
  ball.owner = null;
  ball.x = player.x + n.x * (player.radius + 4);
  ball.y = player.y + n.y * (player.radius + 4);
  ball.z = clamp(ball.z, HEAD_Z_MIN, HEAD_Z_MAX);
  ball.vx = n.x * speed;
  ball.vy = n.y * speed;
  ball.vz = loft;
  ball.aerial = true;
  ball.lastTouch = player;
  player.cool = 0.35;
  player.kickTimer = 0.28;
  match.headerReady = false;
  match.message = nearOwnBox ? 'CORTE DE CABEÇA!' : 'CABECEIO!';
  // Clear message quickly via phase-less timer reuse: short sticky
  match._headerMsgT = 0.85;
  return true;
}

function humanNearBall(match, player) {
  const ball = match.ball;
  if (ball.owner === player) return true;
  if (!ball.owner && dist(player, ball) < player.radius + ball.r + 18) return true;
  return false;
}

function tryStandingTackle(match, player) {
  if (player.cool > 0 || player.sliding > 0 || player.down > 0) return;
  const ball = match.ball;
  const owner = ball.owner;

  // Steal from nearby opponent in possession
  if (owner && owner.teamSide !== player.teamSide) {
    const d = dist(player, owner);
    const reach = player.radius + owner.radius + 14;
    if (d > reach) return;
    player.cool = 0.35;
    // Closer = better chance
    const chance = clamp(0.72 - d / reach * 0.25, 0.4, 0.75);
    if (Math.random() < chance) {
      ball.owner = player;
      ball.vx = 0;
      ball.vy = 0;
      ball.lastTouch = player;
      owner.cool = 0.45;
      owner.down = 0.25;
      if (player.isHumanSide && !player.isGK) match.controlledId = player.id;
    } else {
      // Failed tackle — brief stumble
      player.down = 0.2;
    }
    return;
  }

  // Loose ball nearby: extend reach for a poke
  if (!owner) {
    const d = dist(player, ball);
    if (d < player.radius + ball.r + 16) {
      player.cool = 0.2;
      ball.owner = player;
      ball.vx = 0;
      ball.vy = 0;
      ball.lastTouch = player;
      if (player.isHumanSide && !player.isGK) match.controlledId = player.id;
    }
  }
}

function trySlideTackle(match, player) {
  if (player.cool > 0 || player.sliding > 0 || player.down > 0) return;
  const ball = match.ball;
  const aim = ball.owner || ball;
  const n = normalize(aim.x - player.x, aim.y - player.y);
  // Longer lunge than standing tackle — more range, more commitment
  const burst = player.speed * 2.55;
  player.vx = n.x * burst;
  player.vy = n.y * burst;
  player.sliding = 0.42;
  player.cool = 0.85;
  player._slideHit = false;
}

function updateSlide(match, player, dt) {
  if (!(player.sliding > 0)) return;
  player.sliding -= dt;
  // Keep forward momentum during the slide burst
  const spd = Math.hypot(player.vx, player.vy);
  if (spd < player.speed * 1.4) {
    const ball = match.ball;
    const aim = ball.owner || ball;
    const n = normalize(aim.x - player.x, aim.y - player.y);
    player.vx = n.x * player.speed * 1.9;
    player.vy = n.y * player.speed * 1.9;
  }

  if (!player._slideHit) {
    const ball = match.ball;
    const owner = ball.owner;
    if (owner && owner.teamSide !== player.teamSide) {
      const d = dist(player, owner);
      if (d < player.radius + owner.radius + 28) {
        player._slideHit = true;
        // Tackle chance + knockdown on opponent
        if (Math.random() < 0.62) {
          ball.owner = player;
          ball.vx = 0;
          ball.vy = 0;
          ball.lastTouch = player;
          owner.down = 0.55;
          owner.cool = 0.5;
          if (player.isHumanSide && !player.isGK) match.controlledId = player.id;
        } else {
          // Miss / foul-ish: opponent keeps ball, slider risks going down
          owner.cool = 0.15;
        }
      }
    } else if (!owner) {
      const d = dist(player, ball);
      if (d < player.radius + ball.r + 22) {
        player._slideHit = true;
        ball.owner = player;
        ball.vx = 0;
        ball.vy = 0;
        ball.lastTouch = player;
        if (player.isHumanSide && !player.isGK) match.controlledId = player.id;
      }
    }
  }

  if (player.sliding <= 0) {
    player.sliding = 0;
    // Temporary knockdown risk after the carrinho
    // Recovery risk: miss or even a hit can leave you on the ground longer than a standing tackle
    if (Math.random() < 0.45 || !player._slideHit) {
      player.down = Math.max(player.down, player._slideHit ? 0.55 : 0.75);
    } else {
      player.cool = Math.max(player.cool, 0.4);
    }
    player._slideHit = false;
  }
}

function updateChargeAction(match, player, sprint, dt) {
  const passDown = wantsPass();
  const shootDown = wantsShoot();
  const crossDown = wantsCross();

  if (shootDown || passDown || crossDown) {
    const action = shootDown ? 'shoot' : crossDown ? 'cross' : 'pass';
    if (match.chargeAction !== action) {
      match.chargeAction = action;
      match.chargePower = 0.12;
    } else {
      // Shoot fills a bit slower so the power bar is easy to read
      const rate = action === 'shoot' ? 0.95 : 1.35;
      match.chargePower = clamp(match.chargePower + dt * rate, 0, 1);
    }
    // Clear edge latches while holding so release path owns the fire
    consumePass();
    consumeShoot();
    consumeCross();
    return;
  }

  // Released after charging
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

  // Knocked down — cannot act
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

  // Mid-slide: momentum + contact handled in updateSlide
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
  const spd = player.speed * (sprint ? 1.35 : 1) * player.stamina;
  player.vx = mv.x * spd;
  player.vy = mv.y * spd;

  const withBall =
    match.ball.owner === player ||
    (humanNearBall(match, player) &&
      (!match.ball.owner || match.ball.owner.teamSide === player.teamSide));

  match.headerReady = false;

  if (match.ball.owner === player) {
    updateChargeAction(match, player, sprint, dt);
  } else if (!match.ball.owner && canHeader(match, player)) {
    // Airborne ball at head height — K = cabeceio (same key as shoot)
    match.headerReady = true;
    match.chargePower = 0;
    match.chargeAction = null;
    if (consumeShoot()) tryHeader(match, player);
    consumePass();
    consumeCross();
    consumeTackle();
    consumeSlide();
  } else if (withBall && !match.ball.owner) {
    // Near loose ground ball
    if ((match.ball.z ?? BALL_REST_Z) <= BALL_REST_Z + 6) {
      if (wantsShoot() || wantsPass() || wantsCross()) {
        tryStandingTackle(match, player);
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
    // Defense (without ball)
    match.chargePower = 0;
    match.chargeAction = null;
    if (consumeTackle()) tryStandingTackle(match, player);
    if (consumeSlide()) trySlideTackle(match, player);
    consumePass();
    consumeShoot();
    consumeCross();
  }

  // Manual switch: when not possessing, auto-switch to nearest if far
  if (match.ball.owner !== player && match.ball.owner?.teamSide !== 'home') {
    const near = match.players
      .filter((p) => p.isHumanSide && !p.isGK)
      .sort((a, b) => dist(a, match.ball) - dist(b, match.ball))[0];
    if (near && near.id !== match.controlledId && dist(player, match.ball) > dist(near, match.ball) + 40) {
      match.controlledId = near.id;
    }
  }
}

function updateAIPlayer(match, p, dt) {
  const ball = match.ball;
  const attackDir = p.teamSide === 'home' ? 1 : -1;
  const ownGoalX = p.teamSide === 'home' ? 0 : PITCH.w;
  const oppGoalX = p.teamSide === 'home' ? PITCH.w : 0;

  if (p.isGK) {
    // Stay on line, track ball Y, rush if close
    const targetY = clamp(ball.y, PITCH.h / 2 - 70, PITCH.h / 2 + 70);
    let targetX = p.teamSide === 'home' ? 35 : PITCH.w - 35;
    const inBox =
      Math.abs(ball.x - ownGoalX) < 160 &&
      Math.abs(ball.y - PITCH.h / 2) < 160;
    if (inBox && !ball.owner) {
      targetX = lerp(targetX, ball.x, 0.35);
    }
    seek(p, targetX, targetY, p.speed * 0.95);
    if (ball.owner === p) {
      // Clear / throw
      p.cool -= dt;
      if (p.cool <= 0) {
        const mate = bestPassTarget(match, p);
        if (mate) tryPass(match, p, false);
        else releaseBall(match, p, 380, oppGoalX, PITCH.h / 2);
        p.cool = 0.4;
      }
    }
    return;
  }

  const hasBall = ball.owner === p;
  const teamHasBall = ball.owner && ball.owner.teamSide === p.teamSide;
  const distBall = dist(p, ball);

  if (hasBall) {
    // Drive forward / shoot / pass
    const goalDist = Math.abs(oppGoalX - p.x);
    const inShootRange = goalDist < 220 && Math.abs(p.y - PITCH.h / 2) < 160;
    p.cool -= dt;
    if (p.cool <= 0) {
      if (inShootRange && Math.random() < 0.55) {
        tryShoot(match, p);
      } else if (Math.random() < 0.35) {
        tryPass(match, p, Math.random() < 0.3);
      } else {
        seek(p, oppGoalX, PITCH.h / 2 + (Math.random() - 0.5) * 120, p.speed * 0.9);
      }
      p.cool = 0.15 + Math.random() * 0.25;
    } else {
      seek(p, oppGoalX, lerp(p.y, PITCH.h / 2, 0.2), p.speed * 0.85);
    }
    return;
  }

  // Tactical shape: keep lanes; only press with the nearest player(s)
  const shape = shapeTarget(match, p, teamHasBall);
  if (!teamHasBall) {
    const closest = isClosestToBall(match, p);
    const second = isSecondClosestToBall(match, p);
    if (closest && distBall < 200) {
      seek(p, ball.x, ball.y, p.speed * 1.05);
    } else if (second && distBall < 140) {
      // Cover angle — not stacked on the ball
      const coverX = lerp(shape.x, ball.x, 0.45);
      const coverY = lerp(shape.y, ball.y, 0.25);
      seek(p, coverX, coverY, p.speed * 0.9);
    } else {
      seek(p, shape.x, shape.y, p.speed * 0.72);
    }
  } else {
    // Support attack while holding width / line spacing
    seek(p, shape.x, shape.y, p.speed * 0.72);
  }
}

/** Remaster-style team block: shift with ball, lock horizontal lanes. */
function shapeTarget(match, p, teamHasBall) {
  const ball = match.ball;
  const attackDir = p.teamSide === 'home' ? 1 : -1;
  let shiftX = 0;
  if (teamHasBall) {
    shiftX = attackDir * (55 + (p.role === 'ST' ? 35 : p.role.endsWith('M') ? 20 : 8));
  } else {
    // Modest compress toward ball without collapsing lanes
    shiftX = (ball.x - PITCH.w / 2) * 0.18;
    if (p.teamSide === 'away') shiftX *= 0.9;
  }
  // Keep most of home lane (y); tiny track of ball
  const lanePull = p.role === 'GK' ? 0.35 : p.role === 'ST' ? 0.14 : 0.1;
  const ty = lerp(p.homeY, ball.y, lanePull);
  const tx = clamp(p.homeX + shiftX, 28, PITCH.w - 28);
  return { x: tx, y: clamp(ty, 40, PITCH.h - 40) };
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

function isClosestToBall(match, p) {
  const d = dist(p, match.ball);
  for (const o of match.players) {
    if (o.teamSide !== p.teamSide || o.id === p.id) continue;
    if (dist(o, match.ball) + 8 < d) return false;
  }
  return true;
}

function seek(p, tx, ty, speed) {
  const n = normalize(tx - p.x, ty - p.y);
  p.vx = n.x * speed;
  p.vy = n.y * speed;
}

function updateOffHumanAI(match, p, dt) {
  // Human teammates (not controlled) use light AI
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

    if (p.down > 0) {
      // stay put while knocked down
    } else {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    // Facing + run cycle for humanoid render
    const spd = Math.hypot(p.vx, p.vy);
    if (spd > 18) {
      p.facing = Math.atan2(p.vy, p.vx);
      p.animPhase = (p.animPhase || 0) + spd * dt * 0.085;
    } else if (p.kickTimer > 0 && match.ball) {
      // Face toward kick direction vaguely via last velocity or goal
      const aimX = p.teamSide === 'home' ? 1 : -1;
      if (Math.abs(Math.cos(p.facing)) < 0.2) p.facing = aimX > 0 ? 0 : Math.PI;
    }
    // Bounds — keep on pitch (GK can go slightly into goal mouth)
    const minX = p.isGK ? -5 : 12;
    const maxX = p.isGK ? PITCH.w + 5 : PITCH.w - 12;
    p.x = clamp(p.x, minX, maxX);
    p.y = clamp(p.y, 16, PITCH.h - 16);
    if (p.sliding > 0) {
      p.vx *= 0.92;
      p.vy *= 0.92;
    } else {
      p.vx *= 0.85;
      p.vy *= 0.85;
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
      const minD = a.radius + b.radius + 10;
      if (d > 0 && d < minD) {
        const push = (minD - d) * 0.55;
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

function updateBall(match, dt) {
  const ball = match.ball;
  if (ball.z == null) ball.z = BALL_REST_Z;
  if (ball.vz == null) ball.vz = 0;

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
    const o = ball.owner;
    const face = normalize(o.vx || (o.teamSide === 'home' ? 1 : -1), o.vy);
    ball.x = o.x + face.x * (o.radius + 2);
    ball.y = o.y + face.y * (o.radius + 2);
    ball.z = BALL_REST_Z;
    ball.vx = o.vx;
    ball.vy = o.vy;
    ball.vz = 0;
    ball.aerial = false;
  } else {
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    ball.z += ball.vz * dt;
    ball.vz -= BALL_GRAVITY * dt;
    ball.vx *= 0.986;
    ball.vy *= 0.986;

    if (ball.z <= BALL_REST_Z) {
      ball.z = BALL_REST_Z;
      if (ball.vz < -60) {
        ball.vz *= -0.42; // bounce
        ball.vx *= 0.9;
        ball.vy *= 0.9;
        ball.aerial = true;
      } else {
        ball.vz = 0;
        ball.aerial = false;
      }
    } else {
      ball.aerial = ball.z > BALL_REST_Z + 5 || Math.abs(ball.vz) > 30;
    }

    if (Math.hypot(ball.vx, ball.vy) < 8 && !ball.aerial) {
      ball.vx = 0;
      ball.vy = 0;
    }

    // Side / end lines (except goals)
    if (ball.y < ball.r) {
      ball.y = ball.r;
      ball.vy *= -0.6;
    }
    if (ball.y > PITCH.h - ball.r) {
      ball.y = PITCH.h - ball.r;
      ball.vy *= -0.6;
    }

    // Goals — only count if ball is not absurdly high
    const gy1 = PITCH.h / 2 - PITCH.goalW / 2;
    const gy2 = PITCH.h / 2 + PITCH.goalW / 2;
    const underBar = ball.z < 30;
    if (ball.x < -ball.r) {
      if (underBar && ball.y > gy1 && ball.y < gy2) {
        scoreGoal(match, 'away');
        return;
      }
      ball.x = ball.r;
      ball.vx *= -0.5;
    }
    if (ball.x > PITCH.w + ball.r) {
      if (underBar && ball.y > gy1 && ball.y < gy2) {
        scoreGoal(match, 'home');
        return;
      }
      ball.x = PITCH.w - ball.r;
      ball.vx *= -0.5;
    }

    tryPossession(match);
  }
}

function tryPossession(match) {
  const ball = match.ball;
  if (ball.owner) return;

  const z = ball.z ?? BALL_REST_Z;
  // Feet control only when ball is near the ground
  if (z > BALL_REST_Z + 7) {
    // AI auto-header occasionally when ball is at head height
    for (const p of match.players) {
      if (p.isHumanSide) continue;
      if (!canHeader(match, p)) continue;
      if (Math.random() < 0.012) {
        tryHeader(match, p);
        return;
      }
    }
    return;
  }

  let closest = null;
  let closestD = Infinity;
  for (const p of match.players) {
    if (p.cool > 0) continue;
    const d = dist(p, ball);
    const reach = p.radius + ball.r + (p.isGK ? 10 : 4);
    if (d < reach && d < closestD) {
      closestD = d;
      closest = p;
    }
  }
  if (!closest) return;

  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > 280 && !closest.isGK) {
    if (Math.random() < 0.35) return;
  }

  if (closest.isGK) {
    ball.vx *= 0.2;
    ball.vy *= 0.2;
  }

  ball.owner = closest;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  ball.z = BALL_REST_Z;
  ball.aerial = false;
  ball.lastTouch = closest;
  if (closest.isHumanSide && !closest.isGK) {
    match.controlledId = closest.id;
  }
  if (closest.isGK) closest.cool = 0.35;
}

function scoreGoal(match, side) {
  if (match.phase !== 'play' && match.phase !== 'kickoff') return;
  match.score[side] += 1;
  match.phase = 'goal';
  match.phaseTimer = 2.4;
  match.message = side === 'home' ? 'GOOOOL!' : 'GOL DO ADVERSÁRIO';
  match.ball.owner = null;
  match.ball.vx = 0;
  match.ball.vy = 0;
  match.ball.vz = 0;
  match.ball.z = BALL_REST_Z;
  match.ball.aerial = false;
  // Kickoff for conceding team
  match.kickoffSide = side === 'home' ? 'away' : 'home';
}

function updateAIKickoff(match) {
  if (match.kickoffSide !== 'away') return;
  const owner = match.ball.owner;
  if (owner && owner.teamSide === 'away') {
    tryPass(match, owner, false);
  }
}


function updateControlHints(match, dt) {
  match.playAccum = (match.playAccum || 0) + dt;

  // H toggles pinned help
  const hDown = isDown('KeyH');
  if (hDown && !match._helpLatch) {
    match._helpLatch = true;
    match.helpPinned = !match.helpPinned;
  }
  if (!hDown) match._helpLatch = false;

  const owner = match.ball.owner;
  let ctx = match.controlContext || 'attack';
  if (owner) {
    ctx = owner.teamSide === 'home' ? 'attack' : 'defense';
  }
  if (ctx !== match.controlContext) {
    match.controlContext = ctx;
    // Brief boost when context flips
    match.hintBoostUntil = Math.max(match.hintBoostUntil || 0, match.playAccum + 3.5);
  } else {
    match.controlContext = ctx;
  }
}

export function updateMatch(match, dt) {
  if (match.phase === 'fulltime') return;

  if (match.phase === 'kickoff') {
    updateControlHints(match, dt);
    match.phaseTimer -= dt;
    // Allow human to start by passing/shooting
    const ctrl = getControlled(match);
    // Still allow movement / charge during countdown
    updateHuman(match, dt);
    if (match.kickoffSide === 'home' && ctrl && !match.ball.owner && match.phase === 'kickoff') {
      match.phase = 'play';
      match.message = '';
    }
    if (match.phaseTimer <= 0 && match.phase === 'kickoff') {
      match.phase = 'play';
      match.message = '';
      if (match.kickoffSide === 'away') updateAIKickoff(match);
    }
    for (const p of match.players) {
      if (!p.isHumanSide) updateAIPlayer(match, p, dt);
      else updateOffHumanAI(match, p, dt);
    }
    integratePlayers(match, dt);
    updateBall(match, dt);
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

  // Occasional auto-switch when ball loose
  if (!match.ball.owner || match.ball.owner.teamSide !== 'home') {
    autoSwitchControl(match);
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
