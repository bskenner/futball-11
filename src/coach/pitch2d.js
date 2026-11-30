/** Modo Treinador — animated top-down 2D pitch for the simulated match. */
import { FORMATIONS } from './data.js';
import { onPitch } from './sim.js';

const W = 700;
const H = 450;
const PAD = 22;

function px(x) {
  return PAD + x * (W - PAD * 2);
}
function py(y) {
  return PAD + y * (H - PAD * 2);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function createPitchView(canvas) {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const view = {
    bx: 0.5,
    by: 0.5,
    tx: 0.5,
    ty: 0.5,
    retarget: 0,
    flash: 0,
    flashText: '',
    lastActionSeen: null,
    pos: new Map(), // player id -> {x,y}
    t: 0,
  };

  function drawPitch() {
    const stripes = 12;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 ? '#2f8a3e' : '#34963f';
      ctx.fillRect((W / stripes) * i, 0, W / stripes + 1, H);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2;
    const x0 = px(0);
    const x1 = px(1);
    const y0 = py(0);
    const y1 = py(1);
    ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
    ctx.beginPath();
    ctx.moveTo(px(0.5), y0);
    ctx.lineTo(px(0.5), y1);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(px(0.5), py(0.5), 46, 0, Math.PI * 2);
    ctx.stroke();
    // boxes
    const bw = (x1 - x0) * 0.157;
    const bh = (y1 - y0) * 0.593;
    const sw = (x1 - x0) * 0.052;
    const shh = (y1 - y0) * 0.27;
    ctx.strokeRect(x0, py(0.5) - bh / 2, bw, bh);
    ctx.strokeRect(x1 - bw, py(0.5) - bh / 2, bw, bh);
    ctx.strokeRect(x0, py(0.5) - shh / 2, sw, shh);
    ctx.strokeRect(x1 - sw, py(0.5) - shh / 2, sw, shh);
    // goals
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    const gh = (y1 - y0) * 0.12;
    ctx.fillRect(x0 - 8, py(0.5) - gh / 2, 8, gh);
    ctx.fillRect(x1, py(0.5) - gh / 2, 8, gh);
  }

  function chooseTarget(m) {
    const dir = m.possession === 'home' ? 1 : -1;
    const la = m.lastAction;
    const fresh = la && la !== view.lastActionSeen;
    if (fresh) view.lastActionSeen = la;
    if (fresh && la.kind !== 'build') {
      const adir = la.side === 'home' ? 1 : -1;
      const goalX = adir > 0 ? 1 : 0;
      if (la.kind === 'goal') {
        view.tx = goalX + adir * 0.012;
        view.ty = 0.47 + Math.random() * 0.06;
        view.flash = 1.5;
        view.flashText = 'GOOOL!';
        view.retarget = 1.6;
        return;
      }
      if (la.kind === 'corner') {
        view.tx = goalX;
        view.ty = Math.random() < 0.5 ? 0 : 1;
        view.retarget = 0.9;
        return;
      }
      if (la.kind === 'shot' || la.kind === 'save') {
        view.tx = goalX - adir * 0.04;
        view.ty = 0.42 + Math.random() * 0.16;
        view.retarget = 0.8;
        return;
      }
      view.tx = 0.5 + dir * (0.25 + Math.random() * 0.15);
      view.ty = 0.2 + Math.random() * 0.6;
      view.retarget = 0.9;
      return;
    }
    // ordinary build-up play
    const base = 0.5 + dir * (Math.random() * 0.3 - 0.05);
    view.tx = Math.max(0.05, Math.min(0.95, lerp(view.bx, base, 0.6)));
    view.ty = Math.max(0.06, Math.min(0.94, view.by + (Math.random() - 0.5) * 0.5));
    view.retarget = 0.7 + Math.random() * 0.6;
  }

  function teamTargets(m, key, side) {
    const home = key === 'home';
    const hasBall = m.possession === key;
    const out = [];
    for (const { p, slot } of onPitch(side)) {
      let x = home ? slot.x : 1 - slot.x;
      let y = home ? slot.y : 1 - slot.y;
      if (slot.pos !== 'GOL') {
        const shift = (view.bx - 0.5) * 0.55;
        x += shift + (hasBall ? (home ? 0.05 : -0.05) : home ? -0.03 : 0.03);
        y += (view.by - y) * 0.18;
      } else {
        y += (view.by - 0.5) * 0.15;
      }
      out.push({ p, slot, x: Math.max(0.01, Math.min(0.99, x)), y: Math.max(0.02, Math.min(0.98, y)) });
    }
    if (hasBall && out.length) {
      // nearest outfield player carries the ball
      let best = null;
      let bd = Infinity;
      for (const o of out) {
        if (o.slot.pos === 'GOL' && Math.abs(view.bx - (home ? 0 : 1)) > 0.12) continue;
        const d = Math.hypot(o.x - view.bx, o.y - view.by);
        if (d < bd) {
          bd = d;
          best = o;
        }
      }
      if (best) {
        best.x = view.bx - (home ? 0.012 : -0.012);
        best.y = view.by;
      }
    } else if (out.length) {
      // nearest defender presses
      let best = null;
      let bd = Infinity;
      for (const o of out) {
        if (o.slot.pos === 'GOL') continue;
        const d = Math.hypot(o.x - view.bx, o.y - view.by);
        if (d < bd) {
          bd = d;
          best = o;
        }
      }
      if (best) {
        best.x = lerp(best.x, view.bx, 0.75);
        best.y = lerp(best.y, view.by, 0.75);
      }
    }
    return out;
  }

  function drawPlayers(m, key, side, dt) {
    const targets = teamTargets(m, key, side);
    const team = side.team;
    for (const o of targets) {
      let cur = view.pos.get(o.p.id);
      if (!cur) {
        cur = { x: o.x, y: o.y };
        view.pos.set(o.p.id, cur);
      }
      const k = Math.min(1, dt * 2.2);
      cur.x = lerp(cur.x, o.x, k);
      cur.y = lerp(cur.y, o.y, k);
      const wob = Math.sin(view.t * 3 + o.p.number) * 1.2;
      const X = px(cur.x);
      const Y = py(cur.y) + wob;
      ctx.beginPath();
      ctx.arc(X, Y + 2, 10, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(X, Y, 10, 0, Math.PI * 2);
      ctx.fillStyle = o.slot.pos === 'GOL' ? '#222' : team.primary;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = o.slot.pos === 'GOL' ? team.primary : team.secondary;
      ctx.stroke();
      if (side.injured.has(o.p.id)) {
        ctx.fillStyle = '#ff4d4d';
        ctx.fillRect(X + 6, Y - 13, 6, 6);
      }
      ctx.fillStyle = o.slot.pos === 'GOL' ? '#fff' : pickText(team.primary);
      ctx.font = 'bold 10px Segoe UI, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(o.p.number), X, Y + 0.5);
    }
  }

  function pickText(hex) {
    const c = hex.replace('#', '');
    const r = parseInt(c.slice(0, 2), 16);
    const g = parseInt(c.slice(2, 4), 16);
    const b = parseInt(c.slice(4, 6), 16);
    return r * 0.299 + g * 0.587 + b * 0.114 > 150 ? '#111' : '#fff';
  }

  return {
    reset() {
      view.bx = view.tx = 0.5;
      view.by = view.ty = 0.5;
      view.pos.clear();
      view.flash = 0;
      view.lastActionSeen = null;
    },
    /** @param running whether the clock is moving (ball only moves then) */
    render(m, dt, running, speed = 1) {
      view.t += dt;
      const sdt = dt * speed;
      if (running) {
        view.retarget -= sdt;
        if (view.retarget <= 0 || (m.lastAction && m.lastAction !== view.lastActionSeen)) chooseTarget(m);
        const k = Math.min(1, sdt * 2.6);
        view.bx = lerp(view.bx, view.tx, k);
        view.by = lerp(view.by, view.ty, k);
      }
      if (m.phase === 'ready' || m.phase === 'halftime') {
        view.bx = lerp(view.bx, 0.5, Math.min(1, dt * 3));
        view.by = lerp(view.by, 0.5, Math.min(1, dt * 3));
      }
      drawPitch();
      drawPlayers(m, 'home', m.home, running ? sdt : dt);
      drawPlayers(m, 'away', m.away, running ? sdt : dt);
      // ball
      ctx.beginPath();
      ctx.arc(px(view.bx), py(view.by), 5, 0, Math.PI * 2);
      ctx.fillStyle = '#fff';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#111';
      ctx.stroke();
      if (view.flash > 0) {
        view.flash -= dt;
        ctx.globalAlpha = Math.min(1, view.flash);
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(0, H / 2 - 40, W, 80);
        ctx.fillStyle = '#ffe066';
        ctx.font = 'bold 54px Segoe UI, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(view.flashText, W / 2, H / 2);
        ctx.globalAlpha = 1;
      }
    },
  };
}

export { FORMATIONS };
