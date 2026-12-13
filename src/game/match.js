/**
 * Futba11 — match simulation (WE2002-spirited football).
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
  wantsThrough,
  wantsTackle,
  wantsClose,
  wantsSwitch,
  wantsSecondPress,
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

/** Níveis de dificuldade (IA adversária). */
export const DIFFICULTIES = {
  facil: { label: 'Fácil', aiSpeed: 0.9, aiTackle: 0.65, aiDecide: 0.7, gkReact: 0.2, gkReach: 0.86, aiError: 0.07 },
  normal: { label: 'Normal', aiSpeed: 1, aiTackle: 1, aiDecide: 1, gkReact: 0.13, gkReach: 1, aiError: 0.035 },
  dificil: { label: 'Difícil', aiSpeed: 1.07, aiTackle: 1.35, aiDecide: 1.3, gkReact: 0.08, gkReach: 1.12, aiError: 0.015 },
};

function diffOf(match) {
  return DIFFICULTIES[match.difficulty] || DIFFICULTIES.normal;
}

function sfxEvent(match, type, power) {
  (match.sfx = match.sfx || []).push({ type, power });
}
const HALF_GAME_MIN = 45;
const BALL_REST_Z = 2.9;
const BALL_CONTACT_R = 3.2; // raio visual aproximado da bola
const POST_R = 0.9;
const BALL_GRAVITY = 480;
const HEAD_Z_MIN = 10;
const HEAD_Z_MAX = 27;
const MAX_BALL_XY = 780;
const GROUND_FRICTION = 0.982;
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
      defRole: 'hold',
      aiThink: 0.15 + Math.random() * 0.3,
      touchSkill: 0.58 + (i % 5) * 0.07,
    });
    {
      const pl = players[players.length - 1];
      const hsh = (k) => (((nameOffset + i) * 37 + k * 101) % 17) / 16; // 0..1 determinístico
      const role = slot.role;
      const att = role === 'ST' || role === 'RM' || role === 'LM';
      pl.attr = {
        speed: clamp(0.62 + hsh(1) * 0.3 + (att ? 0.06 : 0), 0.55, 1),
        passing: clamp(0.6 + hsh(2) * 0.32 + (role === 'CM' ? 0.08 : 0), 0.55, 1),
        shooting: clamp(0.55 + hsh(3) * 0.35 + (role === 'ST' ? 0.1 : 0), 0.5, 1),
        stamina: clamp(0.65 + hsh(4) * 0.3 + (role === 'CM' || role === 'RB' || role === 'LB' ? 0.05 : 0), 0.6, 1),
        control: clamp(0.58 + hsh(5) * 0.35, 0.55, 1),
      };
      pl.baseSpeed = pl.baseSpeed * (0.9 + pl.attr.speed * 0.16);
      pl.touchSkill = clamp(pl.touchSkill * 0.6 + pl.attr.control * 0.4, 0.4, 0.98);
    }
    players[players.length - 1].speed = players[players.length - 1].baseSpeed;
  }
  return players;
}

export function createMatch(homeTeam, awayTeam, difficulty = 'normal') {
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
    _tactics: { home: {}, away: {} },
    difficulty: DIFFICULTIES[difficulty] ? difficulty : 'normal',
    sfx: [],
    replay: [],
    _replayBuf: [],
    celebrating: null,
    _shot: null,
    _lastPhase: null,
    stats: { home: { shots: 0, onTarget: 0, fouls: 0, poss: 0 }, away: { shots: 0, onTarget: 0, fouls: 0, poss: 0 } },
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
  match.phase = type; // 'throwin' | 'goalkick' | 'corner' | 'freekick'
  match.phaseTimer = type === 'freekick' ? 2.0 : 1.4;
  match.setPiece = { type, side: forSide, x, y };
  match.chargePower = 0;
  match.chargeAction = null;
  match.headerReady = false;

  const labels = {
    throwin: 'LATERAL',
    goalkick: 'TIRO DE META',
    corner: 'ESCANTEIO',
    freekick: 'FALTA',
  };
  match.message = labels[type] || '';

  // Restart shapes — formation block oriented to set piece
  for (const p of match.players) {
    p.vx = 0;
    p.vy = 0;
    p.sliding = 0;
    p.runTarget = null;
    p.defRole = 'hold';
    const slot = FORMATION_442[parseInt(p.id.split('-')[1], 10)];
    let bx = p.teamSide === 'home' ? slot.x * PITCH.w : (1 - slot.x) * PITCH.w;
    let by = slot.y * PITCH.h;
    if (p.isGK) {
      p.x = p.teamSide === 'home' ? 28 : PITCH.w - 28;
      p.y = PITCH.h / 2;
      continue;
    }
    if (type === 'corner') {
      // Pack box for defending team; attacking team around arc
      const defending = p.teamSide !== forSide;
      if (defending) {
        bx = lerp(bx, x < PITCH.w / 2 ? PITCH.boxW * 0.55 : PITCH.w - PITCH.boxW * 0.55, 0.55);
        by = lerp(by, PITCH.h / 2, 0.35);
      } else {
        bx = lerp(bx, x < PITCH.w / 2 ? PITCH.boxW * 0.7 : PITCH.w - PITCH.boxW * 0.7, 0.4);
        by = lerp(by, y, 0.25);
      }
    } else if (type === 'freekick') {
      // mantém o posicionamento; a barreira é montada depois
    } else if (type === 'goalkick') {
      if (p.teamSide === forSide) {
        bx = lerp(bx, x + attackDirOf(forSide) * 120, 0.35);
      } else {
        bx = lerp(bx, PITCH.w / 2, 0.2);
      }
    } else {
      // throw-in: wall near touchline
      bx = lerp(bx, x, 0.28);
      by = lerp(by, y, 0.4);
    }
    p.x = clamp(bx, 20, PITCH.w - 20);
    p.y = clamp(by, 24, PITCH.h - 24);
    p.homeX = p.x;
    p.homeY = p.y;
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
  } else if (type === 'freekick') {
    let bestD = Infinity;
    for (const p of match.players) {
      if (p.teamSide !== forSide || p.isGK) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) {
        bestD = d;
        taker = p;
      }
    }
    const ad = attackDirOf(forSide);
    if (taker) {
      taker.x = clamp(x - ad * 16, 10, PITCH.w - 10);
      taker.y = y;
    }
    const gx = oppGoalX(forSide);
    const gy = PITCH.h / 2;
    const toGoal = normalize(gx - x, gy - y);
    const goalDist = Math.hypot(gx - x, gy - y);
    if (goalDist < 380) {
      const n = goalDist < 230 ? 4 : 3;
      const wx = x + toGoal.x * 92;
      const wy = y + toGoal.y * 92;
      const px = -toGoal.y;
      const py = toGoal.x;
      const defs = match.players
        .filter((p) => p.teamSide !== forSide && !p.isGK)
        .sort((a, b) => Math.hypot(a.x - wx, a.y - wy) - Math.hypot(b.x - wx, b.y - wy))
        .slice(0, n);
      defs.forEach((p, i) => {
        const off = (i - (n - 1) / 2) * 13;
        p.x = clamp(wx + px * off, 8, PITCH.w - 8);
        p.y = clamp(wy + py * off, 12, PITCH.h - 12);
      });
    }
    for (const p of match.players) {
      if (p.teamSide === forSide || p.isGK) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < 70) {
        const n = d > 1 ? normalize(p.x - x, p.y - y) : { x: ad, y: 0 };
        p.x = clamp(x + n.x * 72, 8, PITCH.w - 8);
        p.y = clamp(y + n.y * 72, 12, PITCH.h - 12);
      }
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

/**
 * Impedimento (estilo WE): ao tocar a bola (passe/chute), marca os atacantes que
 * estavam além da linha do penúltimo defensor e da bola. Se um deles receber, é falta.
 * Não há impedimento em lateral, tiro de meta e escanteio.
 */
function offsideLineX(match, attackingSide) {
  const defSide = attackingSide === 'home' ? 'away' : 'home';
  const xs = match.players.filter((p) => p.teamSide === defSide).map((p) => p.x);
  xs.sort((a, b) => (attackingSide === 'home' ? b - a : a - b));
  return xs.length > 1 ? xs[1] : xs[0];
}

function markOffsideCandidates(match, player, kind) {
  match._offside = null;
  if (kind !== 'pass' && kind !== 'shot') return;
  if (['throwin', 'goalkick', 'corner'].includes(match.phase)) return;
  const side = player.teamSide;
  const ad = attackDirOf(side);
  const line = offsideLineX(match, side);
  const ballX = player.x;
  const set = new Set();
  for (const q of match.players) {
    if (q.teamSide !== side || q.id === player.id) continue;
    const beyondLine = (q.x - line) * ad > 0;
    const beyondBall = (q.x - ballX) * ad > 0;
    const oppHalf = (q.x - PITCH.w / 2) * ad > 0;
    if (beyondLine && beyondBall && oppHalf) set.add(q.id);
  }
  if (set.size) match._offside = { side, ids: set, kickerId: player.id };
}

function checkOffside(match, player) {
  const off = match._offside;
  const ball = match.ball;
  if (!off) return false;
  if (player.teamSide !== off.side) {
    match._offside = null; // adversário tocou: impedimento anulado
    return false;
  }
  if (!off.ids.has(player.id)) return false;
  match._offside = null;
  const defSide = off.side === 'home' ? 'away' : 'home';
  sfxEvent(match, 'whistle');
  const spot = clamp(player.x - attackDirOf(off.side) * 6, 30, PITCH.w - 30);
  placeSetPiece(match, 'freekick', defSide, spot, clamp(player.y, 20, PITCH.h - 20));
  match.message = 'IMPEDIMENTO!';
  match._offsideCount = (match._offsideCount || 0) + 1;
  return true;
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
  const kind = opts.kind || 'pass';
  sfxEvent(match, kind === 'shot' ? 'kick' : 'pass', clamp(speed / 700, 0.25, 1));
  markOffsideCandidates(match, player, kind);
  if (kind === 'shot' && match.stats) {
    match.stats[player.teamSide].shots++;
    match._shot = { side: player.teamSide, counted: false, t: match.playAccum || 0 };
  }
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
  const mul = clamp(0.38 + powerMul * 0.88, 0.38, 1.22);
  const base = throughBias > 0.7 ? 285 + d * 0.52 : 210 + d * 0.5;
  const speed = clamp(base * mul, 160, 580);
  const loft = throughBias > 0.7 ? 18 + powerMul * 25 : powerMul > 0.85 ? 12 : 0;
  releaseBall(match, player, speed, aimX, aimY, {
    loft,
    startZ: BALL_REST_Z + (loft > 0 ? 3 : 0),
    receiverId: target.id,
    looseTime: 0.16,
    kind: 'pass',
  });
  match.lastPassTime = match.playAccum;
  const ball = match.ball;
  if (player.attr) {
    const err = (1 - player.attr.passing) * 0.09;
    const ang = (Math.random() - 0.5) * 2 * err;
    const c = Math.cos(ang);
    const sn = Math.sin(ang);
    const nvx = ball.vx * c - ball.vy * sn;
    ball.vy = ball.vx * sn + ball.vy * c;
    ball.vx = nvx;
  }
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
  let scatter = (Math.random() - 0.5) * (28 + powerMul * 42 + widePenalty * 50);
  let aimY;
  let curveSide = 0;
  if (player.isHumanSide) {
    // Assistência de mira: a direção do analógico escolhe o canto; sem direção,
    // mira no canto mais afastado do goleiro. Dispersão menor que a da IA.
    const mv = moveVector();
    const half = PITCH.goalW / 2 - 9;
    const gk = match.players.find((q) => q.isGK && q.teamSide !== player.teamSide);
    if (Math.abs(mv.y) > 0.3) {
      aimY = goalCy + Math.sign(mv.y) * half;
    } else if (gk && Math.abs(gk.y - goalCy) > 6) {
      aimY = goalCy - Math.sign(gk.y - goalCy) * half * 0.85;
    } else {
      aimY = goalCy + (Math.random() < 0.5 ? -1 : 1) * half * 0.8;
    }
    const shootQ = player.attr ? player.attr.shooting : 0.75;
    scatter = (Math.random() - 0.5) * (10 + powerMul * 26 + widePenalty * 30) * (1.35 - shootQ * 0.6);
    aimY += scatter;
    // Chute colocado (direção para o canto + pouca força): efeito que fecha no canto
    if (Math.abs(mv.y) > 0.3 && powerMul < 0.85) {
      curveSide = Math.sign(aimY - goalCy) || 1;
    }
  } else {
    if (player.attr) scatter *= 1.3 - player.attr.shooting * 0.5;
    scatter += (Math.random() - 0.5) * 2 * diffOf(match).aiError * 300;
    aimY = goalCy + Math.sin(aimBias) * 36 + scatter;
  }
  const d = Math.abs(goalX - player.x);
  const mul = clamp(0.48 + powerMul * 0.95, 0.48, 1.38);
  const power = clamp(440 + (1 - d / PITCH.w) * 160 - widePenalty * 80, 360, 700) * mul;
  const loft = 22 + powerMul * 48 + widePenalty * 20;
  const ad0 = attackDirOf(player.teamSide);
  let curveSpin = 0;
  if (curveSide) {
    // mira por fora e deixa o efeito trazer a bola de volta para dentro
    const tFly = d / Math.max(power, 1);
    const k = 85;
    const off = Math.min(26, 0.5 * k * 2.2 * tFly * tFly * 0.9);
    aimY += curveSide * off;
    curveSpin = -curveSide * k * ad0;
  } else if (!player.isHumanSide && Math.random() < 0.35) {
    curveSpin = (Math.random() - 0.5) * 70;
  }
  releaseBall(match, player, power, goalX, clamp(aimY, goalCy - PITCH.goalW * 0.7, goalCy + PITCH.goalW * 0.7), {
    loft,
    startZ: BALL_REST_Z + 4,
    cool: 0.28,
    looseTime: 0.2,
    kind: 'shot',
  });
  if (curveSpin) match.ball.spin = clamp(curveSpin, -90, 90);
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

/** Bola a meia altura perto do jogador: dá para emendar de voleio. */
function canVolley(match, player) {
  const ball = match.ball;
  if (ball.owner) return false;
  if (player.cool > 0 || player.sliding > 0 || player.down > 0) return false;
  const z = ball.z ?? BALL_REST_Z;
  if (z < BALL_REST_Z + 3 || z >= HEAD_Z_MIN) return false;
  return dist(player, ball) < player.radius + 24;
}

function tryVolley(match, player) {
  const ball = match.ball;
  const goalX = oppGoalX(player.teamSide);
  const goalCy = PITCH.h / 2;
  const d = Math.abs(goalX - player.x);
  const q = player.attr ? player.attr.shooting : 0.7;
  const mv = player.isHumanSide ? moveVector() : { x: 0, y: 0 };
  const corner = Math.abs(mv.y) > 0.3 ? Math.sign(mv.y) : Math.random() < 0.5 ? -1 : 1;
  // voleio é difícil: mais dispersão, mais ainda de longe ou com bola rápida
  const spdIn = Math.hypot(ball.vx, ball.vy);
  const scatter = (Math.random() - 0.5) * (30 + d * 0.12 + spdIn * 0.05) * (1.4 - q * 0.6);
  const aimY = goalCy + corner * (PITCH.goalW / 2 - 12) + scatter;
  const power = clamp(560 + spdIn * 0.25, 520, 760);
  const loft = (ball.z > 6 ? 40 : 20) + Math.random() * 40;
  ball.owner = null;
  releaseBall(match, player, power, goalX, aimY, { loft, startZ: Math.max(ball.z, BALL_REST_Z + 3), cool: 0.3, kind: 'shot' });
  match.message = 'VOLEIO!';
  match._headerMsgT = 0.9;
  return true;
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

/** Falta: marca tiro livre para o time do jogador derrubado. */
function commitFoul(match, fouler, victim, kind = 'standing') {
  if (match.phase !== 'play' || !victim) return;
  const card = decideCard(match, fouler, victim, kind);
  const forSide = victim.teamSide;
  const x = clamp(victim.x, 30, PITCH.w - 30);
  const y = clamp(victim.y, 20, PITCH.h - 20);
  if (match.stats) match.stats[fouler.teamSide].fouls++;
  sfxEvent(match, 'whistle');
  placeSetPiece(match, 'freekick', forSide, x, y);
  match.message = `FALTA — ${forSide === 'home' ? 'TIRO LIVRE' : 'TIRO LIVRE DO ADVERSÁRIO'}`;
  fouler.down = Math.max(fouler.down || 0, 0.4);
  victim.down = 0;
  if (card) bookPlayer(match, fouler, card);
}

/** Só para testes (?debug=1): força uma falta entre dois jogadores. */
export function debugFoul(match, foulerId, victimId, kind = 'slide') {
  const f = match.players.find((q) => q.id === foulerId);
  const v = match.players.find((q) => q.id === victimId);
  if (f && v) commitFoul(match, f, v, kind);
}

/** Árbitro: decide cartão pela gravidade (carrinho, por trás, chance clara de gol). */
function decideCard(match, fouler, victim, kind) {
  const ad = attackDirOf(victim.teamSide);
  const vf = facingVector(victim);
  const fromBehind = (victim.x - fouler.x) * ad > 4 && vf.x * ad > 0.3;
  const goalX = oppGoalX(victim.teamSide);
  const distGoal = Math.hypot(goalX - victim.x, PITCH.h / 2 - victim.y);
  // último homem: nenhum defensor de linha entre a vítima e o gol
  const coverers = match.players.filter(
    (q) => q.teamSide === fouler.teamSide && !q.isGK && q.id !== fouler.id && (q.x - victim.x) * ad > 0,
  ).length;
  const clearChance = distGoal < 340 && coverers === 0 && (victim.x - fouler.x) * ad > -6;
  if (clearChance && !fouler.isGK && Math.random() < 0.75) return 'red';
  let pY = kind === 'slide' ? 0.3 : 0.1;
  if (fromBehind) pY += 0.3;
  if (clearChance) pY += 0.4;
  if (kind === 'slide' && fromBehind && Math.random() < 0.08) return 'red';
  return Math.random() < pY ? 'yellow' : null;
}

function bookPlayer(match, p, card) {
  match.cards = match.cards || [];
  p.yellows = p.yellows || 0;
  let shown = card;
  if (card === 'yellow') {
    p.yellows++;
    if (p.yellows >= 2) shown = 'second';
  }
  match.cards.push({ side: p.teamSide, name: p.name, number: p.number, card: shown });
  match.cardShow = { name: p.name, card: shown, t: 2.4 };
  if (shown === 'yellow') {
    match.message = `CARTÃO AMARELO — ${p.name}`;
    return;
  }
  match.message = shown === 'second' ? `2º AMARELO → VERMELHO — ${p.name}` : `CARTÃO VERMELHO — ${p.name}`;
  if (p.isGK) return; // goleiro não sai (sem reserva no elenco do jogo)
  // Expulso: sai de campo
  const idx = match.players.indexOf(p);
  if (idx >= 0) match.players.splice(idx, 1);
  if (match.controlledId === p.id) {
    const mates = match.players.filter((q) => q.teamSide === p.teamSide && !q.isGK);
    mates.sort((a, b) => dist(a, match.ball) - dist(b, match.ball));
    if (mates[0]) match.controlledId = mates[0].id;
  }
  if (match.ball.lastTouch === p) match.ball.lastTouch = null;
  if (match.ball.passReceiverId === p.id) match.ball.passReceiverId = null;
  match.sentOff = match.sentOff || { home: 0, away: 0 };
  match.sentOff[p.teamSide]++;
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
      // Fail — stumble; às vezes pega o adversário (falta)
      player.down = 0.28;
      if (Math.random() < 0.22) commitFoul(match, player, owner, 'standing');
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
          // Errou a bola — carrinho no adversário costuma ser falta
          owner.cool = 0.18;
          player.down = Math.max(player.down, 0.35);
          if (Math.random() < 0.6) commitFoul(match, player, owner, 'slide');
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
  if (match._offside && dist(player, ball) <= player.radius + ball.r + 12 && (ball.z ?? BALL_REST_Z) < 30) {
    // Impedimento: atacante impedido participa da jogada
    if (checkOffside(match, player)) return false;
  }
  if (match.playAccum < (ball.looseUntil || 0) && ball.lastTouch === player) return false;
  if (player.cool > 0 || player.down > 0 || player.sliding > 0) return false;

  const z = ball.z ?? BALL_REST_Z;
  if (z > BALL_REST_Z + 9 && !player.isGK) return false;

  const d = dist(player, ball);
  const reach = player.radius + ball.r + (player.isGK ? 12 : poke ? 10 : 5);
  if (d > reach) return false;

  if (player.isGK && !poke) {
    const spd = Math.hypot(ball.vx, ball.vy);
    const shot = match._shot && match._shot.side !== player.teamSide;
    const fromSide = Math.abs(ball.y - player.y);
    const diving = (player.diveT || 0) > 0;
    // Chute forte, colocado longe do corpo ou em mergulho: espalma (rebote) em vez de segurar
    const parryChance = clamp((spd - 300) / 380 + (shot ? 0.12 : 0) + (diving ? 0.25 : 0) + (fromSide > 12 ? 0.15 : 0) - (z > 20 ? 0.1 : 0), 0, 0.85);
    if (spd > 260 && Math.random() < parryChance) {
      const ad = attackDirOf(player.teamSide);
      const side = ball.y >= PITCH.h / 2 ? 1 : -1;
      const wide = Math.abs(ball.y - PITCH.h / 2) > PITCH.goalW / 2 - 6 || Math.random() < 0.35;
      ball.owner = null;
      if (wide) {
        // espalma para escanteio
        ball.vx = -ad * (60 + Math.random() * 60);
        ball.vy = side * (200 + Math.random() * 120);
      } else {
        // rebote para frente, na área
        ball.vx = ad * (140 + Math.random() * 120);
        ball.vy = (Math.random() - 0.5) * 220;
      }
      ball.vz = 60 + Math.random() * 70;
      ball.z = Math.max(ball.z, BALL_REST_Z + 1);
      ball.lastTouch = player;
      ball.passReceiverId = null;
      ball.looseUntil = match.playAccum + 0.12;
      player.cool = 0.25;
      match.message = 'DEFESA!';
      match._headerMsgT = 1.0;
      if (match._shot && match.stats && !match._shot.counted) {
        match._shot.counted = true;
        match.stats[match._shot.side].onTarget++;
      }
      sfxEvent(match, 'kick', 0.4);
      return false;
    }
    if (spd > 200) {
      match.message = 'DEFESA!';
      match._headerMsgT = 1.0;
    }
  }

  const relVx = ball.vx - player.vx;
  const relVy = ball.vy - player.vy;
  const relSpd = Math.hypot(relVx, relVy);
  const toBall = normalize(ball.x - player.x, ball.y - player.y);
  const face = facingVector(player);
  const approach = dot(face.x, face.y, toBall.x, toBall.y);
  let skill = player.touchSkill || 0.6;
  const back = match._oneTwoBack && match._oneTwoBack.id === player.id && match.playAccum < match._oneTwoBack.until;
  const wallPass = (match._oneTwo && match._oneTwo.receiverId === player.id) || back;
  if (wallPass) skill = 1.2; // parede de um-dois: domínio limpo

  // Heavy ball / bad angle → bobble (deflection, no ownership)
  const trapChance = clamp(
    0.42 + skill * 0.42 + Math.max(0, approach) * 0.28 - relSpd / 950 - (z - BALL_REST_Z) * 0.028,
    0.12,
    0.96,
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
  if (player.isHumanSide && !player.isGK && !(wallPass && !back)) match.controlledId = player.id;
  if (back) match._oneTwoBack = null;
  if (player.isGK) player.cool = 0.4;
  return true;
}

function updateChargeAction(match, player, sprint, dt) {
  const shootDown = wantsShoot();
  const throughDown = wantsThrough();
  const crossDown = wantsCross();
  const passDown = wantsPass();

  if (shootDown || throughDown || crossDown || passDown) {
    const action = shootDown ? 'shoot' : throughDown ? 'through' : crossDown ? 'cross' : 'pass';
    if (match.chargeAction !== action) {
      match.chargeAction = action;
      match.chargePower = 0.12;
    } else {
      const rate = action === 'shoot' ? 0.95 : action === 'cross' ? 1.1 : action === 'through' ? 1.2 : 1.35;
      match.chargePower = clamp(match.chargePower + dt * rate, 0, 1);
    }
    // Um-dois: durante a carga do passe, o botão de troca (Q / L1) pede "tabela".
    if (action === 'pass' && wantsSwitch()) match._oneTwoArmed = true;
    return;
  }

  if (match.chargeAction && match.chargePower > 0) {
    const pow = match.chargePower;
    const action = match.chargeAction;
    match.chargePower = 0;
    match.chargeAction = null;
    if (action === 'shoot') tryShoot(match, player, pow);
    else if (action === 'cross') tryLoftedPass(match, player, pow);
    else if (action === 'through') tryThroughBall(match, player, pow, sprint);
    else if (match._oneTwoArmed) doOneTwo(match, player, pow);
    else tryPass(match, player, false, pow);
    match._oneTwoArmed = false;
    match._switchSuppress = wantsSwitch() ? 1 : 0;
    return;
  }

  match.chargePower = 0;
  match.chargeAction = null;
}

/** Direção de mira: analógico/setas se houver direção; senão, para onde o jogador olha. */
function aimDir(player) {
  const mv = moveVector();
  if (Math.hypot(mv.x, mv.y) > 0.3) return normalize(mv.x, mv.y);
  return facingVector(player);
}

/** Passe em profundidade: bola no espaço à frente de um companheiro que corre. */
function tryThroughBall(match, player, powerMul = 0.6, lofted = false) {
  const ad = attackDirOf(player.teamSide);
  const dir = aimDir(player);
  let best = null;
  let bestScore = -Infinity;
  for (const p of match.players) {
    if (p.teamSide !== player.teamSide || p.id === player.id || p.isGK) continue;
    const dx = p.x - player.x;
    const dy = p.y - player.y;
    const d = Math.hypot(dx, dy);
    if (d < 30 || d > 520) continue;
    const nd = normalize(dx, dy);
    const align = nd.x * dir.x + nd.y * dir.y;
    if (align < 0.35) continue;
    const forward = dx * ad;
    const score = align * 140 + forward * 0.8 + openness(match, p) * 50 - d * 0.05;
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }
  let aimX;
  let aimY;
  let lead = 70 + powerMul * 90;
  if (best) {
    aimX = best.x + best.vx * 0.45 + ad * lead;
    aimY = best.y + best.vy * 0.45;
    best.runTarget = { x: clamp(aimX + ad * 20, 25, PITCH.w - 25), y: clamp(aimY, 25, PITCH.h - 25), t: 1.8 };
  } else {
    const d = 180 + powerMul * 160;
    aimX = player.x + dir.x * d + ad * 40;
    aimY = player.y + dir.y * d;
  }
  aimX = clamp(aimX, 12, PITCH.w - 12);
  aimY = clamp(aimY, 12, PITCH.h - 12);
  const d = Math.hypot(aimX - player.x, aimY - player.y);
  const passQ = player.attr ? player.attr.passing : 0.7;
  const speed = clamp((250 + d * 0.55) * (0.8 + powerMul * 0.4) * (0.9 + passQ * 0.15), 200, 600);
  releaseBall(match, player, speed, aimX, aimY, {
    loft: lofted ? clamp(90 + d * 0.25, 110, 230) : 0,
    startZ: lofted ? BALL_REST_Z + 4 : BALL_REST_Z,
    receiverId: best ? best.id : null,
    looseTime: 0.16,
    kind: 'pass',
  });
  match.lastPassTime = match.playAccum;
  match.lastPassKind = lofted ? 'through-lob' : 'through';
}

/** Lançamento (◯/W): bola alta para um companheiro; perto da linha de fundo vira cruzamento. */
function tryLoftedPass(match, player, powerMul = 0.7) {
  const ad = attackDirOf(player.teamSide);
  const goalDist = Math.abs(oppGoalX(player.teamSide) - player.x);
  const wide = Math.abs(player.y - PITCH.h / 2) > 150;
  if (goalDist < 330 && wide) {
    tryCross(match, player, powerMul);
    match.lastPassKind = 'cross';
    return;
  }
  const dir = aimDir(player);
  let best = null;
  let bestScore = -Infinity;
  for (const p of match.players) {
    if (p.teamSide !== player.teamSide || p.id === player.id || p.isGK) continue;
    const dx = p.x - player.x;
    const dy = p.y - player.y;
    const d = Math.hypot(dx, dy);
    if (d < 60 || d > 560) continue;
    const nd = normalize(dx, dy);
    const align = nd.x * dir.x + nd.y * dir.y;
    if (align < 0.3) continue;
    const score = align * 130 + dx * ad * 0.4 + openness(match, p) * 60 - d * 0.04;
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }
  let aimX;
  let aimY;
  if (best) {
    aimX = best.x + best.vx * 0.5 + ad * 15;
    aimY = best.y + best.vy * 0.5;
  } else {
    const d = 200 + powerMul * 180;
    aimX = player.x + dir.x * d;
    aimY = player.y + dir.y * d;
  }
  const d = Math.hypot(aimX - player.x, aimY - player.y);
  const speed = clamp((170 + d * 0.42) * (0.75 + powerMul * 0.45), 160, 520);
  const loft = clamp(150 + d * 0.32 + powerMul * 60, 160, 340);
  releaseBall(match, player, speed, aimX, aimY, {
    loft,
    startZ: BALL_REST_Z + 6,
    receiverId: best ? best.id : null,
    looseTime: 0.25,
  });
  match.lastPassKind = 'lob';
}

/** Um-dois (tabela): passe curto e o passador dispara para frente para receber de volta. */
/** Devolução do um-dois: mira onde o companheiro estará quando a bola chegar. */
function oneTwoReturn(match, wall, passer) {
  const ad = attackDirOf(wall.teamSide);
  const pvx = passer.vx || 0;
  const pvy = passer.vy || 0;
  let tx = passer.x + ad * 20;
  let ty = passer.y;
  let speed = 300;
  for (let i = 0; i < 4; i++) {
    const d = Math.hypot(tx - wall.x, ty - wall.y);
    speed = clamp(220 + d * 0.5, 240, 420);
    const t = d / (speed * 0.85);
    tx = passer.x + pvx * t + ad * 20;
    ty = passer.y + pvy * t;
  }
  releaseBall(match, wall, speed, tx, ty, { receiverId: passer.id, looseTime: 0.16 });
  match._oneTwoBack = { id: passer.id, until: match.playAccum + 2.5 };
  match.message = 'TABELA!';
  match._headerMsgT = 0.9;
}

function doOneTwo(match, player, powerMul = 0.5) {
  const ad = attackDirOf(player.teamSide);
  tryPass(match, player, false, Math.min(powerMul, 0.5));
  const receiverId = match.ball.passReceiverId;
  if (!receiverId || match.ball.owner === player) return; // sem alvo: não arma o um-dois
  match._oneTwo = { passerId: player.id, receiverId, t: 2.6 };
  player.runTarget = { x: clamp(player.x + ad * 170, 25, PITCH.w - 25), y: player.y, t: 1.8 };
  match.lastPassKind = 'one-two';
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

  // Domínio / drible curto (C, Espaço, R2): anda mais devagar com a bola colada ao pé
  const closeCtrl = wantsClose() && match.ball.owner === player;
  player.closeCtrl = closeCtrl;
  player.vx = mv.x * spd * (closeCtrl ? 0.62 : 1);
  player.vy = mv.y * spd * (closeCtrl ? 0.62 : 1);

  // Defesa: segurar o botão de pressão leva o jogador até o portador; profundidade chama o 2º marcador
  match.secondPressId = null;
  if (defending && match.phase === 'play') {
    const carrier = match.ball.owner;
    if (wantsTackle() && Math.hypot(mv.x, mv.y) < 0.2) {
      const n = normalize(carrier.x - player.x, carrier.y - player.y);
      const dd = dist(player, carrier);
      if (dd > 22) {
        player.vx = n.x * spd * 0.95;
        player.vy = n.y * spd * 0.95;
      }
    }
    if (wantsSecondPress()) {
      let best = null;
      let bd = Infinity;
      for (const q of match.players) {
        if (q.teamSide !== 'home' || q.isGK || q.id === player.id) continue;
        const dq = dist(q, carrier);
        if (dq < bd) { bd = dq; best = q; }
      }
      if (best) {
        match.secondPressId = best.id;
        best.runTarget = { x: carrier.x + carrier.vx * 0.2, y: carrier.y + carrier.vy * 0.2, t: 0.25 };
      }
    }
  }

  if (sprint && (Math.abs(mv.x) > 0.1 || Math.abs(mv.y) > 0.1)) {
    player.stamina = clamp(player.stamina - dt * 0.085 * (1.3 - (player.attr ? player.attr.stamina : 0.75) * 0.5), 0.28, 1);
  } else {
    player.stamina = clamp(player.stamina + dt * 0.045, 0.28, 1);
  }

  const withBall =
    match.ball.owner === player ||
    (humanNearBall(match, player) &&
      (!match.ball.owner || match.ball.owner.teamSide === player.teamSide));

  match.headerReady = false;

  // Set pieces: allow pass/cross/shoot from taker
  const setPhases = ['kickoff', 'throwin', 'goalkick', 'corner', 'freekick'];
  const onSetPiece = setPhases.includes(match.phase);

  if (match.ball.owner === player) {
    const ot = match._oneTwo;
    if (ot && ot.receiverId === player.id) {
      const passer = match.players.find((q) => q.id === ot.passerId);
      if (passer) {
        oneTwoReturn(match, player, passer);
        if (passer.isHumanSide) match.controlledId = passer.id;
        match.message = 'TABELA!';
        match._headerMsgT = 0.9;
      }
      match._oneTwo = null;
      return;
    }
    updateChargeAction(match, player, sprint, dt);
    // Sprint dribble risk — occasional heavy touch
    if (sprint && Math.hypot(player.vx, player.vy) > 130 && Math.random() < dt * 0.35) {
      maybeHeavyDribbleTouch(match, player);
    }
  } else if (!match.ball.owner && canVolley(match, player) && wantsShoot()) {
    consumeShoot();
    tryVolley(match, player);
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

/* ───────────── AI / tactics ───────────── */

function teamPlayers(match, side, outfieldOnly = true) {
  return match.players.filter(
    (p) => p.teamSide === side && (!outfieldOnly || !p.isGK),
  );
}

function roleLine(p) {
  if (p.role === 'GK') return 'gk';
  if (p.role === 'CB' || p.role === 'RB' || p.role === 'LB') return 'def';
  if (p.role === 'CM' || p.role === 'RM' || p.role === 'LM') return 'mid';
  return 'att';
}

/** ST subtypes: drop (link) vs stretch; CM: hold vs box. */
function roleVariant(p) {
  const idx = parseInt(String(p.id).split('-')[1], 10) || 0;
  if (p.role === 'ST') return idx === 9 ? 'drop' : 'stretch';
  if (p.role === 'CM') return idx === 6 ? 'box' : 'hold';
  return 'std';
}

/**
 * Once per frame: block shift + defensive role assignment per team.
 * Roles: press | cover | mark | hold — prevents swarming.
 */
function refreshTeamTactics(match) {
  match._tactics = match._tactics || { home: {}, away: {} };
  const curOwner = match.ball.owner ? match.ball.owner.id : null;
  if (curOwner !== match._lastOwnerId) {
    match._lastOwnerId = curOwner;
    match._ownSince = match.playAccum || 0;
  }
  for (const side of ['home', 'away']) {
    const ball = match.ball;
    const teamHasBall = !!(ball.owner && ball.owner.teamSide === side);
    const loose = !ball.owner;
    const ad = attackDirOf(side);
    const own = ownGoalX(side);
    const opp = oppGoalX(side);
    const outfield = teamPlayers(match, side, true);

    // Mid-block / attack block X (team moves as a unit with the ball)
    let blockX;
    if (teamHasBall) {
      // Push up with ball, keep structure
      blockX = lerp(PITCH.w / 2, ball.x, 0.42) + ad * 55;
    } else if (loose) {
      blockX = lerp(own + ad * 220, ball.x - ad * 50, 0.5);
    } else {
      // Defend: compact mid-block between own goal and ball (deny central)
      const depth = side === 'away' ? 0.52 : 0.48; // away presses a touch higher
      blockX = lerp(own + ad * 180, ball.x - ad * 90, depth);
    }
    // Clamp block so lines don't collapse into own six-yard
    if (side === 'home') blockX = clamp(blockX, 160, PITCH.w - 120);
    else blockX = clamp(blockX, 120, PITCH.w - 160);

    // Ball-side Y bias for compactness
    const ballSideY = ball.y;

    // Assign press / cover by distance (only 1 press + 1 cover)
    for (const p of outfield) {
      p.defRole = 'hold';
      p.markId = null;
    }
    const byDist = [...outfield].sort((a, b) => dist(a, ball) - dist(b, ball));
    let pressTrigger = false;
    if (!teamHasBall) {
      // Gatilhos de pressão: adversário de costas, encostado na lateral ou acabou de dominar
      const owner = ball.owner;
      if (owner) {
        const f = facingVector(owner);
        const backToGoal = f.x * attackDirOf(owner.teamSide) < -0.35;
        const touchline = owner.y < 55 || owner.y > PITCH.h - 55;
        const fresh = (match.playAccum || 0) - (match._ownSince || 0) < 0.6;
        pressTrigger = backToGoal || touchline || fresh;
      }
      const pressRange = (side === 'away' ? 260 : 230) + (pressTrigger ? 90 : 0);
      if (byDist[0] && dist(byDist[0], ball) < pressRange) {
        byDist[0].defRole = 'press';
      }
      if (byDist[1] && dist(byDist[1], ball) < pressRange + 40) {
        // com gatilho, o segundo homem também aperta (dobra a marcação)
        byDist[1].defRole = pressTrigger && side === 'away' && dist(byDist[1], ball) < 150 ? 'press' : 'cover';
      }
    }

    // Linha de impedimento: zagueiros alinhados numa mesma altura
    let lineX = blockX - ad * 120;
    if (!teamHasBall) {
      // não ficar à frente da bola; sobe quando a bola vai para trás
      const goalSideOfBall = ball.x - ad * 45;
      lineX = ad > 0 ? Math.min(lineX, goalSideOfBall) : Math.max(lineX, goalSideOfBall);
      if (ball.owner && ((ball.owner.vx || 0) * ad > 60)) lineX += ad * 20; // adversário recuando: sobe a linha
    }
    const minLine = own + ad * 95;
    lineX = ad > 0 ? Math.max(lineX, minLine) : Math.min(lineX, minLine);

    // Mark assignment: prioritize threats in our box, then nearest attackers
    assignMarks(match, side);

    match._tactics[side] = {
      teamHasBall,
      loose,
      blockX,
      lineX,
      pressTrigger,
      ballSideY,
      ad,
      own,
      opp,
    };
  }
}

function assignMarks(match, side) {
  const defs = match.players.filter(
    (p) =>
      p.teamSide === side &&
      (p.role === 'CB' || p.role === 'RB' || p.role === 'LB'),
  );
  const mids = match.players.filter(
    (p) => p.teamSide === side && (p.role === 'CM' || p.role === 'RM' || p.role === 'LM'),
  );
  const threats = match.players
    .filter((p) => p.teamSide !== side && !p.isGK)
    .map((a) => {
      const inBox = inPenaltyBox(a.x, a.y, side) ? 0 : 1;
      const goalDist = Math.abs(a.x - ownGoalX(side));
      const central = Math.abs(a.y - PITCH.h / 2);
      return { a, score: inBox * 500 + goalDist + central * 0.25 };
    })
    .sort((u, v) => u.score - v.score)
    .map((u) => u.a);

  const usedDefs = new Set();
  // First 3 threats → defenders
  for (let i = 0; i < Math.min(3, threats.length); i++) {
    const threat = threats[i];
    let best = null;
    let bestD = Infinity;
    for (const d of defs) {
      if (usedDefs.has(d.id)) continue;
      // Prefer natural side matchup
      const sideBias = Math.abs(d.homeY - threat.y) * 0.35;
      const dlt = dist(d, threat) + sideBias;
      if (dlt < bestD) {
        bestD = dlt;
        best = d;
      }
    }
    if (best) {
      best.markId = threat.id;
      best.defRole = best.defRole === 'press' ? 'press' : 'mark';
      usedDefs.add(best.id);
    }
  }
  // Next threats → midfielders track
  const usedMids = new Set();
  for (let i = 3; i < Math.min(5, threats.length); i++) {
    const threat = threats[i];
    let best = null;
    let bestD = Infinity;
    for (const m of mids) {
      if (usedMids.has(m.id) || m.defRole === 'press') continue;
      const dlt = dist(m, threat);
      if (dlt < bestD) {
        bestD = dlt;
        best = m;
      }
    }
    if (best && bestD < 220) {
      best.markId = threat.id;
      if (best.defRole === 'hold') best.defRole = 'mark';
      usedMids.add(best.id);
    }
  }
}

function seek(p, tx, ty, speed) {
  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  if (d < 5) {
    p.vx *= 0.45;
    p.vy *= 0.45;
    return;
  }
  const n = normalize(dx, dy);
  const cur = Math.hypot(p.vx, p.vy);
  const desiredX = n.x * speed;
  const desiredY = n.y * speed;
  const blend = cur > 35 ? 0.16 : 0.26;
  p.vx = lerp(p.vx, desiredX, blend);
  p.vy = lerp(p.vy, desiredY, blend);
}

/**
 * Formation slot in the moving team block — looks like a match diagram.
 */
function shapeTarget(match, p, tact) {
  const ball = match.ball;
  const ad = tact.ad;
  const teamHasBall = tact.teamHasBall;
  const variant = roleVariant(p);
  const line = roleLine(p);

  // Slot X relative to block (formation home → block-centered)
  // homeX is absolute kickoff slot; convert to offset from team "rest" midfield
  const restMidX = p.teamSide === 'home' ? PITCH.w * 0.36 : PITCH.w * 0.64;
  const slotOffX = p.homeX - restMidX;
  let tx = tact.blockX + slotOffX;

  // Role depth adjustments inside the block
  if (line === 'def') {
    tx = lerp(tx, tact.own + ad * (p.role === 'CB' ? 150 : 170), teamHasBall ? 0.08 : 0.22);
    // Fullbacks don't abandon line when defending
    if (!teamHasBall && (p.role === 'RB' || p.role === 'LB')) {
      tx = lerp(tx, tact.own + ad * 175, 0.2);
    }
  } else if (line === 'mid') {
    if (variant === 'hold' && p.role === 'CM') {
      tx = lerp(tx, tact.blockX - ad * 25, 0.35); // sit
    } else if (variant === 'box' && p.role === 'CM') {
      tx = lerp(tx, tact.blockX + ad * (teamHasBall ? 40 : -10), 0.3);
    }
    if ((p.role === 'RM' || p.role === 'LM') && teamHasBall) {
      tx += ad * 35; // push width forward
    }
  } else if (line === 'att') {
    if (variant === 'drop') {
      tx = lerp(tx, tact.blockX + ad * (teamHasBall ? 50 : -30), 0.4);
    } else {
      tx = lerp(tx, tact.blockX + ad * (teamHasBall ? 95 : 10), 0.45);
    }
  }

  // Y: hold horizontal lanes; compact toward ball side when defending
  let lanePull = 0.06;
  if (line === 'att' && teamHasBall) lanePull = 0.18;
  if (line === 'mid') lanePull = teamHasBall ? 0.1 : 0.14;
  if (line === 'def') lanePull = teamHasBall ? 0.05 : 0.12;
  let ty = lerp(p.homeY, ball.y, lanePull);

  // Defensive compactness toward ball-side half
  if (!teamHasBall) {
    const towardBall = lerp(p.homeY, tact.ballSideY, line === 'def' ? 0.28 : 0.2);
    ty = lerp(ty, towardBall, 0.55);
    // Deny central: push wide mids slightly wider when ball central, pinch when ball wide
    if (p.role === 'CM') {
      const pinch = clamp(1 - Math.abs(ball.y - PITCH.h / 2) / 280, 0, 1);
      ty = lerp(ty, PITCH.h / 2, pinch * 0.25);
    }
  } else {
    // Attack width: wings stay wide
    if (p.role === 'RM') ty = lerp(ty, Math.min(p.homeY, 70), 0.5);
    if (p.role === 'LM') ty = lerp(ty, Math.max(p.homeY, PITCH.h - 70), 0.5);
    if (p.role === 'RB') ty = lerp(ty, Math.min(p.homeY, 90), 0.35);
    if (p.role === 'LB') ty = lerp(ty, Math.max(p.homeY, PITCH.h - 90), 0.35);
    // ST pair: one channel near ball, one far-side stretch
    if (p.role === 'ST') {
      if (variant === 'stretch') {
        const far = p.homeY < PITCH.h / 2 ? PITCH.h * 0.7 : PITCH.h * 0.3;
        ty = lerp(ty, far, 0.35);
      } else {
        ty = lerp(ty, ball.y, 0.3);
      }
    }
  }

  // Marking override — goal-side of threat
  if (p.markId && !teamHasBall) {
    const threat = match.players.find((o) => o.id === p.markId);
    if (threat) {
      const goalSideX = threat.x - ad * 16;
      tx = lerp(tx, goalSideX, p.role === 'CB' ? 0.72 : 0.55);
      ty = lerp(ty, threat.y, 0.65);
      // Stay goal-side (between threat and own goal)
      if (sideIsGoalSide(p, threat)) {
        /* ok */
      } else {
        tx = lerp(tx, ownGoalX(p.teamSide) + ad * 40, 0.2);
      }
    }
  }

  // Defensores seguram a linha de impedimento (exceto bola dentro da área)
  if (line === 'def' && !teamHasBall && tact.lineX != null && !inPenaltyBox(ball.x, ball.y, p.teamSide)) {
    tx = lerp(tx, tact.lineX, 0.75);
  }

  // Occasional FB overlap only when team has ball & wing is advanced
  if (
    teamHasBall &&
    (p.role === 'RB' || p.role === 'LB') &&
    !p.runTarget &&
    Math.random() < 0.0015
  ) {
    p.runTarget = {
      x: clamp(p.x + ad * 130, 50, PITCH.w - 50),
      y: p.role === 'RB' ? clamp(p.y - 20, 40, 120) : clamp(p.y + 20, PITCH.h - 120, PITCH.h - 40),
      t: 2.2,
    };
  }

  return {
    x: clamp(tx, 24, PITCH.w - 24),
    y: clamp(ty, 32, PITCH.h - 32),
  };
}

function sideIsGoalSide(defender, threat) {
  const own = ownGoalX(defender.teamSide);
  return Math.abs(defender.x - own) <= Math.abs(threat.x - own) + 8;
}

function humanSupportTarget(match, p, owner) {
  const face = facingVector(owner);
  const ad = attackDirOf(p.teamSide);
  const variant = roleVariant(p);
  const sideSign = p.homeY < PITCH.h / 2 ? -1 : 1;

  if (p.role === 'ST') {
    // Ahead diagonal run / show
    return {
      x: clamp(owner.x + face.x * 100 + ad * (variant === 'stretch' ? 70 : 40), 40, PITCH.w - 40),
      y: clamp(owner.y + sideSign * 75 + face.y * 40, 40, PITCH.h - 40),
    };
  }
  if (p.role === 'CM') {
    // Triangle: underneath or half-space
    const under = variant === 'hold';
    return {
      x: clamp(owner.x + face.x * (under ? -35 : 55) + ad * 25, 40, PITCH.w - 40),
      y: clamp(owner.y + sideSign * 60, 40, PITCH.h - 40),
    };
  }
  if (p.role === 'RM' || p.role === 'LM') {
    return {
      x: clamp(owner.x + ad * 70 + face.x * 40, 40, PITCH.w - 40),
      y: p.role === 'RM' ? clamp(Math.min(owner.y, 100) - 10, 36, 140) : clamp(Math.max(owner.y, PITCH.h - 100) + 10, PITCH.h - 140, PITCH.h - 36),
    };
  }
  if (p.role === 'RB' || p.role === 'LB') {
    // Stay connected — don't bomb on if not overlapping
    return {
      x: clamp(owner.x - ad * 30, 40, PITCH.w - 40),
      y: p.homeY,
    };
  }
  // CB
  return {
    x: clamp(ownGoalX(p.teamSide) + ad * 160, 40, PITCH.w - 40),
    y: lerp(p.homeY, owner.y, 0.15),
  };
}

function shootQuality(match, p) {
  const oppX = oppGoalX(p.teamSide);
  const goalDist = Math.abs(oppX - p.x);
  const central = 1 - clamp(Math.abs(p.y - PITCH.h / 2) / 200, 0, 1);
  const angle = clamp(1.1 - goalDist / 380, 0, 1);
  const space = openness(match, p);
  return angle * 0.45 + central * 0.3 + space * 0.25;
}

function updateGK(match, p, dt) {
  const ball = match.ball;
  const ownX = ownGoalX(p.teamSide);
  const oppX = oppGoalX(p.teamSide);

  // Angle: position on line between ball and goal center
  const goalCy = PITCH.h / 2;
  const t = clamp(Math.abs(ball.x - ownX) / (PITCH.w * 0.55), 0.15, 0.85);
  let targetY = lerp(goalCy, ball.y, 0.55 * t);
  targetY = clamp(targetY, goalCy - 78, goalCy + 78);
  let targetX = ownX + attackDirOf(p.teamSide) * 34;

  const boxThreat =
    inPenaltyBox(ball.x, ball.y, p.teamSide) ||
    (ball.aerial && Math.abs(ball.x - ownX) < PITCH.boxW + 50);
  const throughBall =
    !ball.owner &&
    Math.abs(ball.x - ownX) < 280 &&
    Math.hypot(ball.vx, ball.vy) > 180 &&
    (p.teamSide === 'home' ? ball.vx < -40 : ball.vx > 40);

  // 1v1 close down
  if (
    ball.owner &&
    ball.owner.teamSide !== p.teamSide &&
    inPenaltyBox(ball.owner.x, ball.owner.y, p.teamSide)
  ) {
    targetX = lerp(targetX, ball.owner.x, 0.55);
    targetY = lerp(goalCy, ball.owner.y, 0.7);
  } else if (boxThreat || throughBall) {
    targetX = lerp(targetX, ball.x, throughBall ? 0.55 : 0.4);
    targetY = lerp(goalCy, ball.y, 0.6);
  }

  // Mergulho: goleiro se lança para o lado quando o chute vai passar longe dele
  p.diveT = Math.max(0, (p.diveT || 0) - dt);
  const towardGoal = p.teamSide === 'home' ? ball.vx < -120 : ball.vx > 120;
  if (!ball.owner && towardGoal && p.diveT <= 0 && (p.diveCool || 0) <= 0) {
    const tt = (p.x - ball.x) / ball.vx;
    if (tt > 0.05 && tt < 0.55) {
      const predY = ball.y + ball.vy * tt;
      const off = predY - p.y;
      const inGoalMouth = Math.abs(predY - goalCy) < PITCH.goalW / 2 + 14;
      if (inGoalMouth && Math.abs(off) > 12 && Math.abs(off) < 78) {
        p.diveT = 0.55;
        p.diveDir = Math.sign(off);
        p.diveVy = clamp(off / Math.max(tt, 0.18), -330, 330);
      }
    }
  }
  p.diveCool = Math.max(0, (p.diveCool || 0) - dt);
  if (p.diveT > 0.12) {
    p.vy = p.diveVy;
    p.vx *= 0.5;
    p.y = clamp(p.y + p.vy * dt, goalCy - 110, goalCy + 110);
  } else {
    if (p.diveT > 0 && !p.diveCool) p.diveCool = 0.45; // levanta depois do mergulho
    if ((p.diveCool || 0) > 0.2) {
      p.vx *= 0.6;
      p.vy *= 0.6;
    } else {
      seek(p, targetX, clamp(targetY, goalCy - 95, goalCy + 95), p.speed * (throughBall ? 1.05 : 0.9));
    }
  }

  // Claim crosses / loose in box
  if (!ball.owner && inPenaltyBox(ball.x, ball.y, p.teamSide)) {
    const d = dist(p, ball);
    const z = ball.z ?? BALL_REST_Z;
    if (d < p.radius + 26 && z < 24) {
      if (z > 7 || Math.hypot(ball.vx, ball.vy) < 300) {
        attemptFirstTouch(match, p, false);
      }
    }
  }

  if (ball.owner === p) {
    p.aiThink = (p.aiThink || 0) - dt;
    if (p.aiThink <= 0) {
      // Prefer free FB / CM
      let best = null;
      let bestScore = -Infinity;
      for (const mate of teamPlayers(match, p.teamSide, true)) {
        if (mate.role === 'ST') continue;
        const open = openness(match, mate);
        const wide = mate.role === 'RB' || mate.role === 'LB' || mate.role === 'RM' || mate.role === 'LM' ? 40 : 0;
        const score = open * 100 + wide - dist(p, mate) * 0.05;
        if (score > bestScore) {
          bestScore = score;
          best = mate;
        }
      }
      p.gkHold = (p.gkHold || 0) + 0.4;
      if (p.gkHold < 0.8) {
        // segura a bola um instante antes de repor
      } else if (best && dist(p, best) < 330 && openness(match, best) > 0.4) {
        // reposição com a mão: lançamento rasteiro/curto para companheiro livre
        const d = dist(p, best);
        releaseBall(match, p, clamp(230 + d * 0.6, 240, 420), best.x + best.vx * 0.3, best.y + best.vy * 0.3, {
          receiverId: best.id,
          looseTime: 0.2,
        });
        p.gkHold = 0;
      } else {
        // tiro de meta longo
        const tgt = best || { x: oppX * 0.5 + p.x * 0.5, y: goalCy };
        releaseBall(match, p, 430, tgt.x, tgt.y + (Math.random() - 0.5) * 80, { loft: 150, receiverId: best ? best.id : null });
        p.gkHold = 0;
      }
      p.aiThink = 0.35 + Math.random() * 0.25;
    }
  }
}

function updateAIPlayer(match, p, dt) {
  if (p.down > 0 || p.sliding > 0) return;
  // Bolas paradas: o cobrador da IA espera o tempo da cobrança (updateAISetPiece)
  // em vez de tocar a bola na hora — senão a falta/lateral acabava no mesmo quadro.
  if (match.ball.owner === p && ['kickoff', 'throwin', 'goalkick', 'corner', 'freekick'].includes(match.phase)) {
    p.vx = 0;
    p.vy = 0;
    return;
  }
  const ball = match.ball;
  const tact = match._tactics[p.teamSide];
  if (!tact) return;
  const ad = tact.ad;
  const oppX = tact.opp;
  const isAway = p.teamSide === 'away';

  if (p.runTarget) {
    p.runTarget.t -= dt;
    if (p.runTarget.t <= 0) p.runTarget = null;
  }

  if (p.isGK) {
    updateGK(match, p, dt);
    return;
  }

  const hasBall = ball.owner === p;
  const teamHasBall = tact.teamHasBall;
  const distBall = dist(p, ball);

  if (Math.hypot(p.vx, p.vy) > p.baseSpeed * 0.95) {
    p.stamina = clamp(p.stamina - dt * 0.038, 0.35, 1);
  } else {
    p.stamina = clamp(p.stamina + dt * 0.032, 0.35, 1);
  }
  p.speed = p.baseSpeed * (0.62 + 0.38 * p.stamina);
  if (!p.isHumanSide) p.speed *= diffOf(match).aiSpeed;

  p.aiThink = (p.aiThink ?? 0.2) - dt;

  // ——— On the ball ———
  if (hasBall) {
    const ot = match._oneTwo;
    if (ot && ot.receiverId === p.id && p.isHumanSide) {
      ot.t -= dt;
      const passer = match.players.find((q) => q.id === ot.passerId);
      if (passer && ot.t > 0) {
        oneTwoReturn(match, p, passer);
        passer.runTarget = { x: clamp(passer.x + ad * 60, 25, PITCH.w - 25), y: passer.y, t: 1.0 };
      }
      match._oneTwo = null;
      return;
    }
    const q = shootQuality(match, p);
    const underPressure = openness(match, p) < 0.32;
    const goalDist = Math.abs(oppX - p.x);
    const wide = p.role === 'RM' || p.role === 'LM' || p.role === 'RB' || p.role === 'LB';

    // Carry toward space / goal while thinking
    const carryY = lerp(p.y, PITCH.h / 2, wide ? 0.05 : 0.14);
    const carryX = p.x + ad * (underPressure ? 35 : 70);
    seek(p, carryX, carryY, p.speed * (underPressure ? 0.88 : 0.8));

    if (p.aiThink <= 0) {
      // Decision delay: away slightly snappier but still readable
      p.aiThink = isAway ? 0.22 + Math.random() * 0.28 : 0.3 + Math.random() * 0.35;

      const inOwnHalf = Math.abs(p.x - tact.own) < PITCH.w * 0.45;
      if (isAway && inOwnHalf && Math.random() < 0.6) {
        // Construção: passe curto e seguro na própria metade
        tryPass(match, p, false, 0.38 + Math.random() * 0.15);
      } else if (q > 0.62 && goalDist < 230 && Math.random() < 0.7) {
        tryShoot(match, p, 0.5 + q * 0.45);
      } else if (wide && goalDist < 340 && Math.abs(p.y - PITCH.h / 2) > 140 && Math.random() < 0.4) {
        tryCross(match, p, 0.6 + Math.random() * 0.3);
      } else if (underPressure || Math.random() < 0.55) {
        const through = !underPressure && q < 0.45 && Math.random() < (isAway ? 0.4 : 0.28);
        tryPass(match, p, through, through ? 0.78 : 0.4 + Math.random() * 0.35);
      } else if (Math.random() < 0.2) {
        // Switch play — find far-side teammate
        let far = null;
        let farScore = -Infinity;
        for (const mate of teamPlayers(match, p.teamSide, true)) {
          if (mate.id === p.id) continue;
          const width = Math.abs(mate.y - p.y);
          const score = width + openness(match, mate) * 80 - dist(p, mate) * 0.08;
          if (width > 120 && score > farScore) {
            farScore = score;
            far = mate;
          }
        }
        if (far) tryPass(match, p, false, 0.7);
        else tryPass(match, p, false, 0.5);
      }
      // else keep carrying
    }
    return;
  }

  // Voleio da IA perto do gol adversário
  if (!ball.owner && canVolley(match, p) && Math.abs(p.x - tact.opp) < 260 && Math.random() < dt * 4) {
    tryVolley(match, p);
    return;
  }

  // Headers
  if (!ball.owner && canHeader(match, p) && Math.random() < dt * (isAway ? 2.2 : 1.6)) {
    tryHeader(match, p);
    return;
  }

  // Receptor de passe vai ao encontro da bola (inclui a devolução do um-dois)
  if (!ball.owner && ball.passReceiverId === p.id) {
    const lead = 0.22;
    seek(p, ball.x + ball.vx * lead, ball.y + ball.vy * lead, p.speed * 1.02);
    return;
  }

  // Attack runs
  if (p.runTarget && teamHasBall) {
    seek(p, p.runTarget.x, p.runTarget.y, p.speed * 0.98);
    return;
  }

  const shape = shapeTarget(match, p, tact);

  // ——— Defending / loose ———
  if (!teamHasBall) {
    const role = p.defRole || 'hold';
    if (role === 'press' && distBall < (isAway ? 270 : 240)) {
      const aim = ball.owner || ball;
      // Curve press — approach from goal-side, force wide
      const forceWide = aim.y < PITCH.h / 2 ? -1 : 1;
      const tx = aim.x - ad * 12;
      const ty = aim.y + forceWide * 18;
      seek(p, tx, ty, p.speed * (isAway ? 1.06 : 1.0));
      if (
        ball.owner &&
        ball.owner.teamSide !== p.teamSide &&
        dist(p, ball.owner) < 30 &&
        Math.random() < dt * (isAway ? 1.6 : 1.15) * (p.isHumanSide ? 1 : diffOf(match).aiTackle)
      ) {
        tryStandingTackle(match, p);
      } else if (
        ball.owner &&
        dist(p, ball.owner) < 42 &&
        Math.random() < dt * 0.25
      ) {
        trySlideTackle(match, p);
      }
    } else if (role === 'cover') {
      // Cover shadow behind presser toward own goal
      const presser = teamPlayers(match, p.teamSide).find((o) => o.defRole === 'press');
      const bx = presser ? lerp(presser.x, tact.own + ad * 200, 0.45) : shape.x;
      const by = presser ? lerp(presser.y, ball.y, 0.3) : shape.y;
      seek(p, lerp(shape.x, bx, 0.55), lerp(shape.y, by, 0.5), p.speed * 0.88);
    } else if (role === 'mark' && p.markId) {
      seek(p, shape.x, shape.y, p.speed * 0.92);
    } else {
      // Hold lane / mid-block shape
      seek(p, shape.x, shape.y, p.speed * 0.72);
    }

    // Loose ball: only presser (or nearest if very close) contests
    if (!ball.owner && distBall < 50 && (role === 'press' || isClosestToBall(match, p))) {
      seek(p, ball.x, ball.y, p.speed * 1.05);
    }
    return;
  }

  // ——— Attacking off-ball ———
  let sx = shape.x;
  let sy = shape.y;
  if (p.isHumanSide && ball.owner && ball.owner.isHumanSide && ball.owner.id === match.controlledId) {
    const support = humanSupportTarget(match, p, ball.owner);
    sx = support.x;
    sy = support.y;
    // Trigger run when human faces forward with space
    const face = facingVector(ball.owner);
    if (face.x * ad > 0.5 && (p.role === 'ST' || p.role === 'RM' || p.role === 'LM') && Math.random() < dt * 0.4) {
      p.runTarget = {
        x: clamp(ball.owner.x + ad * 140, 40, PITCH.w - 40),
        y: clamp(sy + (Math.random() - 0.5) * 40, 40, PITCH.h - 40),
        t: 1.8,
      };
    }
  }
  const owner = ball.owner;
  if (owner && owner.teamSide === p.teamSide && owner.id !== p.id && !p.runTarget) {
    // Ultrapassagem do lateral por fora do meia do mesmo lado
    const sameWing =
      (p.role === 'RB' && owner.role === 'RM') || (p.role === 'LB' && owner.role === 'LM');
    if (sameWing && dist(p, owner) < 170 && (owner.x - p.x) * ad > -10 && Math.random() < dt * 0.9) {
      const wideY = p.role === 'RB' ? 40 : PITCH.h - 40;
      p.runTarget = { x: clamp(owner.x + ad * 120, 40, PITCH.w - 40), y: wideY, t: 1.9 };
      p.overlap = true;
    }
    // Infiltração do meia de chegada na área quando a bola está na ponta, no terço final
    const finalThird = Math.abs(owner.x - tact.opp) < 330;
    const wideBall = Math.abs(owner.y - PITCH.h / 2) > 150;
    if (roleVariant(p) === 'box' && finalThird && wideBall && Math.random() < dt * 0.8) {
      p.runTarget = { x: clamp(tact.opp - ad * 90, 40, PITCH.w - 40), y: PITCH.h / 2 + (Math.random() - 0.5) * 80, t: 1.6 };
    }
  }
  if (isAway && owner && owner.teamSide === 'away' && Math.abs(owner.x - tact.own) < PITCH.w * 0.45) {
    // Saída de bola: volante oferece linha de passe, zagueiros abrem
    if (roleVariant(p) === 'hold') {
      sx = lerp(sx, owner.x + ad * 70, 0.5);
      sy = lerp(sy, owner.y + (owner.y < PITCH.h / 2 ? 90 : -90), 0.4);
    } else if (p.role === 'CB' && owner.isGK) {
      sy = lerp(sy, p.homeY < PITCH.h / 2 ? PITCH.h * 0.22 : PITCH.h * 0.78, 0.6);
    }
  }
  if (isAway && ball.owner && ball.owner.teamSide === 'away') {
    // Away support: offer ahead of ball for through
    if (p.role === 'ST' || roleVariant(p) === 'box') {
      sx = lerp(sx, ball.owner.x + ad * 90, 0.4);
      sy = lerp(sy, ball.owner.y + (p.homeY - PITCH.h / 2) * 0.2, 0.35);
    }
  }
  seek(p, sx, sy, p.speed * 0.74);
}

function isClosestToBall(match, p) {
  const d = dist(p, match.ball);
  for (const o of match.players) {
    if (o.teamSide !== p.teamSide || o.id === p.id || o.isGK) continue;
    if (dist(o, match.ball) + 8 < d) return false;
  }
  return true;
}

function updateOffHumanAI(match, p, dt) {
  if (p.id === match.controlledId) return;
  updateAIPlayer(match, p, dt);
}


/**
 * Inércia: a velocidade desejada (definida pela IA/jogador neste quadro) é
 * alcançada com aceleração limitada, e mudanças bruscas de direção custam
 * velocidade. Dá peso ao movimento, como no Winning Eleven.
 */
function applyInertia(p, dt) {
  if (p._pvx == null) return;
  const desX = p.vx;
  const desY = p.vy;
  const prevSpd = Math.hypot(p._pvx, p._pvy);
  const desSpd = Math.hypot(desX, desY);
  const accel = (p.isGK ? 900 : 720) * (0.85 + (p.attr ? p.attr.speed : 0.7) * 0.25);
  const decel = 1100;
  let dx = desX - p._pvx;
  let dy = desY - p._pvy;
  const dl = Math.hypot(dx, dy);
  const limit = (desSpd < prevSpd ? decel : accel) * dt * 1.0;
  // compensar o amortecimento aplicado no fim do quadro anterior
  const damp = p.sliding > 0 ? 0.93 : 0.82;
  let nx = p._pvx;
  let ny = p._pvy;
  if (dl > 1e-6) {
    const k = Math.min(1, (limit + prevSpd * (1 - damp) * 1.2) / dl);
    nx += dx * k;
    ny += dy * k;
  }
  // Curva fechada em alta velocidade: perde velocidade
  if (prevSpd > 60 && desSpd > 60) {
    const c = (p._pvx * desX + p._pvy * desY) / (prevSpd * desSpd);
    if (c < 0.5) {
      const loss = (0.5 - c) * 0.35;
      nx *= 1 - loss;
      ny *= 1 - loss;
    }
  }
  p.vx = nx;
  p.vy = ny;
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
      applyInertia(p, dt);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    const spd = Math.hypot(p.vx, p.vy);
    if (spd > 16) {
      // Giro com raio: quanto mais rápido, mais devagar vira; com a bola, mais ainda
      const want = Math.atan2(p.vy, p.vx);
      let diff = want - (p.facing ?? want);
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const hasBall = match.ball.owner === p;
      const maxTurn = (p.closeCtrl ? 14 : 11) - clamp(spd / 260, 0, 1) * (hasBall ? 6.5 : 4.5);
      const step = clamp(diff, -maxTurn * dt, maxTurn * dt);
      p.facing = (p.facing ?? want) + step;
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

  // Soft separation — stronger for same-team outfield (anti-clump)
  const list = match.players;
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      let minD = a.radius + b.radius + 9;
      if (a.teamSide === b.teamSide && !a.isGK && !b.isGK) {
        minD = 40;
      }
      if (d > 0 && d < minD) {
        const push = (minD - d) * (a.teamSide === b.teamSide ? 0.62 : 0.5);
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
function updateDribbleCarry(match, dt = 1 / 60) {
  const ball = match.ball;
  const o = ball.owner;
  if (!o) return;
  const face = facingVector(o);
  const spd = Math.hypot(o.vx, o.vy);
  const sprinting = spd > o.baseSpeed * 0.95;
  const close = !!o.closeCtrl && o.isHumanSide;
  // Toques: a cada passada o jogador empurra a bola um pouco à frente; entre
  // toques ela rola livre e perde velocidade (bola com peso, não grudada).
  const control = o.attr ? o.attr.control : 0.7;
  let ahead = o.radius + (close ? 3 : sprinting ? 12 + (1 - control) * 8 : 5) + ball.r * 0.15;
  const px = -face.y;
  const py = face.x;

  if (spd < 18) {
    // Parado: bola junto ao pé
    const tx = o.x + face.x * (o.radius + 4);
    const ty = o.y + face.y * (o.radius + 4);
    ball.x += (tx - ball.x) * Math.min(1, dt * 14);
    ball.y += (ty - ball.y) * Math.min(1, dt * 14);
    ball.vx = o.vx;
    ball.vy = o.vy;
  } else {
    // Integra a bola livre
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    const fr = Math.pow(0.965, dt * 60);
    ball.vx *= fr;
    ball.vy *= fr;
    o._touchT = (o._touchT || 0) - dt;
    const relX = ball.x - o.x;
    const relY = ball.y - o.y;
    const along = relX * face.x + relY * face.y;
    const lateral = Math.abs(relX * px + relY * py);
    const d = Math.hypot(relX, relY);
    if (o._touchT <= 0 || along < o.radius * 0.4) {
      // Novo toque na direção em que o jogador corre/olha
      const push = spd * (close ? 0.92 : sprinting ? 1.2 : 1.06) + (close ? 10 : 22);
      const side = Math.sin((o.animPhase || 0) * 0.5) * (sprinting ? 2.5 : 1.2);
      ball.vx = face.x * push + px * side * 6;
      ball.vy = face.y * push + py * side * 6;
      o._touchT = close ? 0.16 : sprinting ? 0.34 : 0.26;
      o.kickTimer = Math.max(o.kickTimer || 0, 0.08);
    }
    // Longe demais: perde o domínio (bola escapa)
    const maxD = o.radius + ball.r + (close ? 12 : sprinting ? 34 : 24);
    if (d > maxD || lateral > maxD * 0.9 || along < -o.radius) {
      ball.owner = null;
      ball.lastTouch = o;
      ball.looseUntil = match.playAccum + 0.08;
    }
  }
  ball.z = BALL_REST_Z;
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
  // Destinatário do passe tenta dominar antes de a bola só bater nele
  if (ball.passReceiverId === p.id && attemptFirstTouch(match, p, false)) return;
  if (ball.owner) return;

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

/** Traves e travessão: a bola rebate quando passa rente ao poste. */
function checkPostHit(match) {
  const ball = match.ball;
  if (ball.owner) return false;
  const gy1 = PITCH.h / 2 - PITCH.goalW / 2;
  const gy2 = PITCH.h / 2 + PITCH.goalW / 2;
  // O raio físico da bola (7) é maior que o visual (~3); usar um raio de contato
  // compatível com o que se vê evita "NA TRAVE!" em bolas que entram no canto.
  const r = BALL_CONTACT_R + POST_R;
  let hit = false;
  for (const gx of [0, PITCH.w]) {
    if (Math.abs(ball.x - gx) > r + 3) continue;
    for (const py of [gy1, gy2]) {
      const d = Math.hypot(ball.x - gx, ball.y - py);
      if (d < r && ball.z < 31) {
        const n = d > 0.01 ? { x: (ball.x - gx) / d, y: (ball.y - py) / d } : { x: gx === 0 ? -1 : 1, y: 0 };
        const vn = ball.vx * n.x + ball.vy * n.y;
        if (vn < 0) {
          ball.vx -= 1.6 * vn * n.x;
          ball.vy -= 1.6 * vn * n.y;
        }
        ball.x = gx + n.x * (r + 0.5);
        ball.y = py + n.y * (r + 0.5);
        hit = true;
      }
    }
    // travessão
    const inMouth = ball.y > gy1 - 2 && ball.y < gy2 + 2;
    if (inMouth && Math.abs(ball.x - gx) < r && Math.abs(ball.z - 30) < r) {
      ball.vz = -ball.vz * 0.6;
      ball.vx = -ball.vx * 0.6;
      ball.z = ball.z > 30 ? 30 + r : 30 - r;
      hit = true;
    }
  }
  if (hit) {
    sfxEvent(match, 'post');
    match.message = 'NA TRAVE!';
    match._headerMsgT = 1.2;
  }
  return hit;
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
    // Gol defendido pela casa: se a defesa tocou por último → escanteio; se o ataque → tiro de meta.
    if (lastSide === 'home') placeSetPiece(match, 'corner', 'away', 12, ball.y < PITCH.h / 2 ? 12 : PITCH.h - 12);
    else placeSetPiece(match, 'goalkick', 'home', 40, PITCH.h / 2);
    return true;
  }
  if (ball.x > PITCH.w + ball.r) {
    if (underBar && ball.y > gy1 && ball.y < gy2) {
      scoreGoal(match, 'home');
      return true;
    }
    // Gol defendido pelo visitante: se a defesa tocou por último → escanteio; se o ataque → tiro de meta.
    if (lastSide === 'away') placeSetPiece(match, 'corner', 'home', PITCH.w - 12, ball.y < PITCH.h / 2 ? 12 : PITCH.h - 12);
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

  if (match.cardShow) {
    match.cardShow.t -= dt;
    if (match.cardShow.t <= 0) match.cardShow = null;
  }
  if (match._headerMsgT > 0) {
    match._headerMsgT -= dt;
    if (match._headerMsgT <= 0) {
      match._headerMsgT = 0;
      if (match.message === 'CABECEIO!' || match.message === 'CORTE DE CABEÇA!' || match.message === 'NA TRAVE!' || match.message === 'DEFESA!' || match.message === 'TABELA!' || match.message === 'VOLEIO!') {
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
        if (lastSide === 'home') placeSetPiece(match, 'corner', 'away', 12, ball.y < PITCH.h / 2 ? 12 : PITCH.h - 12);
        else placeSetPiece(match, 'goalkick', 'home', 40, PITCH.h / 2);
      } else if (ball.x > PITCH.w) {
        if (lastSide === 'away') placeSetPiece(match, 'corner', 'home', PITCH.w - 12, ball.y < PITCH.h / 2 ? 12 : PITCH.h - 12);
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
      if (ball.vz < -140) sfxEvent(match, 'bounce');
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

  if (checkPostHit(match)) {
    /* bola segue em jogo após a trave */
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
  const gkSide = match.players.find((q) => q.isGK && q.teamSide === 'away');
  void gkSide;
  const ballSpd = Math.hypot(ball.vx, ball.vy);
  for (const p of match.players) {
    if (p.cool > 0 && !p.isGK) continue;
    const d = dist(p, ball);
    let reach = p.radius + ball.r + (p.isGK ? 11 : 3);
    if (p.isGK) {
      reach *= p.teamSide === 'away' ? diffOf(match).gkReach : 1;
      // Chute forte: goleiro reage com atraso (dificuldade muda o tempo de reação)
      const react = p.teamSide === 'away' ? diffOf(match).gkReact : 0.13;
      if (ballSpd > 380 && match._shot && match._shot.side !== p.teamSide) {
        if ((match.playAccum || 0) - match._shot.t < react) reach *= 0.55;
      }
    }
    if (d < reach && d < closestD) {
      closestD = d;
      closest = p;
    }
  }
  if (!closest) return;
  attemptFirstTouch(match, closest, false);
}

function scoreGoal(match, side) {
  if (!['play', 'kickoff', 'throwin', 'corner', 'goalkick', 'freekick'].includes(match.phase)) return;
  match.score[side] += 1;
  match.phase = 'goal';
  match.phaseTimer = 2.6;
  match.goalSide = side;
  match.scorer = match.ball.lastTouch || null;
  match.replay = (match._replayBuf || []).slice();
  match.replayT = 0;
  match.celebrating = side;
  sfxEvent(match, 'whistle');
  sfxEvent(match, side === 'home' ? 'cheer' : 'groan');
  if (match._shot && match._shot.side === side && match.stats) match.stats[side].onTarget++;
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
  } else if (sp.type === 'freekick') {
    const gd = Math.hypot(oppGoalX('away') - owner.x, PITCH.h / 2 - owner.y);
    if (gd < 250) tryShoot(match, owner, 0.85);
    else if (gd < 380) tryCross(match, owner, 0.8);
    else tryPass(match, owner, false, 0.55);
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
    const ot = match._oneTwo;
    // Um-dois: o jogador continua com quem tocou e sai correndo; a parede é da IA
    const isWall = ot && ot.receiverId === ball.passReceiverId;
    if (isWall) {
      const passer = match.players.find((p) => p.id === ot.passerId);
      if (passer) match.controlledId = passer.id;
      match._switchLock = 0.35;
      return;
    }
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
  if (['throwin', 'goalkick', 'corner', 'kickoff', 'freekick'].includes(match.phase)) {
    if (!match.ball.owner) {
      match.phase = 'play';
      match.message = '';
      match.setPiece = null;
    }
  }
}

/** Grava posições para o replay do gol (≈3 s, 30 quadros/s). */
function recordReplay(match, dt) {
  match._replayAcc = (match._replayAcc || 0) + dt;
  if (match._replayAcc < 1 / 30) return;
  match._replayAcc = 0;
  const buf = (match._replayBuf = match._replayBuf || []);
  buf.push({
    ball: { x: match.ball.x, y: match.ball.y, z: match.ball.z ?? BALL_REST_Z },
    players: match.players.map((p) => ({
      id: p.id,
      x: p.x,
      y: p.y,
      facing: p.facing,
      vx: p.vx,
      vy: p.vy,
      kickTimer: p.kickTimer,
      sliding: p.sliding,
      down: p.down,
    })),
  });
  if (buf.length > 95) buf.shift();
}

/** Troca manual: próximo jogador mais perto da bola (tecla J / botão TROCA). */
export function manualSwitch(match) {
  if (!['play', 'kickoff', 'throwin', 'goalkick', 'corner', 'freekick'].includes(match.phase)) return;
  const ball = match.ball;
  if (ball.owner && ball.owner.isHumanSide && !ball.owner.isGK) return;
  const list = match.players
    .filter((p) => p.isHumanSide && !p.isGK)
    .sort((a, b) => dist(a, ball) - dist(b, ball));
  if (list.length < 2) return;
  const idx = list.findIndex((p) => p.id === match.controlledId);
  const next = list[(idx + 1) % Math.min(3, list.length)];
  if (next) {
    match.controlledId = next.id;
    match._switchLock = 0.7;
  }
}

function trackPhaseSounds(match) {
  if (match._lastPhase === match.phase) return;
  const prev = match._lastPhase;
  match._lastPhase = match.phase;
  if (prev === null) return;
  if (match.phase === 'halftime') sfxEvent(match, 'whistle-long');
  else if (match.phase === 'fulltime') sfxEvent(match, 'whistle-end');
  else if (['throwin', 'corner', 'goalkick'].includes(match.phase)) sfxEvent(match, 'whistle');
}

export function updateMatch(match, dt) {
  for (const p of match.players) {
    p._pvx = p.vx;
    p._pvy = p.vy;
  }
  if (match._oneTwo) {
    match._oneTwo.t -= dt;
    if (match._oneTwo.t <= 0) match._oneTwo = null;
  }
  trackPhaseSounds(match);
  if (match.phase === 'fulltime') return;

  const setPhases = ['kickoff', 'throwin', 'goalkick', 'corner', 'freekick'];

  if (setPhases.includes(match.phase)) {
    recordReplay(match, dt);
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

    refreshTeamTactics(match);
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
    if (match.phase === 'goal') match.replayT = (match.replayT || 0) + dt;
    if (match.phaseTimer <= 0) {
      match.celebrating = null;
      match.replay = [];
      match._replayBuf = [];
      if (match.phase === 'halftime') {
        match.half = 2;
        match.realElapsed = 0;
        sfxEvent(match, 'whistle');
        placeKickoff(match, 'away');
      } else {
        placeKickoff(match, match.kickoffSide);
      }
    }
    return;
  }

  // play
  recordReplay(match, dt);
  if (match.stats && match.ball.owner) match.stats[match.ball.owner.teamSide].poss += dt;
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
  refreshTeamTactics(match);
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
