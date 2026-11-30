/**
 * Modo Treinador — squads, formations and tactics.
 * All names are fictional and generated (no real players / licensed IP).
 */
import { TEAMS } from '../game/teams.js';

/** Deterministic RNG so each club always has the same squad. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const FIRST = [
  'Caio', 'Davi', 'Enzo', 'Igor', 'Lucas', 'Mateus', 'Otávio', 'Rafael', 'Thiago', 'Vitor',
  'Bruno', 'Diego', 'Felipe', 'Gustavo', 'Henrique', 'João', 'Leandro', 'Marcelo', 'Nicolas', 'Pedro',
  'Renan', 'Samuel', 'Tales', 'Wesley', 'Yuri', 'Alan', 'Breno', 'Cauã', 'Danilo', 'Elias',
];
const LAST = [
  'Arantes', 'Bezerra', 'Cardoso', 'Damasceno', 'Esteves', 'Farias', 'Galvão', 'Holanda', 'Ilha',
  'Jardim', 'Lacerda', 'Moraes', 'Nogueira', 'Quintana', 'Rezende', 'Siqueira', 'Toledo', 'Valença',
  'Xavier', 'Zanetti', 'Brandão', 'Coutinho', 'Diniz', 'Fontes', 'Guerra', 'Leite', 'Macedo', 'Prado',
  'Sampaio', 'Vilela',
];
const NICK = [
  'Tinho', 'Juninho', 'Netinho', 'Bolinha', 'Foguete', 'Paredão', 'Maestro', 'Dentinho', 'Pitbull',
  'Canhota', 'Raio', 'Xodó', 'Baixinho', 'Tanque', 'Russo', 'Mago',
];

export const POS_LABEL = { GOL: 'Goleiro', DEF: 'Defensor', MEI: 'Meio-campo', ATA: 'Atacante' };

/** Club strength tiers (index-aligned with TEAMS). */
const TIERS = [72, 68, 70, 64, 62, 66, 69, 60];

const SQUAD_TEMPLATE = [
  'GOL', 'GOL',
  'DEF', 'DEF', 'DEF', 'DEF', 'DEF', 'DEF', 'DEF',
  'MEI', 'MEI', 'MEI', 'MEI', 'MEI', 'MEI', 'MEI',
  'ATA', 'ATA', 'ATA', 'ATA',
];

function clampAttr(v) {
  return Math.max(35, Math.min(95, Math.round(v)));
}

export function overall(p) {
  const a = p.attr;
  switch (p.pos) {
    case 'GOL':
      return Math.round(a.gol * 0.75 + a.def * 0.1 + a.fis * 0.15);
    case 'DEF':
      return Math.round(a.def * 0.55 + a.fis * 0.2 + a.vel * 0.1 + a.pas * 0.15);
    case 'MEI':
      return Math.round(a.pas * 0.5 + a.def * 0.15 + a.ata * 0.2 + a.fis * 0.15);
    default:
      return Math.round(a.ata * 0.55 + a.vel * 0.25 + a.pas * 0.1 + a.fis * 0.1);
  }
}

function makePlayer(rand, teamId, idx, pos, base, usedNames) {
  const quality = base + (rand() - 0.5) * 14 - (idx > 13 ? 3 : 0);
  const r = (bias) => clampAttr(quality + bias + (rand() - 0.5) * 12);
  const attr = {
    ata: r(pos === 'ATA' ? 8 : pos === 'MEI' ? 0 : pos === 'DEF' ? -14 : -30),
    def: r(pos === 'DEF' ? 8 : pos === 'MEI' ? -2 : pos === 'ATA' ? -18 : -5),
    pas: r(pos === 'MEI' ? 8 : pos === 'DEF' ? -4 : pos === 'ATA' ? -2 : -15),
    vel: r(pos === 'ATA' ? 6 : pos === 'GOL' ? -15 : 0),
    fis: r(0),
    gol: pos === 'GOL' ? r(8) : clampAttr(20 + rand() * 15),
  };
  let name;
  for (let tries = 0; tries < 20; tries++) {
    name =
      rand() < 0.18
        ? NICK[Math.floor(rand() * NICK.length)]
        : `${FIRST[Math.floor(rand() * FIRST.length)]} ${LAST[Math.floor(rand() * LAST.length)]}`;
    if (!usedNames.has(name)) break;
  }
  usedNames.add(name);
  const p = {
    id: `${teamId}-${idx}`,
    name,
    pos,
    number: 0,
    age: 18 + Math.floor(rand() * 16),
    attr,
    ovr: 0,
  };
  p.ovr = overall(p);
  return p;
}

const squadCache = new Map();

export function getSquad(teamId) {
  if (squadCache.has(teamId)) return squadCache.get(teamId);
  const ti = TEAMS.findIndex((t) => t.id === teamId);
  const base = TIERS[ti] ?? 68;
  const rand = mulberry32(hashStr(teamId));
  const used = new Set();
  const squad = SQUAD_TEMPLATE.map((pos, i) => makePlayer(rand, teamId, i, pos, base, used));
  // Shirt numbers: GK 1/12, then the rest
  const nums = [1, 12, 2, 3, 4, 6, 13, 14, 15, 5, 8, 10, 16, 17, 18, 20, 9, 7, 11, 19];
  squad.forEach((p, i) => (p.number = nums[i]));
  squadCache.set(teamId, squad);
  return squad;
}

/**
 * Formation slots: x = depth from own goal (0..1), y = width (0..1).
 * pos = which kind of player fits best.
 */
export const FORMATIONS = {
  '4-4-2': [
    { pos: 'GOL', label: 'GOL', x: 0.05, y: 0.5 },
    { pos: 'DEF', label: 'LD', x: 0.22, y: 0.13 },
    { pos: 'DEF', label: 'ZAG', x: 0.18, y: 0.37 },
    { pos: 'DEF', label: 'ZAG', x: 0.18, y: 0.63 },
    { pos: 'DEF', label: 'LE', x: 0.22, y: 0.87 },
    { pos: 'MEI', label: 'MD', x: 0.45, y: 0.14 },
    { pos: 'MEI', label: 'MC', x: 0.4, y: 0.38 },
    { pos: 'MEI', label: 'MC', x: 0.4, y: 0.62 },
    { pos: 'MEI', label: 'ME', x: 0.45, y: 0.86 },
    { pos: 'ATA', label: 'CA', x: 0.68, y: 0.38 },
    { pos: 'ATA', label: 'CA', x: 0.68, y: 0.62 },
  ],
  '4-3-3': [
    { pos: 'GOL', label: 'GOL', x: 0.05, y: 0.5 },
    { pos: 'DEF', label: 'LD', x: 0.22, y: 0.13 },
    { pos: 'DEF', label: 'ZAG', x: 0.18, y: 0.37 },
    { pos: 'DEF', label: 'ZAG', x: 0.18, y: 0.63 },
    { pos: 'DEF', label: 'LE', x: 0.22, y: 0.87 },
    { pos: 'MEI', label: 'VOL', x: 0.35, y: 0.5 },
    { pos: 'MEI', label: 'MC', x: 0.45, y: 0.3 },
    { pos: 'MEI', label: 'MC', x: 0.45, y: 0.7 },
    { pos: 'ATA', label: 'PD', x: 0.68, y: 0.16 },
    { pos: 'ATA', label: 'CA', x: 0.72, y: 0.5 },
    { pos: 'ATA', label: 'PE', x: 0.68, y: 0.84 },
  ],
  '3-5-2': [
    { pos: 'GOL', label: 'GOL', x: 0.05, y: 0.5 },
    { pos: 'DEF', label: 'ZAG', x: 0.18, y: 0.26 },
    { pos: 'DEF', label: 'ZAG', x: 0.16, y: 0.5 },
    { pos: 'DEF', label: 'ZAG', x: 0.18, y: 0.74 },
    { pos: 'MEI', label: 'ALA', x: 0.45, y: 0.1 },
    { pos: 'MEI', label: 'VOL', x: 0.36, y: 0.38 },
    { pos: 'MEI', label: 'VOL', x: 0.36, y: 0.62 },
    { pos: 'MEI', label: 'ALA', x: 0.45, y: 0.9 },
    { pos: 'MEI', label: 'MEI', x: 0.52, y: 0.5 },
    { pos: 'ATA', label: 'CA', x: 0.7, y: 0.38 },
    { pos: 'ATA', label: 'CA', x: 0.7, y: 0.62 },
  ],
  '4-2-3-1': [
    { pos: 'GOL', label: 'GOL', x: 0.05, y: 0.5 },
    { pos: 'DEF', label: 'LD', x: 0.22, y: 0.13 },
    { pos: 'DEF', label: 'ZAG', x: 0.18, y: 0.37 },
    { pos: 'DEF', label: 'ZAG', x: 0.18, y: 0.63 },
    { pos: 'DEF', label: 'LE', x: 0.22, y: 0.87 },
    { pos: 'MEI', label: 'VOL', x: 0.35, y: 0.38 },
    { pos: 'MEI', label: 'VOL', x: 0.35, y: 0.62 },
    { pos: 'MEI', label: 'MD', x: 0.52, y: 0.18 },
    { pos: 'MEI', label: 'MEI', x: 0.52, y: 0.5 },
    { pos: 'MEI', label: 'ME', x: 0.52, y: 0.82 },
    { pos: 'ATA', label: 'CA', x: 0.72, y: 0.5 },
  ],
  '5-3-2': [
    { pos: 'GOL', label: 'GOL', x: 0.05, y: 0.5 },
    { pos: 'DEF', label: 'ALA', x: 0.28, y: 0.08 },
    { pos: 'DEF', label: 'ZAG', x: 0.17, y: 0.3 },
    { pos: 'DEF', label: 'ZAG', x: 0.15, y: 0.5 },
    { pos: 'DEF', label: 'ZAG', x: 0.17, y: 0.7 },
    { pos: 'DEF', label: 'ALA', x: 0.28, y: 0.92 },
    { pos: 'MEI', label: 'MC', x: 0.42, y: 0.28 },
    { pos: 'MEI', label: 'VOL', x: 0.38, y: 0.5 },
    { pos: 'MEI', label: 'MC', x: 0.42, y: 0.72 },
    { pos: 'ATA', label: 'CA', x: 0.66, y: 0.38 },
    { pos: 'ATA', label: 'CA', x: 0.66, y: 0.62 },
  ],
};

export const TACTICS = {
  defensivo: { label: 'Defensivo', att: 0.82, def: 1.16, mid: 0.97, drain: 0.9 },
  equilibrado: { label: 'Equilibrado', att: 1, def: 1, mid: 1, drain: 1 },
  ofensivo: { label: 'Ofensivo', att: 1.18, def: 0.86, mid: 1.03, drain: 1.15 },
};

/** Rating of a player when used in a slot of a given position. */
export function slotRating(player, slotPos) {
  if (!player) return 0;
  if (player.pos === slotPos) return player.ovr;
  if (slotPos === 'GOL' || player.pos === 'GOL') return Math.round(player.ovr * 0.45);
  const adjacent =
    (slotPos === 'DEF' && player.pos === 'MEI') ||
    (slotPos === 'MEI' && player.pos !== 'GOL') ||
    (slotPos === 'ATA' && player.pos === 'MEI');
  return Math.round(player.ovr * (adjacent ? 0.88 : 0.72));
}

/** Best XI for a formation: greedy fill by position, then by rating. */
export function autoLineup(squad, formationKey, unavailable = new Set()) {
  const slots = FORMATIONS[formationKey];
  const pool = squad.filter((p) => !unavailable.has(p.id));
  const used = new Set();
  const lineup = new Array(slots.length).fill(null);
  // Pass 1: natural positions, central/important slots first
  const order = slots.map((s, i) => i);
  for (const i of order) {
    const best = pool
      .filter((p) => !used.has(p.id) && p.pos === slots[i].pos)
      .sort((a, b) => b.ovr - a.ovr)[0];
    if (best) {
      lineup[i] = best.id;
      used.add(best.id);
    }
  }
  // Pass 2: fill gaps with best adapted rating
  for (const i of order) {
    if (lineup[i]) continue;
    const best = pool
      .filter((p) => !used.has(p.id))
      .sort((a, b) => slotRating(b, slots[i].pos) - slotRating(a, slots[i].pos))[0];
    if (best) {
      lineup[i] = best.id;
      used.add(best.id);
    }
  }
  return lineup;
}

export function teamOverall(teamId) {
  const squad = getSquad(teamId);
  const xi = autoLineup(squad, '4-4-2');
  const slots = FORMATIONS['4-4-2'];
  const byId = new Map(squad.map((p) => [p.id, p]));
  const sum = xi.reduce((s, id, i) => s + slotRating(byId.get(id), slots[i].pos), 0);
  return Math.round(sum / 11);
}

export { TEAMS };
