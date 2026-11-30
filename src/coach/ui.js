/**
 * Modo Treinador — DOM interface: club choice, escalação, tática,
 * partida simulada ao vivo (2D + narração), substituições e tabela.
 */
import './coach.css';
import { TEAMS, getSquad, FORMATIONS, TACTICS, POS_LABEL, autoLineup, slotRating, teamOverall } from './data.js';
import {
  createSide,
  createCoachMatch,
  stepMinute,
  makeSub,
  setTactic,
  setFormation,
  bench,
  onPitch,
  score,
  possessionPct,
  strengths,
  MAX_SUBS,
} from './sim.js';
import { newSeason, load, save, userFixture, finishRound, standings, isOver, clearSave } from './league.js';
import { createPitchView } from './pitch2d.js';

const SPEEDS = { 1: 0.7, 2: 0.33, 4: 0.13 };

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function team(id) {
  return TEAMS.find((t) => t.id === id);
}

function badge(t, size = 34) {
  return `<span class="badge" style="width:${size}px;height:${size}px;background:${t.primary};border-color:${t.secondary}"><i style="background:${t.accent}"></i></span>`;
}

export function createCoachMode(root, { onExit }) {
  let season = null;
  let selSlot = null; // index of selected lineup slot in hub
  let match = null;
  let view = null;
  let running = false;
  let speed = 1;
  let acc = 0;
  let raf = 0;
  let lastT = 0;
  let userKey = 'home';
  let renderedEvents = 0;

  function show() {
    root.classList.add('visible');
    season = load();
    renderHome();
  }

  function hide() {
    stopLoop();
    root.classList.remove('visible');
    root.innerHTML = '';
  }

  /* ───────────── Home ───────────── */
  function renderHome() {
    stopLoop();
    const cont =
      season && !isOver(season)
        ? `<button class="cbtn primary" data-act="continue">Continuar temporada<br><small>${esc(team(season.teamId).name)} · Rodada ${season.round + 1}/${season.fixtures.length}</small></button>`
        : '';
    root.innerHTML = `
      <div class="coach-wrap center">
        <h1 class="ctitle">MODO TREINADOR</h1>
        <p class="csub">Escale o time, escolha o esquema e a tática, e comande do banco: substituições e mudanças em tempo real.</p>
        <div class="cmenu">
          ${cont}
          <button class="cbtn ${cont ? '' : 'primary'}" data-act="new">Nova temporada</button>
          <button class="cbtn ghost" data-act="exit">← Voltar ao menu principal</button>
        </div>
      </div>`;
  }

  /* ───────────── Team pick ───────────── */
  function renderPick() {
    root.innerHTML = `
      <div class="coach-wrap">
        <div class="cbar"><button class="cbtn ghost sm" data-act="home">← Voltar</button><h2>Escolha o seu clube</h2><span></span></div>
        <div class="team-grid">
          ${TEAMS.map(
            (t) => `<button class="team-card" data-act="pick" data-id="${t.id}">
              ${badge(t, 54)}
              <b>${esc(t.name)}</b>
              <span>Força geral <strong>${teamOverall(t.id)}</strong></span>
            </button>`,
          ).join('')}
        </div>
      </div>`;
  }

  /* ───────────── Hub (escalação) ───────────── */
  function ensureSetup() {
    const squad = getSquad(season.teamId);
    const ids = new Set(squad.map((p) => p.id));
    const st = season.setup;
    const slots = FORMATIONS[st.formation];
    if (!st.lineup || st.lineup.length !== slots.length || st.lineup.some((id) => !ids.has(id)) || new Set(st.lineup).size !== slots.length) {
      st.lineup = autoLineup(squad, st.formation);
    }
  }

  function renderHub() {
    stopLoop();
    if (isOver(season)) return renderSeasonEnd();
    ensureSetup();
    const st = season.setup;
    const squad = getSquad(season.teamId);
    const byId = new Map(squad.map((p) => [p.id, p]));
    const [h, a] = userFixture(season);
    const opp = h === season.teamId ? a : h;
    const isHome = h === season.teamId;
    const slots = FORMATIONS[st.formation];
    const mySide = createSide(season.teamId, { formation: st.formation, tactic: st.tactic, lineup: st.lineup });
    const oppSide = createSide(opp, { ai: true });
    const sm = strengths(mySide, isHome);
    const so = strengths(oppSide, !isHome);
    const bar = (label, v, o) => {
      const pct = Math.round((v / (v + o)) * 100);
      return `<div class="sbar"><span>${label}</span><div><i style="width:${pct}%"></i></div><em>${pct}%</em></div>`;
    };
    const inXI = new Set(st.lineup);
    const benchList = squad.filter((p) => !inXI.has(p.id));

    root.innerHTML = `
      <div class="coach-wrap">
        <div class="cbar">
          <button class="cbtn ghost sm" data-act="home">← Menu</button>
          <h2>Rodada ${season.round + 1}/${season.fixtures.length}: ${badge(team(h), 22)} ${esc(team(h).name)} <small>x</small> ${esc(team(a).name)} ${badge(team(a), 22)}</h2>
          <button class="cbtn primary sm" data-act="play">Jogar partida ▶</button>
        </div>
        <div class="hub">
          <section class="panel">
            <div class="row">
              <label>Esquema
                <select data-act="formation">${Object.keys(FORMATIONS).map((f) => `<option ${f === st.formation ? 'selected' : ''}>${f}</option>`).join('')}</select>
              </label>
              <div class="seg">${Object.entries(TACTICS).map(([k, t]) => `<button class="${k === st.tactic ? 'on' : ''}" data-act="tactic" data-id="${k}">${t.label}</button>`).join('')}</div>
              <button class="cbtn sm" data-act="auto">Escalação automática</button>
            </div>
            <div class="mini-pitch">
              ${slots
                .map((s, i) => {
                  const p = byId.get(st.lineup[i]);
                  const r = slotRating(p, s.pos);
                  const bad = p && p.pos !== s.pos;
                  return `<button class="slot ${selSlot === i ? 'sel' : ''} ${bad ? 'bad' : ''}" style="left:${6 + s.x * 88}%;top:${7 + s.y * 86}%" data-act="slot" data-i="${i}">
                    <em>${s.label}</em><b>${p ? p.number : '-'}</b><span>${p ? esc(p.name) : '—'}</span><small>${r}</small>
                  </button>`;
                })
                .join('')}
            </div>
            <p class="hint">${selSlot === null ? 'Toque numa posição do campo e depois num jogador da lista para trocar.' : `Escolha quem joga de <b>${slots[selSlot].label}</b> (toque de novo na posição para cancelar).`}</p>
            <div class="compare">
              <h3>Força x ${esc(team(opp).name)} ${isHome ? '(você em casa)' : '(você fora)'}</h3>
              ${bar('Ataque x defesa deles', sm.att * 1.5, so.def)}
              ${bar('Meio-campo', sm.mid, so.mid)}
              ${bar('Defesa x ataque deles', sm.def, so.att * 1.5)}
            </div>
          </section>
          <section class="panel">
            <h3>Elenco</h3>
            ${squadTable(squad, st.lineup, benchList, slots)}
          </section>
          <section class="panel">
            <h3>Classificação</h3>
            ${tableHtml()}
            ${lastResultsHtml()}
          </section>
        </div>
      </div>`;
  }

  function squadTable(squad, lineup, benchList, slots) {
    const row = (p, tag) => `<tr data-act="player" data-id="${p.id}" class="${tag}">
        <td>${p.number}</td><td class="nm">${esc(p.name)}</td><td>${p.pos}</td><td><b>${p.ovr}</b></td>
        <td>${p.attr.ata}</td><td>${p.attr.def}</td><td>${p.attr.pas}</td><td>${p.attr.vel}</td><td>${p.attr.fis}</td><td>${p.pos === 'GOL' ? p.attr.gol : '·'}</td><td>${p.age}</td>
      </tr>`;
    const byId = new Map(squad.map((p) => [p.id, p]));
    return `<div class="tscroll"><table class="squad">
      <thead><tr><th>#</th><th>Nome</th><th>Pos</th><th>GER</th><th title="Ataque">ATA</th><th title="Defesa">DEF</th><th title="Passe">PAS</th><th title="Velocidade">VEL</th><th title="Físico">FIS</th><th title="Goleiro">GOL</th><th>Id.</th></tr></thead>
      <tbody>
        <tr class="sep"><td colspan="11">Titulares</td></tr>
        ${lineup.map((id) => row(byId.get(id), 'xi')).join('')}
        <tr class="sep"><td colspan="11">Reservas</td></tr>
        ${benchList.map((p) => row(p, 'bench')).join('')}
      </tbody></table></div>
      <p class="hint">GER = nota geral na posição natural. ${Object.entries(POS_LABEL).map(([k, v]) => `${k} = ${v}`).join(' · ')}</p>`;
  }

  function tableHtml() {
    const rows = standings(season);
    return `<table class="ltable"><thead><tr><th></th><th>Clube</th><th>P</th><th>J</th><th>V</th><th>E</th><th>D</th><th>SG</th></tr></thead><tbody>
      ${rows
        .map(
          (r, i) => `<tr class="${r.id === season.teamId ? 'me' : ''}"><td>${i + 1}</td><td class="nm">${badge(team(r.id), 14)} ${esc(team(r.id).name)}</td><td><b>${r.pts}</b></td><td>${r.j}</td><td>${r.v}</td><td>${r.e}</td><td>${r.d}</td><td>${r.gp - r.gc}</td></tr>`,
        )
        .join('')}
    </tbody></table>`;
  }

  function lastResultsHtml() {
    const last = season.results[season.results.length - 1];
    if (!last) return '';
    return `<h3>Rodada ${season.results.length}</h3><ul class="results">${last
      .map((r) => `<li class="${r.h === season.teamId || r.a === season.teamId ? 'me' : ''}">${esc(team(r.h).short)} <b>${r.hg} x ${r.ag}</b> ${esc(team(r.a).short)}</li>`)
      .join('')}</ul>`;
  }

  function hubSlotClick(i) {
    selSlot = selSlot === i ? null : i;
    renderHub();
  }

  function hubPlayerClick(id) {
    if (selSlot === null) return;
    const lu = season.setup.lineup;
    const cur = lu.indexOf(id);
    if (cur >= 0) {
      [lu[cur], lu[selSlot]] = [lu[selSlot], lu[cur]];
    } else {
      lu[selSlot] = id;
    }
    selSlot = null;
    save(season);
    renderHub();
  }

  /* ───────────── Match ───────────── */
  function startMatch() {
    const [h, a] = userFixture(season);
    userKey = h === season.teamId ? 'home' : 'away';
    const st = season.setup;
    const mine = createSide(season.teamId, { formation: st.formation, tactic: st.tactic, lineup: st.lineup });
    const oppId = userKey === 'home' ? a : h;
    const theirs = createSide(oppId, { ai: true });
    match = userKey === 'home' ? createCoachMatch(mine, theirs) : createCoachMatch(theirs, mine);
    renderedEvents = 0;
    speed = 1;
    renderMatchShell();
    running = true;
    stepMinute(match); // kickoff event
    startLoop();
  }

  function mySide() {
    return userKey === 'home' ? match.home : match.away;
  }

  function renderMatchShell() {
    const m = match;
    root.innerHTML = `
      <div class="coach-wrap match">
        <div class="scoreboard">
          <div class="tm">${badge(m.home.team, 26)} <span>${esc(m.home.team.name)}</span></div>
          <div class="sc"><b data-ref="score">0 x 0</b><small data-ref="clock">0'</small></div>
          <div class="tm r"><span>${esc(m.away.team.name)}</span> ${badge(m.away.team, 26)}</div>
        </div>
        <div class="mgrid">
          <div class="pitchcol">
            <div class="pitchwrap"><canvas data-ref="pitch"></canvas><div class="overlay" data-ref="overlay"></div></div>
            <div class="controls">
              <button class="cbtn sm" data-act="pause" data-ref="pausebtn">⏸ Pausar</button>
              <div class="seg" data-ref="speed">${[1, 2, 4].map((s) => `<button data-act="speed" data-id="${s}" class="${s === speed ? 'on' : ''}">${s}x</button>`).join('')}</div>
              <button class="cbtn sm ghost" data-act="skip">Simular até o fim ⏭</button>
            </div>
            <div class="stats" data-ref="stats"></div>
          </div>
          <div class="sidecol">
            <div class="panel">
              <h3>Comando técnico</h3>
              <div class="row">
                <label>Esquema <select data-act="m-formation" data-ref="mform">${Object.keys(FORMATIONS).map((f) => `<option>${f}</option>`).join('')}</select></label>
              </div>
              <div class="seg" data-ref="mtactic">${Object.entries(TACTICS).map(([k, t]) => `<button data-act="m-tactic" data-id="${k}">${t.label}</button>`).join('')}</div>
              <h3>Substituição <small data-ref="subcount"></small></h3>
              <div class="row sub">
                <label>Sai <select data-ref="subout"></select></label>
                <label>Entra <select data-ref="subin"></select></label>
                <button class="cbtn sm primary" data-act="sub">Trocar</button>
              </div>
              <p class="hint" data-ref="submsg"></p>
              <h3>Em campo (fôlego)</h3>
              <div data-ref="players" class="plist"></div>
            </div>
            <div class="panel feedpanel">
              <h3>Narração</h3>
              <ul class="feed" data-ref="feed"></ul>
            </div>
          </div>
        </div>
      </div>`;
    const canvas = root.querySelector('[data-ref="pitch"]');
    view = createPitchView(canvas);
    view.reset();
    refreshControls();
    refreshMatchInfo();
  }

  function ref(name) {
    return root.querySelector(`[data-ref="${name}"]`);
  }

  function refreshControls() {
    const side = mySide();
    const f = ref('mform');
    if (f) f.value = side.formation;
    root.querySelectorAll('[data-act="m-tactic"]').forEach((b) => b.classList.toggle('on', b.dataset.id === side.tactic));
    const out = ref('subout');
    const inn = ref('subin');
    if (!out || !inn) return;
    const keepOut = out.value;
    const keepIn = inn.value;
    out.innerHTML = onPitch(side)
      .map(({ p, slot }) => `<option value="${p.id}">${slot.label} ${p.number} ${esc(p.name)} (${Math.round(side.stamina[p.id])}%)${side.injured.has(p.id) ? ' 🚑' : ''}</option>`)
      .join('');
    inn.innerHTML = bench(side)
      .filter((p) => !side.subbedOut.has(p.id) && !side.sentOff.has(p.id))
      .map((p) => `<option value="${p.id}">${p.pos} ${p.number} ${esc(p.name)} (${p.ovr})</option>`)
      .join('');
    if ([...out.options].some((o) => o.value === keepOut)) out.value = keepOut;
    if ([...inn.options].some((o) => o.value === keepIn)) inn.value = keepIn;
    ref('subcount').textContent = `(${side.subsUsed}/${MAX_SUBS})`;
  }

  function refreshMatchInfo() {
    const m = match;
    const sc = score(m);
    ref('score').textContent = `${sc.home} x ${sc.away}`;
    let clock = `${m.minute}'`;
    if (m.phase === 'halftime') clock = 'INTERVALO';
    else if (m.phase === 'fulltime') clock = 'FIM';
    else if (m.half === 1 && m.minute > 45) clock = `45+${m.minute - 45}'`;
    else if (m.half === 2 && m.minute > 90) clock = `90+${m.minute - 90}'`;
    ref('clock').textContent = clock;
    const pos = possessionPct(m);
    const H = m.home.stats;
    const A = m.away.stats;
    const line = (label, a, b) => `<div class="st"><b>${a}</b><span>${label}</span><b>${b}</b></div>`;
    ref('stats').innerHTML =
      line('Posse de bola', `${pos}%`, `${100 - pos}%`) +
      line('Finalizações', H.shots, A.shots) +
      line('No gol', H.onTarget, A.onTarget) +
      line('Escanteios', H.corners, A.corners) +
      line('Cartões', `${H.yellows}🟨 ${H.reds}🟥`, `${A.yellows}🟨 ${A.reds}🟥`) +
      `<div class="scorers"><div>${m.home.goals.map((g) => `⚽ ${esc(g.name)} ${g.minute}'`).join('<br>')}</div><div class="r">${m.away.goals.map((g) => `${esc(g.name)} ${g.minute}' ⚽`).join('<br>')}</div></div>`;

    const side = mySide();
    ref('players').innerHTML = onPitch(side)
      .map(({ p, slot }) => {
        const st = Math.round(side.stamina[p.id]);
        const col = st > 70 ? '#4cd964' : st > 45 ? '#ffcc00' : '#ff5a4d';
        return `<div class="pl"><em>${slot.label}</em><span>${p.number} ${esc(p.name)}${side.yellow.has(p.id) ? ' 🟨' : ''}${side.injured.has(p.id) ? ' 🚑' : ''}</span><div class="fol"><i style="width:${st}%;background:${col}"></i></div></div>`;
      })
      .join('');

    const feed = ref('feed');
    for (; renderedEvents < m.events.length; renderedEvents++) {
      const ev = m.events[renderedEvents];
      const li = document.createElement('li');
      li.className = `ev ${ev.type} ${ev.side ? (ev.side === userKey ? 'mine' : 'theirs') : ''}`;
      li.innerHTML = `<em>${ev.type === 'kickoff' || ev.type === 'halftime' || ev.type === 'fulltime' ? '⏱' : `${ev.minute}'`}</em> ${esc(ev.text)}`;
      feed.prepend(li);
    }

    const ov = ref('overlay');
    const pb = ref('pausebtn');
    if (m.phase === 'halftime') {
      ov.innerHTML = `<div><h2>INTERVALO</h2><p>Ajuste esquema, tática e faça substituições.</p><button class="cbtn primary" data-act="resume">Começar 2º tempo ▶</button></div>`;
      ov.classList.add('on');
      if (pb) pb.disabled = true;
    } else if (m.phase === 'fulltime') {
      const sc2 = score(m);
      const my = userKey === 'home' ? sc2.home : sc2.away;
      const th = userKey === 'home' ? sc2.away : sc2.home;
      const res = my > th ? 'VITÓRIA!' : my < th ? 'Derrota' : 'Empate';
      ov.innerHTML = `<div><h2>FIM DE JOGO</h2><p class="big">${esc(m.home.team.short)} ${sc2.home} x ${sc2.away} ${esc(m.away.team.short)}</p><p>${res}</p><button class="cbtn primary" data-act="finish">Ver rodada e tabela ▶</button></div>`;
      ov.classList.add('on');
      if (pb) pb.disabled = true;
    } else if (!running) {
      ov.innerHTML = `<div><h2>PAUSADO</h2><button class="cbtn primary" data-act="pause">Continuar ▶</button></div>`;
      ov.classList.add('on');
      if (pb) {
        pb.disabled = false;
        pb.textContent = '▶ Continuar';
      }
    } else {
      ov.classList.remove('on');
      ov.innerHTML = '';
      if (pb) {
        pb.disabled = false;
        pb.textContent = '⏸ Pausar';
      }
    }
  }

  function tick(now) {
    const dt = Math.min(0.1, (now - lastT) / 1000);
    lastT = now;
    if (!match) return;
    let changed = false;
    if (running && match.phase === 'play') {
      acc += dt;
      const per = SPEEDS[speed];
      while (acc >= per) {
        acc -= per;
        const before = match.events.length;
        const subsBefore = mySide().subsUsed;
        stepMinute(match);
        changed = true;
        const fresh = match.events.slice(before);
        // Auto-pause on events that need the coach (red card / injury on my side)
        if (fresh.some((e) => e.side === userKey && (e.type === 'injury' || e.type === 'red'))) {
          running = false;
          ref('submsg').textContent = 'Atenção: problema no seu time — avalie uma substituição.';
        }
        if (match.phase !== 'play' || !running) break;
        if (mySide().subsUsed !== subsBefore) changed = true;
      }
    }
    view.render(match, dt, running && match.phase === 'play', speed);
    if (changed) {
      refreshMatchInfo();
      refreshControls();
    }
    raf = requestAnimationFrame(tick);
  }

  function startLoop() {
    stopLoop();
    lastT = performance.now();
    acc = 0;
    raf = requestAnimationFrame(tick);
  }

  function stopLoop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  function doSub() {
    const out = ref('subout').value;
    const inn = ref('subin').value;
    const msg = ref('submsg');
    if (!out || !inn) {
      msg.textContent = 'Escolha quem sai e quem entra.';
      return;
    }
    if (match.phase === 'fulltime') return;
    const r = makeSub(match, userKey, out, inn);
    msg.textContent = r.ok ? 'Substituição feita!' : r.reason;
    refreshControls();
    refreshMatchInfo();
  }

  function finishMatch() {
    const sc = score(match);
    const results = finishRound(season, sc.home, sc.away);
    match = null;
    stopLoop();
    renderRoundSummary(results);
  }

  function skipToEnd() {
    let guard = 0;
    while (match.phase !== 'fulltime' && guard++ < 400) {
      if (match.phase === 'halftime') stepMinute(match);
      stepMinute(match);
    }
    running = false;
    refreshMatchInfo();
    refreshControls();
  }

  /* ───────────── Round summary / season end ───────────── */
  function renderRoundSummary(results) {
    root.innerHTML = `
      <div class="coach-wrap">
        <div class="cbar"><span></span><h2>Resultados da rodada ${season.results.length}</h2><span></span></div>
        <div class="hub two">
          <section class="panel"><ul class="results big">${results
            .map((r) => `<li class="${r.h === season.teamId || r.a === season.teamId ? 'me' : ''}">${badge(team(r.h), 18)} ${esc(team(r.h).name)} <b>${r.hg} x ${r.ag}</b> ${esc(team(r.a).name)} ${badge(team(r.a), 18)}</li>`)
            .join('')}</ul></section>
          <section class="panel"><h3>Classificação</h3>${tableHtml()}</section>
        </div>
        <div class="center"><button class="cbtn primary" data-act="hub">${isOver(season) ? 'Ver campeão 🏆' : 'Próxima rodada ▶'}</button></div>
      </div>`;
  }

  function renderSeasonEnd() {
    const rows = standings(season);
    const champ = team(rows[0].id);
    const myPos = rows.findIndex((r) => r.id === season.teamId) + 1;
    root.innerHTML = `
      <div class="coach-wrap center">
        <h1 class="ctitle">🏆 ${esc(champ.name)} é campeão!</h1>
        <p class="csub">${champ.id === season.teamId ? 'Parabéns, professor! Título no bolso!' : `Seu time terminou em ${myPos}º lugar.`}</p>
        <section class="panel narrow">${tableHtml()}</section>
        <div class="cmenu">
          <button class="cbtn primary" data-act="again">Nova temporada com ${esc(team(season.teamId).name)}</button>
          <button class="cbtn" data-act="new">Trocar de clube</button>
          <button class="cbtn ghost" data-act="exit">← Menu principal</button>
        </div>
      </div>`;
  }

  /* ───────────── Events ───────────── */
  root.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el || el.tagName === 'SELECT') return;
    const act = el.dataset.act;
    const id = el.dataset.id;
    switch (act) {
      case 'exit':
        hide();
        onExit();
        break;
      case 'home':
        renderHome();
        break;
      case 'new':
        renderPick();
        break;
      case 'continue':
        selSlot = null;
        renderHub();
        break;
      case 'pick':
        season = newSeason(id);
        selSlot = null;
        renderHub();
        break;
      case 'again': {
        const prev = season;
        season = newSeason(prev.teamId);
        season.setup = prev.setup;
        season.seasonNo = (prev.seasonNo || 1) + 1;
        save(season);
        renderHub();
        break;
      }
      case 'tactic':
        season.setup.tactic = id;
        save(season);
        renderHub();
        break;
      case 'auto':
        season.setup.lineup = autoLineup(getSquad(season.teamId), season.setup.formation);
        selSlot = null;
        save(season);
        renderHub();
        break;
      case 'slot':
        hubSlotClick(Number(el.dataset.i));
        break;
      case 'player':
        hubPlayerClick(id);
        break;
      case 'play':
        startMatch();
        break;
      case 'pause':
        if (!match || match.phase !== 'play') break;
        running = !running;
        refreshMatchInfo();
        break;
      case 'resume':
        if (match && match.phase === 'halftime') {
          stepMinute(match);
          running = true;
          refreshMatchInfo();
          refreshControls();
        }
        break;
      case 'speed':
        speed = Number(id);
        root.querySelectorAll('[data-act="speed"]').forEach((b) => b.classList.toggle('on', b.dataset.id === id));
        break;
      case 'skip':
        if (match) skipToEnd();
        break;
      case 'm-tactic':
        if (match && match.phase !== 'fulltime') {
          setTactic(match, userKey, id);
          refreshControls();
          refreshMatchInfo();
        }
        break;
      case 'sub':
        doSub();
        break;
      case 'finish':
        finishMatch();
        break;
      case 'hub':
        selSlot = null;
        renderHub();
        break;
      default:
        break;
    }
  });

  root.addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset.act === 'formation') {
      season.setup.formation = el.value;
      season.setup.lineup = autoLineup(getSquad(season.teamId), el.value);
      selSlot = null;
      save(season);
      renderHub();
    } else if (el.dataset.act === 'm-formation' && match && match.phase !== 'fulltime') {
      setFormation(match, userKey, el.value);
      refreshControls();
      refreshMatchInfo();
    }
  });

  window.addEventListener('keydown', (e) => {
    if (!root.classList.contains('visible') || !match) return;
    if (e.code === 'Space') {
      e.preventDefault();
      if (match.phase === 'play') {
        running = !running;
        refreshMatchInfo();
      }
    }
  });

  return { show, hide, clearSave };
}
