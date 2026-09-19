const keys = new Set();

export function initInput() {
  window.addEventListener('keydown', (e) => {
    keys.add(e.code);
    // Prevent page scroll on game keys
    if (
      ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Semicolon'].includes(
        e.code,
      ) ||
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

/** Attack: L = pass */
export function wantsPass() {
  return isDown('KeyL');
}

/** Attack: K = shoot (when with ball); Defense: K = standing tackle */
export function wantsShoot() {
  return isDown('KeyK');
}

export function wantsTackle() {
  return isDown('KeyK');
}

/** Attack: O = cross into the box */
export function wantsCross() {
  return isDown('KeyO');
}

/** Attack: P = sprint (hold) */
export function wantsSprint() {
  return isDown('KeyP');
}

/** Defense: ; = slide tackle (carrinho) */
export function wantsSlide() {
  return isDown('Semicolon');
}

/** Edge-trigger helpers for discrete actions */
let passLatch = false;
let shootLatch = false;
let crossLatch = false;
let tackleLatch = false;
let slideLatch = false;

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

export function consumeCross() {
  const down = wantsCross();
  if (down && !crossLatch) {
    crossLatch = true;
    return true;
  }
  if (!down) crossLatch = false;
  return false;
}

export function consumeTackle() {
  const down = wantsTackle();
  if (down && !tackleLatch) {
    tackleLatch = true;
    return true;
  }
  if (!down) tackleLatch = false;
  return false;
}

export function consumeSlide() {
  const down = wantsSlide();
  if (down && !slideLatch) {
    slideLatch = true;
    return true;
  }
  if (!down) slideLatch = false;
  return false;
}

export function resetLatches() {
  passLatch = false;
  shootLatch = false;
  crossLatch = false;
  tackleLatch = false;
  slideLatch = false;
}
