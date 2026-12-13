/**
 * Efeitos sonoros sintetizados (Web Audio) — sem arquivos externos.
 * O contexto só inicia após o primeiro gesto do usuário (regra dos navegadores).
 */
let ctx = null;
let master = null;
let muted = false;
let crowdGain = null;
let noiseBuf = null;
let unlocked = false;

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.6;
  master.connect(ctx.destination);
  // buffer de ruído reutilizado
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  startCrowd();
  return ctx;
}

export function unlockAudio() {
  const c = ensure();
  if (!c) return;
  if (c.state === 'suspended') c.resume().catch(() => {});
  unlocked = true;
}

export function installAudioUnlock() {
  const h = () => unlockAudio();
  window.addEventListener('pointerdown', h, { passive: true });
  window.addEventListener('keydown', h);
  window.addEventListener('touchstart', h, { passive: true });
}

export function setMuted(v) {
  muted = !!v;
  if (master) master.gain.setTargetAtTime(muted ? 0 : 0.6, ctx.currentTime, 0.02);
  try {
    localStorage.setItem('futba11.muted', muted ? '1' : '0');
  } catch {
    /* ignore */
  }
  return muted;
}

export function toggleMute() {
  return setMuted(!muted);
}

export function isMuted() {
  return muted;
}

try {
  muted = localStorage.getItem('futba11.muted') === '1';
} catch {
  muted = false;
}

function ready() {
  return ctx && unlocked && !muted && ctx.state === 'running';
}

function noise({ dur = 0.2, freq = 1000, q = 1, gain = 0.5, type = 'bandpass', attack = 0.005 }) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ctx.createGain();
  const t = ctx.currentTime;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t);
  src.stop(t + dur + 0.05);
}

function tone({ freq = 440, end = null, dur = 0.2, type = 'sine', gain = 0.3 }) {
  const o = ctx.createOscillator();
  o.type = type;
  const t = ctx.currentTime;
  o.frequency.setValueAtTime(freq, t);
  if (end) o.frequency.exponentialRampToValueAtTime(end, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function startCrowd() {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = 520;
  f.Q.value = 0.6;
  crowdGain = ctx.createGain();
  crowdGain.gain.value = 0;
  src.connect(f).connect(crowdGain).connect(master);
  src.start();
}

/** Nível da torcida 0..1 (ambiente durante a partida). */
export function setCrowd(level) {
  if (!ctx || !crowdGain) return;
  crowdGain.gain.setTargetAtTime(Math.max(0, level) * 0.12, ctx.currentTime, 0.4);
}

export const sfx = {
  kick(power = 0.6) {
    if (!ready()) return;
    const p = Math.max(0.2, Math.min(1, power));
    tone({ freq: 150, end: 55, dur: 0.12 + p * 0.08, type: 'sine', gain: 0.35 + p * 0.35 });
    noise({ dur: 0.06 + p * 0.05, freq: 900, gain: 0.25 + p * 0.3 });
  },
  pass() {
    if (!ready()) return;
    tone({ freq: 120, end: 60, dur: 0.08, gain: 0.22 });
    noise({ dur: 0.05, freq: 1200, gain: 0.18 });
  },
  bounce() {
    if (!ready()) return;
    tone({ freq: 110, end: 60, dur: 0.07, gain: 0.12 });
  },
  post() {
    if (!ready()) return;
    tone({ freq: 620, end: 540, dur: 0.35, type: 'triangle', gain: 0.35 });
    noise({ dur: 0.08, freq: 2200, gain: 0.2 });
  },
  whistle(kind = 'short') {
    if (!ready()) return;
    const blows = kind === 'end' ? [0.25, 0.25, 0.8] : kind === 'long' ? [0.55] : [0.22];
    let delay = 0;
    for (const d of blows) {
      const start = ctx.currentTime + delay;
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.setValueAtTime(2300, start);
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 28;
      const lfoG = ctx.createGain();
      lfoG.gain.value = 120;
      lfo.connect(lfoG).connect(o.frequency);
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 2400;
      f.Q.value = 3;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(0.12, start + 0.02);
      g.gain.setValueAtTime(0.12, start + d - 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, start + d);
      o.connect(f).connect(g).connect(master);
      o.start(start);
      lfo.start(start);
      o.stop(start + d + 0.05);
      lfo.stop(start + d + 0.05);
      delay += d + 0.12;
    }
  },
  cheer(big = true) {
    if (!ready()) return;
    const dur = big ? 2.6 : 0.9;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(700, ctx.currentTime);
    f.frequency.linearRampToValueAtTime(1100, ctx.currentTime + 0.4);
    f.Q.value = 0.5;
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(big ? 0.55 : 0.25, t + 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(master);
    src.start(t);
    src.stop(t + dur + 0.1);
  },
  groan() {
    if (!ready()) return;
    tone({ freq: 260, end: 150, dur: 0.8, type: 'sawtooth', gain: 0.06 });
  },
  tackle() {
    if (!ready()) return;
    noise({ dur: 0.16, freq: 350, type: 'lowpass', gain: 0.45 });
  },
  ui() {
    if (!ready()) return;
    tone({ freq: 880, end: 1320, dur: 0.08, type: 'triangle', gain: 0.15 });
  },
};
