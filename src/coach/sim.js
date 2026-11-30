/**
 * Modo Treinador — minute-by-minute match engine (pure logic, no DOM).
 * Team strength comes from the XI on the pitch, their slot fit, stamina,
 * formation shape and tactic. Produces Portuguese commentary events.
 */
import { getSquad, FORMATIONS, TACTICS, autoLineup, slotRating, TEAMS } from './data.js';

const MAX_SUBS = 5;

function pick(rand, arr) {
  return arr[Math.floor(rand() * arr.length)];
}

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

export function createSide(teamId, opts = {}) {
  const team = TEAMS.find((t) => t.id === teamId);
  const squad = getSquad(teamId);
  const formation = opts.formation || '4-4-2';
  const lineup = opts.lineup ? [...opts.lineup] : autoLineup(squad, formation);
  return {
    teamId,
    team,
    squad,
    byId: new Map(squad.map((p) => [p.id, p])),
    formation,
    tactic: opts.tactic || 'equilibrado',
    lineup,
    stamina: Object.fromEntries(squad.map((p) => [p.id, 100])),
    injured: new Set(),
    yellow: new Set(),
    sentOff: new Set(),
    subbedOut: new Set(),
    subsUsed: 0,
    ai: !!opts.ai,
    goals: [],
    stats: { shots: 0, onTarget: 0, corners: 0, fouls: 0, yellows: 0, reds: 0, poss: 0 },
  };
}

export function bench(side) {
  const on = new Set(side.lineup.filter(Boolean));
  return side.squad.filter((p) => !on.has(p.id));
}

export function onPitch(side) {
  return side.lineup
    .map((id, i) => (id ? { p: side.byId.get(id), slot: FORMATIONS[side.formation][i], i } : null))
    .filter(Boolean);
}

function fatigue(side, id) {
  const st = side.stamina[id];
  let f = 0.62 + 0.38 * (st / 100);
  if (side.injured.has(id)) f *= 0.55;
  return f;
}

export function strengths(side, isHome) {
  let def = 0;
  let mid = 0;
  let att = 0;
  for (const { p, slot } of onPitch(side)) {
    const fit = slotRating(p, slot.pos) / Math.max(1, p.ovr);
    const k = fatigue(side, p.id) * fit;
    const a = p.attr;
    switch (slot.pos) {
      case 'GOL':
        def += a.gol * 0.6 * k;
        break;
      case 'DEF':
        def += a.def * k;
        mid += a.pas * 0.3 * k;
        att += a.ata * 0.12 * k;
        break;
      case 'MEI':
        def += a.def * 0.4 * k;
        mid += a.pas * k;
        att += a.ata * 0.45 * k;
        break;
      default:
        def += a.def * 0.12 * k;
        mid += a.pas * 0.35 * k;
        att += (a.ata * 0.75 + a.vel * 0.25) * k;
    }
  }
  const t = TACTICS[side.tactic];
  const home = isHome ? 1.04 : 1;
  return { def: def * t.def * home, mid: mid * t.mid * home, att: att * t.att * home };
}

export function createCoachMatch(homeSide, awaySide, seed = Date.now()) {
  let s = seed >>> 0;
  const rand = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    home: homeSide,
    away: awaySide,
    minute: 0,
    half: 1,
    stoppage: [1 + Math.floor(rand() * 3), 2 + Math.floor(rand() * 4)],
    phase: 'ready', // ready | play | halftime | fulltime
    possession: 'home',
    events: [],
    lastAction: null, // for the 2D view: { side, kind, minute }
    rand,
  };
}

function sideOf(m, key) {
  return key === 'home' ? m.home : m.away;
}

function other(key) {
  return key === 'home' ? 'away' : 'home';
}

function addEvent(m, side, type, text, extra = {}) {
  const ev = { minute: m.minute, half: m.half, side, type, text, ...extra };
  m.events.push(ev);
  return ev;
}

function weightedPick(rand, items, weightFn) {
  const total = items.reduce((s, it) => s + Math.max(0.0001, weightFn(it)), 0);
  let r = rand() * total;
  for (const it of items) {
    r -= Math.max(0.0001, weightFn(it));
    if (r <= 0) return it;
  }
  return items[items.length - 1];
}

function pickShooter(m, side) {
  const cands = onPitch(side).filter(({ slot }) => slot.pos !== 'GOL');
  return weightedPick(m.rand, cands, ({ p, slot }) => {
    const w = slot.pos === 'ATA' ? 3 : slot.pos === 'MEI' ? 1.3 : 0.35;
    return w * (p.attr.ata / 70) ** 2;
  }).p;
}

function pickAssist(m, side, shooterId) {
  const cands = onPitch(side).filter(({ p, slot }) => slot.pos !== 'GOL' && p.id !== shooterId);
  if (!cands.length || m.rand() < 0.25) return null;
  return weightedPick(m.rand, cands, ({ p, slot }) => (slot.pos === 'MEI' ? 2 : 1) * (p.attr.pas / 70) ** 2).p;
}

function goalkeeper(side) {
  const gk = onPitch(side).find(({ slot }) => slot.pos === 'GOL');
  return gk ? gk.p : null;
}

const T = {
  attack: [
    '{t} troca passes no meio-campo e procura espaço.',
    '{t} avança pela direita.',
    '{t} avança pela esquerda.',
    'Lançamento longo de {t}!',
    '{t} pressiona a saída de bola adversária.',
  ],
  miss: [
    '{p} finaliza... para fora! Passou perto.',
    '{p} arrisca de longe — por cima do gol.',
    '{p} cabeceia, mas a bola sai à esquerda.',
    'Chute cruzado de {p}, rente à trave!',
  ],
  save: [
    'Que defesa! {g} espalma o chute de {p}.',
    '{p} chuta forte, {g} segura firme.',
    '{g} sai bem e abafa {p}!',
    'Finalização de {p} no canto — {g} voa e salva!',
  ],
  blocked: [
    'A zaga de {o} trava o chute de {p}.',
    'Bloqueio providencial da defesa de {o}!',
  ],
  goal: [
    'GOOOOL! {p} balança a rede para {t}!',
    'GOOOOL de {t}! {p} bate no canto, sem chances!',
    'GOOOOL! Que golaço de {p}!',
    'GOOOOL! {p} aparece na área e empurra para o fundo da rede!',
  ],
  corner: ['Escanteio para {t}.', '{t} ganha mais um escanteio.'],
  yellow: ['Cartão amarelo para {p} ({t}).', '{p} chega atrasado e leva amarelo.'],
  red: ['CARTÃO VERMELHO! {p} ({t}) está expulso!'],
  second: ['Segundo amarelo para {p}! Vermelho, {t} fica com um a menos.'],
  injury: ['{p} ({t}) sente a lesão e pede atendimento.'],
};

function fmt(rand, list, vars) {
  return pick(rand, list).replace(/\{(\w)\}/g, (_, k) => vars[k] ?? '');
}

function drainStamina(m, side) {
  const drain = TACTICS[side.tactic].drain;
  for (const { p, slot } of onPitch(side)) {
    const base = slot.pos === 'GOL' ? 0.12 : 0.42;
    const resist = 1.25 - p.attr.fis / 160; // fitter players tire less
    side.stamina[p.id] = clamp(side.stamina[p.id] - base * drain * resist * (0.8 + m.rand() * 0.4), 5, 100);
  }
}

export function makeSub(m, sideKey, outId, inId) {
  const side = sideOf(m, sideKey);
  if (side.subsUsed >= MAX_SUBS) return { ok: false, reason: 'Limite de 5 substituições atingido.' };
  const slotIdx = side.lineup.indexOf(outId);
  if (slotIdx < 0) return { ok: false, reason: 'Esse jogador não está em campo.' };
  if (side.lineup.includes(inId)) return { ok: false, reason: 'Esse jogador já está em campo.' };
  if (side.subbedOut.has(inId) || side.sentOff.has(inId))
    return { ok: false, reason: 'Esse jogador não pode mais entrar.' };
  side.lineup[slotIdx] = inId;
  side.subbedOut.add(outId);
  side.subsUsed++;
  const pin = side.byId.get(inId);
  const pout = side.byId.get(outId);
  if (m.phase !== 'ready')
    addEvent(m, sideKey, 'sub', `Substituição no ${side.team.name}: sai ${pout.name}, entra ${pin.name}.`);
  return { ok: true };
}

export function setTactic(m, sideKey, tactic) {
  const side = sideOf(m, sideKey);
  if (side.tactic === tactic) return;
  side.tactic = tactic;
  if (m.phase !== 'ready')
    addEvent(m, sideKey, 'tactic', `${side.team.name} muda a postura: ${TACTICS[tactic].label.toLowerCase()}.`);
}

export function setFormation(m, sideKey, formation) {
  const side = sideOf(m, sideKey);
  if (side.formation === formation) return;
  const onIds = side.lineup.filter(Boolean);
  const pool = side.squad.filter((p) => onIds.includes(p.id));
  side.formation = formation;
  const filled = autoLineup(pool, formation);
  // Keep the right number of players if someone was sent off
  side.lineup = filled.map((id) => id || null);
  if (m.phase !== 'ready') addEvent(m, sideKey, 'tactic', `${side.team.name} muda o esquema para ${formation}.`);
}

function aiManage(m, key) {
  const side = sideOf(m, key);
  const opp = sideOf(m, other(key));
  const diff = side.goals.length - opp.goals.length;
  // Tactic
  if (m.minute >= 65 && diff < 0) setTactic(m, key, 'ofensivo');
  else if (m.minute >= 75 && diff > 0) setTactic(m, key, 'defensivo');
  // Injuries: immediate
  for (const id of [...side.injured]) {
    if (!side.lineup.includes(id)) continue;
    aiSubFor(m, key, id);
  }
  // Tired players at fixed windows
  if ([58, 68, 78].includes(m.minute)) {
    const tired = onPitch(side)
      .filter(({ slot }) => slot.pos !== 'GOL')
      .sort((a, b) => side.stamina[a.p.id] - side.stamina[b.p.id]);
    const n = m.minute === 58 ? 2 : 1;
    for (const { p } of tired.slice(0, n)) {
      if (side.stamina[p.id] < 72) aiSubFor(m, key, p.id);
    }
  }
}

function aiSubFor(m, key, outId) {
  const side = sideOf(m, key);
  if (side.subsUsed >= MAX_SUBS) return;
  const out = side.byId.get(outId);
  const avail = bench(side).filter((p) => !side.subbedOut.has(p.id) && !side.sentOff.has(p.id));
  const same = avail.filter((p) => p.pos === out.pos).sort((a, b) => b.ovr - a.ovr)[0];
  const best = same || avail.filter((p) => p.pos !== 'GOL').sort((a, b) => b.ovr - a.ovr)[0];
  if (best) makeSub(m, key, outId, best.id);
}

function discipline(m, key) {
  const side = sideOf(m, key);
  const r = m.rand();
  if (r < 0.045) {
    side.stats.fouls++;
    const cands = onPitch(side).filter(({ slot }) => slot.pos !== 'GOL');
    if (!cands.length) return;
    const { p } = pick(m.rand, cands);
    if (m.rand() < 0.05) {
      sendOff(m, key, p, fmt(m.rand, T.red, { p: p.name, t: side.team.name }));
    } else if (side.yellow.has(p.id)) {
      side.stats.yellows++;
      sendOff(m, key, p, fmt(m.rand, T.second, { p: p.name, t: side.team.name }));
    } else {
      side.yellow.add(p.id);
      side.stats.yellows++;
      addEvent(m, key, 'yellow', fmt(m.rand, T.yellow, { p: p.name, t: side.team.name }), { playerId: p.id });
    }
  } else if (r < 0.0475) {
    const cands = onPitch(side).filter(({ p }) => !side.injured.has(p.id));
    if (!cands.length) return;
    const { p } = pick(m.rand, cands);
    side.injured.add(p.id);
    addEvent(m, key, 'injury', fmt(m.rand, T.injury, { p: p.name, t: side.team.name }), { playerId: p.id });
  }
}

function sendOff(m, key, p, text) {
  const side = sideOf(m, key);
  side.sentOff.add(p.id);
  side.stats.reds++;
  const idx = side.lineup.indexOf(p.id);
  if (idx >= 0) side.lineup[idx] = null;
  addEvent(m, key, 'red', text, { playerId: p.id });
}

function attack(m, key, sh, so) {
  const side = sideOf(m, key);
  const oppKey = other(key);
  const opp = sideOf(m, oppKey);
  const x = sh.att / Math.max(1, so.def * 0.665);
  const danger = clamp(0.55 * x ** 1.6, 0.12, 0.95);
  m.lastAction = { side: key, kind: 'attack', minute: m.minute };
  if (m.rand() > danger) {
    if (m.rand() < 0.22) {
      side.stats.corners++;
      m.lastAction.kind = 'corner';
      addEvent(m, key, 'corner', fmt(m.rand, T.corner, { t: side.team.name }));
    } else if (m.rand() < 0.15) {
      addEvent(m, key, 'info', fmt(m.rand, T.attack, { t: side.team.name }));
    }
    return;
  }
  const shooter = pickShooter(m, side);
  if (!shooter) return;
  side.stats.shots++;
  m.lastAction.kind = 'shot';
  const gk = goalkeeper(opp);
  const gkName = gk ? gk.name : 'o goleiro improvisado';
  const st = fatigue(side, shooter.id);
  if (m.rand() < 0.14) {
    addEvent(m, key, 'blocked', fmt(m.rand, T.blocked, { p: shooter.name, o: opp.team.name }));
    return;
  }
  const onTarget = clamp(0.4 + (shooter.attr.ata - 70) / 180, 0.25, 0.6);
  if (m.rand() > onTarget) {
    addEvent(m, key, 'miss', fmt(m.rand, T.miss, { p: shooter.name }));
    return;
  }
  side.stats.onTarget++;
  const gkSkill = gk ? gk.attr.gol * fatigue(opp, gk.id) * (slotRating(gk, 'GOL') / gk.ovr) : 25;
  const goalP = clamp(0.4 + (shooter.attr.ata * st - gkSkill) / 140, 0.12, 0.62);
  if (m.rand() < goalP) {
    const assist = pickAssist(m, side, shooter.id);
    side.goals.push({ minute: m.minute, playerId: shooter.id, name: shooter.name });
    m.lastAction.kind = 'goal';
    let text = fmt(m.rand, T.goal, { p: shooter.name, t: side.team.name });
    if (assist) text += ` Assistência de ${assist.name}.`;
    addEvent(m, key, 'goal', text, { playerId: shooter.id });
    m.possession = oppKey; // kickoff
  } else {
    m.lastAction.kind = 'save';
    addEvent(m, key, 'save', fmt(m.rand, T.save, { p: shooter.name, g: gkName }));
  }
}

export function score(m) {
  return { home: m.home.goals.length, away: m.away.goals.length };
}

/** Advance the match by one game minute. */
export function stepMinute(m) {
  if (m.phase === 'fulltime') return;
  if (m.phase === 'ready') {
    m.phase = 'play';
    addEvent(m, null, 'kickoff', `Rola a bola! ${m.home.team.name} x ${m.away.team.name}.`);
    return;
  }
  if (m.phase === 'halftime') {
    m.phase = 'play';
    m.half = 2;
    m.minute = 45;
    for (const side of [m.home, m.away]) {
      for (const id of Object.keys(side.stamina)) side.stamina[id] = Math.min(100, side.stamina[id] + 8);
    }
    addEvent(m, null, 'kickoff', 'Começa o segundo tempo!');
    m.possession = 'away';
    return;
  }

  m.minute++;
  const end1 = 45 + m.stoppage[0];
  const end2 = 90 + m.stoppage[1];
  if (m.half === 1 && m.minute > end1) {
    m.phase = 'halftime';
    m.minute = 45;
    const sc = score(m);
    addEvent(m, null, 'halftime', `Fim do primeiro tempo: ${m.home.team.short} ${sc.home} x ${sc.away} ${m.away.team.short}.`);
    return;
  }
  if (m.half === 2 && m.minute > end2) {
    m.phase = 'fulltime';
    m.minute = 90;
    const sc = score(m);
    addEvent(m, null, 'fulltime', `Fim de jogo! ${m.home.team.name} ${sc.home} x ${sc.away} ${m.away.team.name}.`);
    return;
  }

  for (const key of ['home', 'away']) {
    const side = sideOf(m, key);
    drainStamina(m, side);
    if (side.ai) aiManage(m, key);
  }

  const sh = strengths(m.home, true);
  const sa = strengths(m.away, false);
  const pHome = sh.mid ** 3 / (sh.mid ** 3 + sa.mid ** 3);
  // Possession is sticky so the 2D view looks like real phases of play
  if (m.rand() < 0.45) m.possession = m.rand() < pHome ? 'home' : 'away';
  sideOf(m, m.possession).stats.poss++;

  if (m.rand() < 0.36) {
    const k = m.possession;
    attack(m, k, k === 'home' ? sh : sa, k === 'home' ? sa : sh);
  } else {
    m.lastAction = { side: m.possession, kind: 'build', minute: m.minute };
  }
  discipline(m, 'home');
  discipline(m, 'away');
}

/** Run an AI vs AI match to the end (used for the rest of the league round). */
export function quickSim(homeId, awayId, seed) {
  const m = createCoachMatch(createSide(homeId, { ai: true }), createSide(awayId, { ai: true }), seed);
  let guard = 0;
  while (m.phase !== 'fulltime' && guard++ < 400) stepMinute(m);
  return score(m);
}

export function possessionPct(m) {
  const h = m.home.stats.poss;
  const a = m.away.stats.poss;
  if (h + a === 0) return 50;
  return Math.round((h / (h + a)) * 100);
}

export { MAX_SUBS };
