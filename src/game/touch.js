/**
 * On-screen touch controls for Modo Jogador (phones / tablets).
 * Virtual joystick → arrow keys; buttons → the same keys the keyboard uses.
 */
import { setVirtualKey, clearVirtualKeys } from './input.js';

const BUTTONS = [
  { label: 'PROF.', code: 'KeyS', cls: 'b-through' },
  { label: 'CRUZ.', code: 'KeyW', cls: 'b-cross' },
  { label: 'PASSE', code: 'KeyA', cls: 'b-pass' },
  { label: 'CHUTE', code: 'KeyD', cls: 'b-shoot' },
  { label: 'CORRE', code: 'ShiftLeft', cls: 'b-sprint' },
  { label: 'TROCA', code: 'KeyQ', cls: 'b-switch' },
  { label: 'CARR.', code: 'KeyE', cls: 'b-slide' },
  { label: 'DOMÍN.', code: 'KeyC', cls: 'b-close' },
];

export function isTouchDevice() {
  return (
    'ontouchstart' in window ||
    (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
  );
}

export function createTouchControls(stage) {
  const root = document.createElement('div');
  root.className = 'touch-controls';
  root.innerHTML = `
    <div class="tc-stick"><div class="tc-knob"></div></div>
    <div class="tc-buttons"></div>
    <button class="tc-menu" type="button">MENU</button>
    <button class="tc-sound" type="button">🔊</button>
  `;
  stage.appendChild(root);

  const stick = root.querySelector('.tc-stick');
  const knob = root.querySelector('.tc-knob');
  let stickId = null;

  function setDir(dx, dy) {
    const dead = 0.3;
    setVirtualKey('ArrowLeft', dx < -dead);
    setVirtualKey('ArrowRight', dx > dead);
    setVirtualKey('ArrowUp', dy < -dead);
    setVirtualKey('ArrowDown', dy > dead);
  }

  function stickMove(e) {
    const r = stick.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    let dx = (e.clientX - cx) / (r.width / 2);
    let dy = (e.clientY - cy) / (r.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      dx /= len;
      dy /= len;
    }
    knob.style.transform = `translate(${dx * 35}px, ${dy * 35}px)`;
    setDir(dx, dy);
  }

  stick.addEventListener('pointerdown', (e) => {
    stickId = e.pointerId;
    stick.setPointerCapture(e.pointerId);
    stickMove(e);
    e.preventDefault();
  });
  stick.addEventListener('pointermove', (e) => {
    if (e.pointerId === stickId) stickMove(e);
  });
  const stickEnd = (e) => {
    if (e.pointerId !== stickId) return;
    stickId = null;
    knob.style.transform = '';
    setDir(0, 0);
  };
  stick.addEventListener('pointerup', stickEnd);
  stick.addEventListener('pointercancel', stickEnd);

  const btnWrap = root.querySelector('.tc-buttons');
  for (const b of BUTTONS) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = `tc-btn ${b.cls}`;
    el.textContent = b.label;
    const down = (e) => {
      e.preventDefault();
      el.setPointerCapture?.(e.pointerId);
      setVirtualKey(b.code, true);
      el.classList.add('on');
    };
    const up = () => {
      setVirtualKey(b.code, false);
      el.classList.remove('on');
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', up);
    btnWrap.appendChild(el);
  }

  let onMenu = null;
  let onSound = null;
  const soundBtn = root.querySelector('.tc-sound');
  soundBtn.addEventListener('click', () => {
    if (onSound) soundBtn.textContent = onSound() ? '🔇' : '🔊';
  });
  root.querySelector('.tc-menu').addEventListener('click', () => onMenu && onMenu());

  return {
    show(v) {
      root.classList.toggle('visible', v);
      if (!v) clearVirtualKeys();
    },
    onMenu(fn) {
      onMenu = fn;
    },
    onSound(fn) {
      onSound = fn;
    },
    setMutedIcon(m) {
      soundBtn.textContent = m ? '🔇' : '🔊';
    },
  };
}
