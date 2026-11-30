/** Modo Treinador — single round-robin league (8 clubs, 7 rodadas) with localStorage save. */
import { TEAMS } from './data.js';
import { quickSim } from './sim.js';

const KEY = 'futball11.coach.season.v1';

export function makeFixtures(ids) {
  const teams = [...ids];
  const n = teams.length;
  const rounds = [];
  for (let r = 0; r < n - 1; r++) {
    const games = [];
    for (let i = 0; i < n / 2; i++) {
      const a = teams[i];
      const b = teams[n - 1 - i];
      games.push(r % 2 === 0 ? [a, b] : [b, a]);
    }
    rounds.push(games);
    // rotate all but first
    teams.splice(1, 0, teams.pop());
  }
  return rounds;
}

export function newSeason(teamId) {
  const ids = TEAMS.map((t) => t.id);
  // shuffle so the calendar changes each season
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  const season = {
    teamId,
    round: 0,
    fixtures: makeFixtures(ids),
    results: [], // per round: [{h,a,hg,ag}]
    table: Object.fromEntries(
      TEAMS.map((t) => [t.id, { id: t.id, j: 0, v: 0, e: 0, d: 0, gp: 0, gc: 0, pts: 0 }]),
    ),
    setup: { formation: '4-4-2', tactic: 'equilibrado', lineup: null },
    seasonNo: 1,
  };
  save(season);
  return season;
}

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function save(season) {
  try {
    localStorage.setItem(KEY, JSON.stringify(season));
  } catch {
    /* ignore quota / private mode */
  }
}

export function clearSave() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

export function userFixture(season) {
  const games = season.fixtures[season.round];
  if (!games) return null;
  return games.find(([h, a]) => h === season.teamId || a === season.teamId);
}

function applyResult(season, h, a, hg, ag) {
  const th = season.table[h];
  const ta = season.table[a];
  th.j++;
  ta.j++;
  th.gp += hg;
  th.gc += ag;
  ta.gp += ag;
  ta.gc += hg;
  if (hg > ag) {
    th.v++;
    ta.d++;
    th.pts += 3;
  } else if (hg < ag) {
    ta.v++;
    th.d++;
    ta.pts += 3;
  } else {
    th.e++;
    ta.e++;
    th.pts++;
    ta.pts++;
  }
}

/** Record the user's result, simulate the rest of the round, advance. */
export function finishRound(season, userHg, userAg) {
  const games = season.fixtures[season.round];
  const results = [];
  for (const [h, a] of games) {
    let hg;
    let ag;
    if (h === season.teamId || a === season.teamId) {
      hg = userHg;
      ag = userAg;
    } else {
      const s = quickSim(h, a, Math.floor(Math.random() * 1e9));
      hg = s.home;
      ag = s.away;
    }
    applyResult(season, h, a, hg, ag);
    results.push({ h, a, hg, ag });
  }
  season.results.push(results);
  season.round++;
  save(season);
  return results;
}

export function standings(season) {
  return Object.values(season.table).sort(
    (x, y) =>
      y.pts - x.pts ||
      y.v - x.v ||
      y.gp - y.gc - (x.gp - x.gc) ||
      y.gp - x.gp ||
      x.id.localeCompare(y.id),
  );
}

export function isOver(season) {
  return season.round >= season.fixtures.length;
}
