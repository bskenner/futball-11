const keys = new Set();

export function initInput() {
  window.addEventListener('keydown', (e) => {
    keys.add(e.code);
    // Prevent page scroll on game keys
    if (
      ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code) ||
      e.code.startsWith('Key')
    ) {
      e.preventDefault();
    }
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
  });
  window.addEventListener('blur', () => keys.clear());
}

export function isDown(code) {
  return keys.has(code);
}

export function moveVector() {
  let x = 0;
  let y = 0;
  if (isDown('KeyW') || isDown('ArrowUp')) y -= 1;
  if (isDown('KeyS') || isDown('ArrowDown')) y += 1;
  if (isDown('KeyA') || isDown('ArrowLeft')) x -= 1;
  if (isDown('KeyD') || isDown('ArrowRight')) x += 1;
  if (x !== 0 || y !== 0) {
    const len = Math.hypot(x, y);
    x /= len;
    y /= len;
  }
  return { x, y };
}

export function wantsPass() {
  return isDown('Space') || isDown('KeyJ');
}

export function wantsShoot() {
  return isDown('ShiftLeft') || isDown('ShiftRight') || isDown('KeyK');
}

export function wantsSprint() {
  return isDown('KeyL');
}

/** Edge-trigger helpers for discrete actions */
let passLatch = false;
let shootLatch = false;
let throughLatch = false;

export function consumePass() {
  const down = wantsPass();
  if (down && !passLatch) {
    passLatch = true;
    return true;
  }
  if (!down) passLatch = false;
  return false;
}

export function consumeShoot() {
  const down = wantsShoot();
  if (down && !shootLatch) {
    shootLatch = true;
    return true;
  }
  if (!down) shootLatch = false;
  return false;
}

export function consumeThrough() {
  // Through-ball: L while not holding sprint alone — use L on press when also not moving sprint-only
  // Spec: L = sprint OR through-ball. Sprint while held; through on press if combined with pass intent is awkward.
  // Simpler: L held = sprint; L press alone with ball = through-ball toward goal.
  const down = isDown('KeyL');
  if (down && !throughLatch) {
    throughLatch = true;
    return true;
  }
  if (!down) throughLatch = false;
  return false;
}

export function resetLatches() {
  passLatch = false;
  shootLatch = false;
  throughLatch = false;
}
