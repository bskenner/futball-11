/**
 * Entrada unificada: teclado, controle (Gamepad API) e toque.
 *
 * Ações no estilo Winning Eleven:
 *   pass    – passe curto            (A / ✕ / botão PASSE)
 *   through – passe em profundidade  (S / △ / botão PROF.)
 *   shoot   – chute                  (D / ◻ / botão CHUTE)
 *   cross   – lançamento/cruzamento  (W / ◯ / botão CRUZ.)
 *   sprint  – corrida (segurar)      (Shift / R1 / CORRE)
 *   close   – drible curto/domínio   (C / R2 / DOMÍN.)
 *   switch  – trocar jogador         (Q / L1 / TROCA)
 *   slide   – carrinho               (E / ◯ na defesa)
 * Teclas antigas continuam valendo: L passe, K chute, O cruzamento, P corrida, J troca, ; carrinho.
 */

const keys = new Set();
const downAt = new Map();

export function initInput() {
  window.addEventListener('keydown', (e) => {
    if (!keys.has(e.code)) downAt.set(e.code, performance.now());
    keys.add(e.code);
    if (
      ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Semicolon', 'Space', 'ShiftLeft', 'ShiftRight'].includes(e.code) ||
      e.code.startsWith('Key')
    ) {
      e.preventDefault();
    }
  });
  window.addEventListener('keyup', (e) => {
    // Toques muito rápidos podiam começar e terminar entre dois quadros;
    // mantém a tecla "pressionada" por ~2 quadros.
    const held = performance.now() - (downAt.get(e.code) || 0);
    if (held < 40) {
      const code = e.code;
      setTimeout(() => keys.delete(code), 40 - held);
    } else {
      keys.delete(e.code);
    }
  });
  window.addEventListener('blur', () => keys.clear());
}

/** Virtual (touch) keys — merged with the physical keyboard. */
const virtualKeys = new Set();

export function setVirtualKey(code, down) {
  if (down) virtualKeys.add(code);
  else virtualKeys.delete(code);
}

export function clearVirtualKeys() {
  virtualKeys.clear();
}

function kb(code) {
  return virtualKeys.has(code) || keys.has(code);
}

export function isDown(code) {
  return kb(code);
}

// ── Controle (gamepad) ──
const pad = { connected: false, x: 0, y: 0, b: new Array(17).fill(false), id: '' };

export function pollGamepad() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  let gp = null;
  for (const g of pads) if (g && g.connected) { gp = g; break; }
  if (!gp) {
    pad.connected = false;
    pad.x = 0;
    pad.y = 0;
    pad.b.fill(false);
    return;
  }
  pad.connected = true;
  pad.id = gp.id || '';
  const dz = (v) => (Math.abs(v) < 0.22 ? 0 : v);
  let x = dz(gp.axes[0] || 0);
  let y = dz(gp.axes[1] || 0);
  const btn = (i) => !!(gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.4));
  if (btn(14)) x = -1;
  if (btn(15)) x = 1;
  if (btn(12)) y = -1;
  if (btn(13)) y = 1;
  pad.x = x;
  pad.y = y;
  for (let i = 0; i < 17; i++) pad.b[i] = btn(i);
}

export function gamepadConnected() {
  return pad.connected;
}

export function moveVector() {
  let x = 0;
  let y = 0;
  // Setas sempre movem. WASD move só se não estiver sendo usado como botão de ação:
  // durante a partida WASD são ações (W lançamento, A passe, S profundidade, D chute).
  if (kb('ArrowUp')) y -= 1;
  if (kb('ArrowDown')) y += 1;
  if (kb('ArrowLeft')) x -= 1;
  if (kb('ArrowRight')) x += 1;
  if (!matchActionsActive) {
    if (kb('KeyW')) y -= 1;
    if (kb('KeyS')) y += 1;
    if (kb('KeyA')) x -= 1;
    if (kb('KeyD')) x += 1;
  }
  if (x === 0 && y === 0 && (pad.x !== 0 || pad.y !== 0)) {
    x = pad.x;
    y = pad.y;
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y };
  }
  if (x !== 0 || y !== 0) {
    const len = Math.hypot(x, y);
    x /= len;
    y /= len;
  }
  return { x, y };
}

/** Liga/desliga o uso de WASD como ações (ligado durante a partida). */
let matchActionsActive = false;
export function setMatchActions(on) {
  matchActionsActive = !!on;
}

// Botões do controle (layout padrão): 0 ✕/A, 1 ◯/B, 2 ◻/X, 3 △/Y, 4 L1, 5 R1, 6 L2, 7 R2
const PAD = { pass: 0, cross: 1, shoot: 2, through: 3, switch: 4, sprint: 5, slide: 1, close: 7 };

export function wantsPass() {
  return kb('KeyA') || kb('KeyL') || pad.b[PAD.pass];
}
export function wantsThrough() {
  return kb('KeyS') || kb('KeyI') || pad.b[PAD.through];
}
export function wantsShoot() {
  return kb('KeyD') || kb('KeyK') || pad.b[PAD.shoot];
}
export function wantsCross() {
  return kb('KeyW') || kb('KeyO') || pad.b[PAD.cross];
}
export function wantsSprint() {
  return kb('ShiftLeft') || kb('ShiftRight') || kb('KeyP') || pad.b[PAD.sprint];
}
export function wantsClose() {
  return kb('KeyC') || kb('Space') || pad.b[PAD.close] || pad.b[6];
}
export function wantsSwitch() {
  return kb('KeyQ') || kb('KeyJ') || pad.b[PAD.switch];
}
/** Defesa: desarme em pé / pressão (mesmo botão do passe). */
export function wantsTackle() {
  return wantsPass();
}
/** Defesa: carrinho (E, ; ou ◯). */
export function wantsSlide() {
  return kb('KeyE') || kb('Semicolon') || pad.b[PAD.slide];
}
/** Defesa: chamar segundo marcador (mesmo botão do passe em profundidade). */
export function wantsSecondPress() {
  return wantsThrough();
}

const ACTIONS = {
  pass: wantsPass,
  through: wantsThrough,
  shoot: wantsShoot,
  cross: wantsCross,
  slide: wantsSlide,
  switch: wantsSwitch,
};
const prev = {};
const pressedEdge = {};

/** Chamar uma vez por quadro, antes de ler as ações. */
export function beginInputFrame() {
  pollGamepad();
  for (const [name, fn] of Object.entries(ACTIONS)) {
    const down = fn();
    pressedEdge[name] = down && !prev[name];
    prev[name] = down;
  }
}

export function pressed(name) {
  return !!pressedEdge[name];
}

function legacyLatch(fn, key) {
  // Compatibilidade: consumo por borda para código antigo
  const down = fn();
  const was = legacyState[key];
  legacyState[key] = down;
  return down && !was;
}
const legacyState = {};

export function consumePass() { return legacyLatch(wantsPass, 'pass'); }
export function consumeShoot() { return legacyLatch(wantsShoot, 'shoot'); }
export function consumeCross() { return legacyLatch(wantsCross, 'cross'); }
export function consumeTackle() { return legacyLatch(wantsTackle, 'tackle'); }
export function consumeSlide() { return legacyLatch(wantsSlide, 'slide'); }
export function consumeSwitch() { return legacyLatch(wantsSwitch, 'switch'); }

export function resetLatches() {
  for (const k of Object.keys(legacyState)) legacyState[k] = false;
}
