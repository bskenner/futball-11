/**
 * Futball 11 — Three.js / WebGL match renderer.
 * Gameplay stays in match.js (2D pitch coords); this syncs visuals each frame.
 * Visual target: classic Winning Eleven 2002 daylight tele look (bright, readable).
 */
import * as THREE from 'three';
import { PITCH } from './match.js';

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

function hexToInt(hex) {
  const n = (hex || '#888888').replace('#', '');
  return parseInt(n.length === 6 ? n : '888888', 16);
}

function luminance(hex) {
  const n = (hex || '#888').replace('#', '');
  if (n.length !== 6) return 0.5;
  const r = parseInt(n.slice(0, 2), 16) / 255;
  const g = parseInt(n.slice(2, 4), 16) / 255;
  const b = parseInt(n.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function kitFor(team, isGK) {
  if (isGK) {
    return {
      shirt: '#e67e22',
      secondary: '#1a2330',
      shorts: '#1a2330',
      socks: '#f0f0f0',
      skin: '#d4a574',
      isGK: true,
    };
  }
  const shirt = team.primary;
  const secondary = team.secondary || '#eef1f4';
  const shorts =
    luminance(secondary) > 0.55
      ? secondary
      : luminance(shirt) > 0.55
        ? '#1a1a28'
        : '#eef1f4';
  return { shirt, secondary, shorts, socks: shirt, skin: '#d4a574', isGK: false };
}

/** Classic WE2002 mow bands — earthy, more bands + lengthwise grit */
function makeGrassTexture() {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  const stripes = 22;
  const light = [82, 168, 98];
  const dark = [62, 132, 78];
  for (let i = 0; i < stripes; i++) {
    const t = i / stripes;
    const base = i % 2 === 0 ? light : dark;
    // subtle lengthwise green shift (not neon)
    const shift = Math.sin(t * Math.PI * 3) * 6;
    g.fillStyle = `rgb(${Math.round(base[0] + shift)},${Math.round(base[1] + shift * 0.6)},${Math.round(base[2])})`;
    g.fillRect((i / stripes) * size, 0, size / stripes + 2, size);
  }
  // Soft cross-field wash (classic pitch wear)
  const grad = g.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, 'rgba(255,255,255,0.04)');
  grad.addColorStop(0.5, 'rgba(0,0,0,0.03)');
  grad.addColorStop(1, 'rgba(255,255,255,0.035)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);

  const img = g.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = ((Math.random() * 22) | 0) - 11;
    d[i] = clamp(d[i] + n * 0.3, 45, 120);
    d[i + 1] = clamp(d[i + 1] + n, 95, 185);
    d[i + 2] = clamp(d[i + 2] + n * 0.25, 40, 100);
  }
  g.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePitchLinesTexture() {
  const w = 1024;
  const h = Math.round((1024 * PITCH.h) / PITCH.w);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  g.clearRect(0, 0, w, h);
  const sx = w / PITCH.w;
  const sy = h / PITCH.h;
  g.strokeStyle = 'rgba(255,255,255,0.96)';
  g.lineWidth = 2.6;
  g.strokeRect(1.5, 1.5, w - 3, h - 3);
  g.beginPath();
  g.moveTo(w / 2, 0);
  g.lineTo(w / 2, h);
  g.stroke();
  g.beginPath();
  g.arc(w / 2, h / 2, 91.5 * sx, 0, Math.PI * 2);
  g.stroke();
  const boxY = ((PITCH.h - PITCH.boxH) / 2) * sy;
  g.strokeRect(0, boxY, PITCH.boxW * sx, PITCH.boxH * sy);
  g.strokeRect(w - PITCH.boxW * sx, boxY, PITCH.boxW * sx, PITCH.boxH * sy);
  const sixY = ((PITCH.h - PITCH.sixH) / 2) * sy;
  g.strokeRect(0, sixY, PITCH.sixW * sx, PITCH.sixH * sy);
  g.strokeRect(w - PITCH.sixW * sx, sixY, PITCH.sixW * sx, PITCH.sixH * sy);
  // Penalty arcs (partial)
  g.beginPath();
  g.arc(PITCH.boxW * sx, h / 2, 91.5 * sx, -Math.PI / 2.4, Math.PI / 2.4);
  g.stroke();
  g.beginPath();
  g.arc(w - PITCH.boxW * sx, h / 2, 91.5 * sx, Math.PI - Math.PI / 2.4, Math.PI + Math.PI / 2.4);
  g.stroke();
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(w / 2, h / 2, 3.2, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(110 * sx, h / 2, 2.6, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(w - 110 * sx, h / 2, 2.6, 0, Math.PI * 2);
  g.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Seat bands + crowd speckles for stand faces */
function makeCrowdTexture(w = 512, h = 256) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  const bands = ['#3a4552', '#445260', '#3e4a58', '#4a5664', '#36424e'];
  const rows = 10;
  for (let r = 0; r < rows; r++) {
    g.fillStyle = bands[r % bands.length];
    g.fillRect(0, (r / rows) * h, w, h / rows + 1);
  }
  // Crowd speckles — fictional kit colors only
  const dots = [
    '#c45c48', '#2a6aad', '#e8e8e8', '#d4a020', '#2d8a5a',
    '#6b3a8a', '#1a1a1e', '#e07040', '#4a90c8', '#f0f0f0',
  ];
  for (let i = 0; i < 2800; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h;
    const s = 1.2 + Math.random() * 2.4;
    g.fillStyle = dots[(Math.random() * dots.length) | 0];
    g.globalAlpha = 0.55 + Math.random() * 0.4;
    g.fillRect(x, y, s, s * 1.35);
  }
  g.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

function makeSkyTexture() {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#9eb0c4'); // zenith pale
  grad.addColorStop(0.45, '#8a9aab');
  grad.addColorStop(0.75, '#7a8a9a');
  grad.addColorStop(1, '#6e7e8e'); // horizon grey-blue
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  return tex;
}

/** Classic stitched panel ball (generic black/white — not licensed) */
function makeBallTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = '#f2f2f0';
  g.fillRect(0, 0, size, size);
  g.fillStyle = '#1a1a1e';
  // Panel-ish blobs arranged for sphere mapping
  const panels = [
    [0.5, 0.18, 0.12],
    [0.22, 0.38, 0.1],
    [0.78, 0.38, 0.1],
    [0.35, 0.62, 0.11],
    [0.65, 0.62, 0.11],
    [0.5, 0.88, 0.1],
    [0.08, 0.72, 0.08],
    [0.92, 0.72, 0.08],
  ];
  for (const [u, v, r] of panels) {
    g.beginPath();
    g.ellipse(u * size, v * size, r * size, r * size * 0.85, 0, 0, Math.PI * 2);
    g.fill();
  }
  // stitch lines
  g.strokeStyle = 'rgba(40,40,48,0.35)';
  g.lineWidth = 1.5;
  for (let i = 0; i < 6; i++) {
    g.beginPath();
    g.arc(size / 2, size / 2, 40 + i * 18, i * 0.4, i * 0.4 + 2.2);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeNetTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  g.clearRect(0, 0, size, size);
  g.strokeStyle = 'rgba(220,228,236,0.85)';
  g.lineWidth = 1.4;
  const step = 14;
  for (let x = 0; x <= size; x += step) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, size);
    g.stroke();
  }
  for (let y = 0; y <= size; y += step) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(size, y);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 2.2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createStadium(scene) {
  const concrete = new THREE.MeshLambertMaterial({ color: 0x6a7380 });
  const apronMat = new THREE.MeshLambertMaterial({ color: 0x4e5864 });
  const crowdTex = makeCrowdTexture();
  const crowdMat = new THREE.MeshLambertMaterial({ map: crowdTex });
  const railMat = new THREE.MeshLambertMaterial({ color: 0x9aa8b4 });

  // Floor beyond pitch
  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(PITCH.w + 320, PITCH.h + 260),
    apronMat,
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(PITCH.w / 2, -0.5, PITCH.h / 2);
  scene.add(apron);

  /** Tiered stand: base + crowd face + roof lip */
  function addStand({ cx, cy, cz, w, d, tiers, faceRotY = 0 }) {
    const group = new THREE.Group();
    const tierH = 7.5;
    const tierD = d / tiers;
    for (let t = 0; t < tiers; t++) {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(w, tierH, tierD * 0.92),
        concrete,
      );
      box.position.set(0, tierH * 0.5 + t * (tierH * 0.72), -t * tierD * 0.85);
      group.add(box);
    }
    // Crowd face (front of stand)
    const faceH = tiers * tierH * 0.85;
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(w * 0.98, faceH),
      crowdMat.clone(),
    );
    face.position.set(0, faceH * 0.42, tierD * 0.35);
    group.add(face);
    // Roof lip
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(w * 1.02, 2.2, d * 0.55),
      railMat,
    );
    roof.position.set(0, tiers * tierH * 0.78 + 4, -d * 0.25);
    group.add(roof);

    group.position.set(cx, cy, cz);
    group.rotation.y = faceRotY;
    scene.add(group);
  }

  // Far sideline stand (camera looks toward this)
  addStand({
    cx: PITCH.w / 2,
    cy: 0,
    cz: -48,
    w: PITCH.w + 180,
    d: 55,
    tiers: 5,
  });
  // Near stand (behind camera — lower)
  addStand({
    cx: PITCH.w / 2,
    cy: 0,
    cz: PITCH.h + 52,
    w: PITCH.w + 180,
    d: 42,
    tiers: 3,
    faceRotY: Math.PI,
  });
  // Ends
  addStand({
    cx: -58,
    cy: 0,
    cz: PITCH.h / 2,
    w: PITCH.h + 100,
    d: 48,
    tiers: 4,
    faceRotY: Math.PI / 2,
  });
  addStand({
    cx: PITCH.w + 58,
    cy: 0,
    cz: PITCH.h / 2,
    w: PITCH.h + 100,
    d: 48,
    tiers: 4,
    faceRotY: -Math.PI / 2,
  });

  // Advertising boards along touchlines (solid brand-free panels)
  const adColors = [0x1a4a8a, 0xc45c20, 0x2a7a4a, 0x8a2030, 0x3a3a48, 0xd0a020, 0x2060a0, 0x5a2a7a];
  function addAdRun(z, facingNear) {
    const boardH = 8;
    const boardD = 1.6;
    const segW = 70;
    const count = Math.floor((PITCH.w - 40) / segW);
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshLambertMaterial({ color: adColors[i % adColors.length] });
      const board = new THREE.Mesh(new THREE.BoxGeometry(segW - 3, boardH, boardD), mat);
      const x = 30 + i * segW + segW / 2;
      board.position.set(x, boardH / 2, z);
      scene.add(board);
      // Top rail
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(segW - 3, 0.6, 0.5),
        railMat,
      );
      rail.position.set(x, boardH + 0.3, z + (facingNear ? 0.4 : -0.4));
      scene.add(rail);
    }
  }
  addAdRun(-6, false);
  addAdRun(PITCH.h + 6, true);

  // End-line boards (shorter)
  function addEndAds(x, dir) {
    const segW = 55;
    const count = Math.floor((PITCH.h - 60) / segW);
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshLambertMaterial({ color: adColors[(i + 3) % adColors.length] });
      const board = new THREE.Mesh(new THREE.BoxGeometry(1.6, 8, segW - 3), mat);
      const z = 40 + i * segW + segW / 2;
      board.position.set(x, 4, z);
      scene.add(board);
    }
  }
  addEndAds(-8, -1);
  addEndAds(PITCH.w + 8, 1);

  // Corner floodlight towers
  const poleMat = new THREE.MeshLambertMaterial({ color: 0x9aa8b4 });
  const lampMat = new THREE.MeshLambertMaterial({ color: 0xe8eef6 });
  const lampGlow = new THREE.MeshBasicMaterial({ color: 0xf5f8fc });
  for (const [lx, lz] of [
    [55, -28],
    [PITCH.w - 55, -28],
    [55, PITCH.h + 28],
    [PITCH.w - 55, PITCH.h + 28],
  ]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.0, 78, 6), poleMat);
    pole.position.set(lx, 39, lz);
    scene.add(pole);
    // Cross-arm
    const arm = new THREE.Mesh(new THREE.BoxGeometry(22, 2.2, 5), poleMat);
    arm.position.set(lx, 76, lz);
    scene.add(arm);
    for (const ox of [-7, 0, 7]) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(5.5, 3.2, 4), lampMat);
      lamp.position.set(lx + ox, 74.5, lz);
      scene.add(lamp);
      const glow = new THREE.Mesh(new THREE.BoxGeometry(4.5, 1.2, 3.2), lampGlow);
      glow.position.set(lx + ox, 73.2, lz);
      scene.add(glow);
    }
  }
}

function createGoal(scene, goalX, dir) {
  const white = new THREE.MeshLambertMaterial({ color: 0xf0f4f8 });
  const postR = 0.85;
  const gy0 = PITCH.h / 2 - PITCH.goalW / 2;
  const gy1 = PITCH.h / 2 + PITCH.goalW / 2;
  const height = 30;
  const depth = PITCH.goalD;

  const mkPost = (x, z) => {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(postR, postR, height, 8), white);
    p.position.set(x, height / 2, z);
    scene.add(p);
  };
  mkPost(goalX, gy0);
  mkPost(goalX, gy1);

  const cross = new THREE.Mesh(
    new THREE.CylinderGeometry(postR, postR, PITCH.goalW, 8),
    white,
  );
  cross.rotation.x = Math.PI / 2;
  cross.position.set(goalX, height, PITCH.h / 2);
  scene.add(cross);

  // Back posts + top back bar (goal depth cage)
  const backX = goalX + dir * depth;
  mkPost(backX, gy0);
  mkPost(backX, gy1);
  const backCross = new THREE.Mesh(
    new THREE.CylinderGeometry(postR * 0.85, postR * 0.85, PITCH.goalW, 8),
    white,
  );
  backCross.rotation.x = Math.PI / 2;
  backCross.position.set(backX, height, PITCH.h / 2);
  scene.add(backCross);
  // Depth rails top
  for (const z of [gy0, gy1]) {
    const rail = new THREE.Mesh(
      new THREE.CylinderGeometry(postR * 0.7, postR * 0.7, depth, 6),
      white,
    );
    rail.rotation.z = Math.PI / 2;
    rail.position.set(goalX + dir * depth * 0.5, height, z);
    scene.add(rail);
  }

  // Visible net grid (not flat translucent slab)
  const netTex = makeNetTexture();
  const netMat = new THREE.MeshBasicMaterial({
    map: netTex,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  // Back net
  const backNet = new THREE.Mesh(
    new THREE.PlaneGeometry(PITCH.goalW, height),
    netMat,
  );
  backNet.position.set(backX, height / 2, PITCH.h / 2);
  backNet.rotation.y = Math.PI / 2;
  scene.add(backNet);
  // Side nets
  for (const z of [gy0, gy1]) {
    const side = new THREE.Mesh(
      new THREE.PlaneGeometry(depth, height),
      netMat.clone(),
    );
    side.position.set(goalX + dir * depth * 0.5, height / 2, z);
    scene.add(side);
  }
  // Top net
  const topNet = new THREE.Mesh(
    new THREE.PlaneGeometry(depth, PITCH.goalW),
    netMat.clone(),
  );
  topNet.rotation.x = Math.PI / 2;
  topNet.rotation.z = Math.PI / 2;
  topNet.position.set(goalX + dir * depth * 0.5, height, PITCH.h / 2);
  scene.add(topNet);
}

/**
 * Shared low-poly human geometries — rich WE2002 footballer silhouette.
 */
const geo = {
  // Athletic inverted-triangle torso
  chest: new THREE.CylinderGeometry(2.95, 2.05, 4.35, 12),
  chestBulge: new THREE.SphereGeometry(1.6, 10, 8),
  lats: new THREE.SphereGeometry(1.2, 8, 6),
  waist: new THREE.CylinderGeometry(1.7, 2.0, 1.4, 12),
  hips: new THREE.SphereGeometry(1.6, 10, 8),
  shoulderPad: new THREE.SphereGeometry(1.45, 8, 6),
  deltoid: new THREE.SphereGeometry(1.15, 8, 6),
  neck: new THREE.CylinderGeometry(0.72, 0.92, 1.45, 10),
  collarRing: new THREE.TorusGeometry(1.0, 0.22, 6, 14),
  sleeveShort: new THREE.CylinderGeometry(1.1, 0.95, 2.0, 8),
  sleeveLong: new THREE.CylinderGeometry(1.05, 0.82, 4.6, 8),
  sleeveCuff: new THREE.CylinderGeometry(0.98, 0.95, 0.45, 8),
  shirtHem: new THREE.CylinderGeometry(2.2, 2.45, 1.2, 12),
  shorts: new THREE.CylinderGeometry(2.2, 2.55, 3.0, 12),
  shortsStripe: new THREE.BoxGeometry(0.35, 2.6, 0.15),
  // Head / face structure
  cranium: new THREE.SphereGeometry(1.58, 14, 12),
  jaw: new THREE.SphereGeometry(1.18, 12, 10),
  cheekbone: new THREE.SphereGeometry(0.5, 8, 6),
  browRidge: new THREE.BoxGeometry(2.2, 0.35, 0.7),
  eyeSocket: new THREE.SphereGeometry(0.42, 8, 6),
  ear: new THREE.SphereGeometry(0.36, 7, 6),
  eyeWhite: new THREE.SphereGeometry(0.22, 7, 6),
  pupil: new THREE.SphereGeometry(0.12, 6, 5),
  nose: new THREE.ConeGeometry(0.22, 0.5, 6),
  mouthPlane: new THREE.BoxGeometry(0.62, 0.18, 0.22),
  lip: new THREE.BoxGeometry(0.5, 0.08, 0.12),
  // Hair volumes
  hairCap: new THREE.SphereGeometry(1.7, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.65),
  hairDome: new THREE.SphereGeometry(1.95, 12, 10),
  hairSide: new THREE.SphereGeometry(0.65, 7, 6),
  hairFringe: new THREE.BoxGeometry(2.5, 0.65, 0.85),
  hairPart: new THREE.SphereGeometry(0.9, 8, 6),
  hairBun: new THREE.SphereGeometry(0.55, 8, 6),
  // Limbs
  thigh: new THREE.CapsuleGeometry(1.2, 3.15, 4, 8),
  knee: new THREE.SphereGeometry(0.75, 8, 6),
  shin: new THREE.CapsuleGeometry(0.76, 3.05, 4, 8),
  calf: new THREE.SphereGeometry(0.88, 8, 6),
  armUpper: new THREE.CapsuleGeometry(0.74, 2.5, 4, 7),
  elbow: new THREE.SphereGeometry(0.55, 7, 6),
  armLower: new THREE.CapsuleGeometry(0.6, 2.3, 4, 7),
  // Mitten hand: palm + fingers
  handPalm: new THREE.SphereGeometry(0.62, 7, 6),
  handFinger: new THREE.CapsuleGeometry(0.22, 0.55, 3, 5),
  handThumb: new THREE.CapsuleGeometry(0.18, 0.4, 3, 5),
  // Boots
  bootSole: new THREE.BoxGeometry(1.8, 0.55, 3.5),
  bootStud: new THREE.CylinderGeometry(0.12, 0.16, 0.28, 5),
  bootUpper: new THREE.BoxGeometry(1.55, 1.05, 2.5),
  bootToe: new THREE.SphereGeometry(0.78, 8, 6),
  bootAnkle: new THREE.CylinderGeometry(0.82, 0.95, 1.05, 8),
  bootTongue: new THREE.BoxGeometry(0.85, 0.9, 0.2),
  bootLace: new THREE.BoxGeometry(0.7, 0.08, 0.12),
  sockCuff: new THREE.CylinderGeometry(0.98, 0.9, 0.55, 8),
  heel: new THREE.SphereGeometry(0.55, 6, 5),
};

const SKIN_TONES = [0xd4a574, 0xc68642, 0xe0b089, 0x8d5524, 0xf1c27d, 0xb57845, 0xc9a07a, 0xae6c3a];
const HAIR_TONES = [0x1a120c, 0x2a1e16, 0x3b2a1a, 0x4a3020, 0x1c1c1c, 0x5c4030, 0x6b4423, 0x0d0d0d];

/** Shared non-kit materials (one set for all players) */
const sharedMats = {
  eyeWhite: new THREE.MeshLambertMaterial({ color: 0xf5f5f0 }),
  pupil: new THREE.MeshLambertMaterial({ color: 0x1a1208 }),
  lip: new THREE.MeshLambertMaterial({ color: 0xa06060 }),
  socket: new THREE.MeshLambertMaterial({ color: 0xb08a68 }),
  bootBlack: new THREE.MeshLambertMaterial({ color: 0x0e0e12 }),
  bootGk: new THREE.MeshLambertMaterial({ color: 0x1a3a6a }),
  bootSole: new THREE.MeshLambertMaterial({ color: 0x222228 }),
  lace: new THREE.MeshLambertMaterial({ color: 0xe8e8e8 }),
  tongue: new THREE.MeshLambertMaterial({ color: 0x1a1a20 }),
};

const skinMatCache = new Map();
const hairMatCache = new Map();
const kitTexCache = new Map();

function hashId(id) {
  let h = 0;
  const s = String(id || '');
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function contrastInk(hex) {
  return luminance(hex) > 0.52 ? '#1a1a28' : '#f4f6f8';
}

function getSkinMat(hex) {
  let m = skinMatCache.get(hex);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color: hex });
    skinMatCache.set(hex, m);
  }
  return m;
}

function getHairMat(hex) {
  let m = hairMatCache.get(hex);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color: hex });
    hairMatCache.set(hex, m);
  }
  return m;
}

function canvasTex(draw, w = 128, h = 128) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

/** Procedural kit textures — collar, cuffs, stripes from team colors */
function getKitMaterials(kits, pattern) {
  const key = `${kits.shirt}|${kits.secondary}|${kits.shorts}|${kits.socks}|${kits.isGK}|${pattern}`;
  let cached = kitTexCache.get(key);
  if (cached) return cached;

  const primary = kits.shirt;
  const secondary = kits.secondary || '#ffffff';
  const ink = contrastInk(primary);

  const shirtTex = canvasTex((g, w, h) => {
    g.fillStyle = primary;
    g.fillRect(0, 0, w, h);
    // Chest secondary band / panel
    if (pattern === 0) {
      g.fillStyle = secondary;
      g.globalAlpha = 0.92;
      g.fillRect(0, h * 0.28, w, h * 0.18);
      g.globalAlpha = 1;
    } else if (pattern === 1) {
      // Vertical side stripes
      g.fillStyle = secondary;
      g.fillRect(0, 0, w * 0.12, h);
      g.fillRect(w * 0.88, 0, w * 0.12, h);
    } else if (pattern === 2) {
      // Thin chest hoops
      g.fillStyle = secondary;
      for (let i = 0; i < 3; i++) {
        g.fillRect(0, h * (0.32 + i * 0.1), w, h * 0.04);
      }
    } else {
      // Shoulder yoke
      g.fillStyle = secondary;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(w, 0);
      g.lineTo(w, h * 0.22);
      g.lineTo(w * 0.5, h * 0.32);
      g.lineTo(0, h * 0.22);
      g.closePath();
      g.fill();
    }
    // Round / V collar hint at top
    g.fillStyle = secondary;
    if (pattern % 2 === 0) {
      // V neck
      g.beginPath();
      g.moveTo(w * 0.35, 0);
      g.lineTo(w * 0.5, h * 0.14);
      g.lineTo(w * 0.65, 0);
      g.closePath();
      g.fill();
      g.fillStyle = primary;
      g.beginPath();
      g.moveTo(w * 0.4, 0);
      g.lineTo(w * 0.5, h * 0.09);
      g.lineTo(w * 0.6, 0);
      g.closePath();
      g.fill();
    } else {
      g.fillRect(w * 0.28, 0, w * 0.44, h * 0.08);
    }
    // Sleeve cuff bands (sides of UV)
    g.fillStyle = secondary;
    g.fillRect(0, h * 0.82, w, h * 0.06);
    g.fillStyle = ink;
    g.globalAlpha = 0.15;
    g.fillRect(0, h * 0.5, w, h * 0.02);
    g.globalAlpha = 1;
    if (kits.isGK) {
      g.fillStyle = secondary;
      g.globalAlpha = 0.35;
      for (let y = 0; y < h; y += 10) g.fillRect(0, y, w, 3);
      g.globalAlpha = 1;
    }
  }, 128, 160);

  const shortsTex = canvasTex((g, w, h) => {
    g.fillStyle = kits.shorts;
    g.fillRect(0, 0, w, h);
    g.fillStyle = secondary;
    g.fillRect(0, 0, w, h * 0.12); // waistband
    g.fillRect(w * 0.46, 0, w * 0.08, h); // side stripe
    // Drawstring hint
    g.fillStyle = ink;
    g.fillRect(w * 0.42, h * 0.04, w * 0.16, 3);
    g.beginPath();
    g.arc(w * 0.5, h * 0.1, 3, 0, Math.PI * 2);
    g.fill();
  }, 96, 96);

  const sockTex = canvasTex((g, w, h) => {
    g.fillStyle = kits.socks;
    g.fillRect(0, 0, w, h);
    g.fillStyle = secondary;
    g.fillRect(0, h * 0.15, w, h * 0.08);
    g.fillRect(0, h * 0.35, w, h * 0.08);
    g.fillStyle = kits.isGK ? '#1a2330' : secondary;
    g.fillRect(0, h * 0.72, w, h * 0.12); // cuff band
  }, 64, 128);

  cached = {
    shirt: new THREE.MeshLambertMaterial({ map: shirtTex, color: 0xffffff }),
    shorts: new THREE.MeshLambertMaterial({ map: shortsTex, color: 0xffffff }),
    socks: new THREE.MeshLambertMaterial({ map: sockTex, color: 0xffffff }),
    trim: new THREE.MeshLambertMaterial({ color: hexToInt(secondary) }),
  };
  kitTexCache.set(key, cached);
  return cached;
}

function makeBackNumber(number, inkHex) {
  const nc = document.createElement('canvas');
  nc.width = 96;
  nc.height = 96;
  const ng = nc.getContext('2d');
  ng.clearRect(0, 0, 96, 96);
  // Soft plate behind number for readability
  ng.fillStyle = 'rgba(0,0,0,0.12)';
  ng.fillRect(22, 14, 52, 68);
  ng.fillStyle = inkHex;
  ng.font = 'bold 64px Arial, sans-serif';
  ng.textAlign = 'center';
  ng.textBaseline = 'middle';
  ng.fillText(String(number || 1), 48, 52);
  const ntex = new THREE.CanvasTexture(nc);
  ntex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map: ntex, transparent: true, depthWrite: false });
}

/** Flat WE2002-style blue triangle marker */
function makeControlMarker() {
  const group = new THREE.Group();
  const tri = new THREE.Mesh(
    new THREE.ConeGeometry(3.2, 4.8, 3),
    new THREE.MeshBasicMaterial({ color: 0x3ec8ff, transparent: true, opacity: 0.9 }),
  );
  tri.rotation.z = Math.PI;
  group.add(tri);
  const glow = new THREE.Mesh(
    new THREE.ConeGeometry(3.7, 5.2, 3),
    new THREE.MeshBasicMaterial({
      color: 0x80e8ff,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
    }),
  );
  glow.rotation.z = Math.PI;
  glow.position.y = 0.12;
  group.add(glow);
  group.visible = false;
  return group;
}

function applyHairStyle(headGroup, style, hairMat) {
  // 0 crew, 1 side part, 2 bald/fringe, 3 short afro dome, 4 longish fringe
  if (style === 2) {
    const cap = new THREE.Mesh(geo.hairCap, hairMat);
    cap.position.y = 0.48;
    cap.scale.set(0.88, 0.55, 0.9);
    headGroup.add(cap);
    const fringe = new THREE.Mesh(geo.hairFringe, hairMat);
    fringe.position.set(0, 0.5, 1.1);
    fringe.rotation.x = -0.3;
    fringe.scale.set(0.75, 0.55, 0.7);
    headGroup.add(fringe);
    return;
  }
  if (style === 3) {
    const dome = new THREE.Mesh(geo.hairDome, hairMat);
    dome.position.y = 0.55;
    dome.scale.set(1.05, 0.95, 1.05);
    headGroup.add(dome);
    return;
  }
  if (style === 4) {
    const cap = new THREE.Mesh(geo.hairCap, hairMat);
    cap.position.y = 0.25;
    headGroup.add(cap);
    const fringe = new THREE.Mesh(geo.hairFringe, hairMat);
    fringe.position.set(0, 0.55, 1.25);
    fringe.rotation.x = -0.55;
    fringe.scale.set(1.05, 1.1, 1.0);
    headGroup.add(fringe);
    for (const side of [-1, 1]) {
      const sideH = new THREE.Mesh(geo.hairSide, hairMat);
      sideH.position.set(side * 1.35, -0.35, 0.1);
      sideH.scale.set(0.9, 1.4, 1.0);
      headGroup.add(sideH);
    }
    return;
  }
  if (style === 1) {
    const cap = new THREE.Mesh(geo.hairCap, hairMat);
    cap.position.y = 0.28;
    headGroup.add(cap);
    const thick = new THREE.Mesh(geo.hairPart, hairMat);
    thick.position.set(1.15, 0.05, 0.15);
    thick.scale.set(1.15, 1.3, 1.2);
    headGroup.add(thick);
    const thin = new THREE.Mesh(geo.hairSide, hairMat);
    thin.position.set(-1.25, -0.05, 0);
    thin.scale.set(0.65, 0.9, 0.75);
    headGroup.add(thin);
    const fringe = new THREE.Mesh(geo.hairFringe, hairMat);
    fringe.position.set(0.2, 0.68, 1.18);
    fringe.rotation.x = -0.4;
    fringe.scale.set(0.85, 0.6, 0.7);
    headGroup.add(fringe);
    return;
  }
  // Crew cut
  const cap = new THREE.Mesh(geo.hairCap, hairMat);
  cap.position.y = 0.32;
  cap.scale.set(1.0, 0.85, 1.0);
  headGroup.add(cap);
  for (const side of [-1, 1]) {
    const sideHair = new THREE.Mesh(geo.hairSide, hairMat);
    sideHair.position.set(side * 1.25, -0.15, -0.05);
    sideHair.scale.set(0.7, 0.9, 0.75);
    headGroup.add(sideHair);
  }
}

function makeMittenHand(skinMat) {
  const hand = new THREE.Group();
  const palm = new THREE.Mesh(geo.handPalm, skinMat);
  palm.scale.set(1.05, 0.85, 1.2);
  hand.add(palm);
  for (let i = -1; i <= 1; i++) {
    const f = new THREE.Mesh(geo.handFinger, skinMat);
    f.position.set(i * 0.32, -0.55, 0.25);
    f.rotation.x = 0.35;
    hand.add(f);
  }
  const thumb = new THREE.Mesh(geo.handThumb, skinMat);
  thumb.position.set(0.55, -0.15, 0.15);
  thumb.rotation.z = -0.7;
  thumb.rotation.x = 0.4;
  hand.add(thumb);
  return hand;
}

function createPlayerMesh(player) {
  const kits = kitFor(player.team, player.isGK);
  const hid = hashId(player.id);
  const skinHex = SKIN_TONES[hid % SKIN_TONES.length];
  const hairHex = HAIR_TONES[(hid >> 3) % HAIR_TONES.length];
  const hairStyle = (hid >> 5) % 5;
  const pattern = (hid >> 8) % 4;
  const noseScale = 0.85 + ((hid >> 2) % 5) * 0.08;
  const browHeavy = ((hid >> 6) % 3) === 0;

  const kitMats = getKitMaterials(kits, pattern);
  const shirtMat = kitMats.shirt;
  const shortsMat = kitMats.shorts;
  const sockMat = kitMats.socks;
  const trimMat = kitMats.trim;
  const skinMat = getSkinMat(skinHex);
  const hairMat = getHairMat(hairHex);
  const bootMat = kits.isGK ? sharedMats.bootGk : sharedMats.bootBlack;
  // Slightly darker sockets from skin
  const socketMat = new THREE.MeshLambertMaterial({
    color: new THREE.Color(skinHex).multiplyScalar(0.72),
  });

  const root = new THREE.Group();
  root.name = player.id;

  // ——— Body core (torso leans in sync) ———
  const body = new THREE.Group();
  root.add(body);

  const torsoGroup = new THREE.Group();
  torsoGroup.position.y = 10.35;
  body.add(torsoGroup);

  const chest = new THREE.Mesh(geo.chest, shirtMat);
  chest.position.y = 1.2;
  chest.scale.set(1.08, 1, 0.88);
  torsoGroup.add(chest);

  const bulge = new THREE.Mesh(geo.chestBulge, shirtMat);
  bulge.position.set(0, 1.4, 1.0);
  bulge.scale.set(1.4, 1.05, 0.5);
  torsoGroup.add(bulge);

  for (const side of [-1, 1]) {
    const lat = new THREE.Mesh(geo.lats, shirtMat);
    lat.position.set(side * 2.0, 1.6, -0.35);
    lat.scale.set(0.85, 1.3, 0.7);
    torsoGroup.add(lat);
  }

  const waist = new THREE.Mesh(geo.waist, shirtMat);
  waist.position.y = -1.5;
  waist.scale.set(1.0, 1, 0.88);
  torsoGroup.add(waist);

  const hem = new THREE.Mesh(geo.shirtHem, shirtMat);
  hem.position.y = -2.55;
  torsoGroup.add(hem);

  for (const side of [-1, 1]) {
    const sh = new THREE.Mesh(geo.shoulderPad, shirtMat);
    sh.position.set(side * 2.7, 2.9, 0);
    torsoGroup.add(sh);
    const del = new THREE.Mesh(geo.deltoid, shirtMat);
    del.position.set(side * 2.9, 2.35, 0.15);
    del.scale.set(0.9, 0.85, 0.95);
    torsoGroup.add(del);
  }

  const collar = new THREE.Mesh(geo.collarRing, trimMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 3.35;
  torsoGroup.add(collar);

  const neck = new THREE.Mesh(geo.neck, skinMat);
  neck.position.y = 4.2;
  torsoGroup.add(neck);

  // Hips + shorts
  const hipsGroup = new THREE.Group();
  hipsGroup.position.y = 7.15;
  body.add(hipsGroup);
  for (const side of [-1, 1]) {
    const hip = new THREE.Mesh(geo.hips, shortsMat);
    hip.position.set(side * 1.2, 0.1, 0);
    hip.scale.set(0.95, 0.85, 0.9);
    hipsGroup.add(hip);
    const stripe = new THREE.Mesh(geo.shortsStripe, trimMat);
    stripe.position.set(side * 2.15, -0.5, 0);
    hipsGroup.add(stripe);
  }
  const shorts = new THREE.Mesh(geo.shorts, shortsMat);
  shorts.position.y = -0.35;
  hipsGroup.add(shorts);

  // ——— Head ———
  const headGroup = new THREE.Group();
  headGroup.position.y = 16.6;
  body.add(headGroup);

  const cranium = new THREE.Mesh(geo.cranium, skinMat);
  cranium.scale.set(1.0, 1.06, 0.94);
  headGroup.add(cranium);

  const jaw = new THREE.Mesh(geo.jaw, skinMat);
  jaw.position.set(0, -0.98, 0.2);
  jaw.scale.set(0.9, 0.68, 0.86);
  headGroup.add(jaw);

  const brow = new THREE.Mesh(geo.browRidge, skinMat);
  brow.position.set(0, 0.55, 1.05);
  brow.scale.set(browHeavy ? 1.05 : 0.95, browHeavy ? 1.2 : 1.0, 1.0);
  headGroup.add(brow);

  for (const side of [-1, 1]) {
    const cheek = new THREE.Mesh(geo.cheekbone, skinMat);
    cheek.position.set(side * 1.05, -0.25, 0.85);
    cheek.scale.set(0.9, 0.75, 0.65);
    headGroup.add(cheek);

    const socket = new THREE.Mesh(geo.eyeSocket, socketMat);
    socket.position.set(side * 0.5, 0.22, 1.2);
    socket.scale.set(1.0, 0.75, 0.55);
    headGroup.add(socket);

    const white = new THREE.Mesh(geo.eyeWhite, sharedMats.eyeWhite);
    white.position.set(side * 0.5, 0.22, 1.42);
    headGroup.add(white);
    const pupil = new THREE.Mesh(geo.pupil, sharedMats.pupil);
    pupil.position.set(side * 0.5, 0.2, 1.58);
    headGroup.add(pupil);

    const ear = new THREE.Mesh(geo.ear, skinMat);
    ear.position.set(side * 1.5, 0.05, -0.08);
    ear.scale.set(0.65, 1.2, 0.48);
    headGroup.add(ear);
  }

  const nose = new THREE.Mesh(geo.nose, skinMat);
  nose.rotation.x = Math.PI;
  nose.position.set(0, 0.02, 1.52);
  nose.scale.set(noseScale, noseScale, noseScale * 1.05);
  headGroup.add(nose);

  const mouthRecess = new THREE.Mesh(geo.mouthPlane, socketMat);
  mouthRecess.position.set(0, -0.55, 1.28);
  mouthRecess.scale.set(1, 0.7, 0.6);
  headGroup.add(mouthRecess);
  const lip = new THREE.Mesh(geo.lip, sharedMats.lip);
  lip.position.set(0, -0.58, 1.42);
  headGroup.add(lip);

  applyHairStyle(headGroup, hairStyle, hairMat);

  // Large back number
  {
    const backNum = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 3.6),
      makeBackNumber(player.number, contrastInk(kits.shirt)),
    );
    backNum.position.set(0, 11.35, -1.95);
    backNum.rotation.y = Math.PI;
    body.add(backNum);
  }

  function makeLeg(side) {
    const g = new THREE.Group();
    g.position.set(side * 1.25, 7.35, 0);

    const thigh = new THREE.Mesh(geo.thigh, shortsMat);
    thigh.position.y = -2.2;
    g.add(thigh);

    const knee = new THREE.Mesh(geo.knee, skinMat);
    knee.position.y = -4.05;
    g.add(knee);

    const shinGroup = new THREE.Group();
    shinGroup.position.y = -4.05;

    const shin = new THREE.Mesh(geo.shin, sockMat);
    shin.position.y = -1.75;
    shinGroup.add(shin);

    const calf = new THREE.Mesh(geo.calf, sockMat);
    calf.position.set(0, -1.45, -0.48);
    calf.scale.set(0.95, 1.2, 0.85);
    shinGroup.add(calf);

    const cuff = new THREE.Mesh(geo.sockCuff, trimMat);
    cuff.position.y = -3.15;
    shinGroup.add(cuff);

    const boot = new THREE.Group();
    boot.position.set(0, -3.55, 0.4);

    const ankle = new THREE.Mesh(geo.bootAnkle, bootMat);
    ankle.position.y = 0.5;
    boot.add(ankle);

    const upper = new THREE.Mesh(geo.bootUpper, bootMat);
    upper.position.set(0, 0.12, 0.35);
    boot.add(upper);

    const tongue = new THREE.Mesh(geo.bootTongue, sharedMats.tongue);
    tongue.position.set(0, 0.55, 0.55);
    tongue.rotation.x = -0.25;
    boot.add(tongue);

    for (let i = 0; i < 4; i++) {
      const lace = new THREE.Mesh(geo.bootLace, sharedMats.lace);
      lace.position.set(0, 0.35 - i * 0.18, 0.75 + i * 0.12);
      boot.add(lace);
    }

    const toe = new THREE.Mesh(geo.bootToe, bootMat);
    toe.position.set(0, 0.02, 1.42);
    toe.scale.set(1.0, 0.72, 1.1);
    boot.add(toe);

    const heel = new THREE.Mesh(geo.heel, bootMat);
    heel.position.set(0, 0.05, -0.88);
    heel.scale.set(0.9, 0.85, 0.8);
    boot.add(heel);

    const sole = new THREE.Mesh(geo.bootSole, sharedMats.bootSole);
    sole.position.set(0, -0.38, 0.4);
    boot.add(sole);

    // Studs
    for (const [sx, sz] of [
      [-0.45, 0.9],
      [0.45, 0.9],
      [-0.5, 0.1],
      [0.5, 0.1],
      [-0.4, -0.7],
      [0.4, -0.7],
      [0, 1.3],
    ]) {
      const stud = new THREE.Mesh(geo.bootStud, sharedMats.bootSole);
      stud.position.set(sx, -0.7, sz);
      boot.add(stud);
    }

    shinGroup.add(boot);
    g.add(shinGroup);
    return { group: g, thigh, shinGroup, shin, boot };
  }

  function makeArm(side) {
    const g = new THREE.Group();
    g.position.set(side * 3.25, 13.6, 0);
    g.rotation.z = side * 0.14;

    if (kits.isGK) {
      const longS = new THREE.Mesh(geo.sleeveLong, shirtMat);
      longS.position.y = -2.4;
      g.add(longS);
      const cuff = new THREE.Mesh(geo.sleeveCuff, trimMat);
      cuff.position.y = -4.7;
      g.add(cuff);
    } else {
      const sleeve = new THREE.Mesh(geo.sleeveShort, shirtMat);
      sleeve.position.y = -0.8;
      g.add(sleeve);
      const cuff = new THREE.Mesh(geo.sleeveCuff, trimMat);
      cuff.position.y = -1.75;
      g.add(cuff);
      const upper = new THREE.Mesh(geo.armUpper, shirtMat);
      upper.position.y = -1.75;
      g.add(upper);
    }

    const elbow = new THREE.Mesh(geo.elbow, skinMat);
    elbow.position.y = kits.isGK ? -4.85 : -3.2;
    g.add(elbow);

    const forearm = new THREE.Group();
    forearm.position.y = kits.isGK ? -4.85 : -3.2;
    forearm.rotation.x = -0.48;

    if (!kits.isGK) {
      const lower = new THREE.Mesh(geo.armLower, skinMat);
      lower.position.y = -1.5;
      forearm.add(lower);
    } else {
      const lower = new THREE.Mesh(geo.armLower, shirtMat);
      lower.position.y = -1.2;
      lower.scale.set(1.05, 0.7, 1.05);
      forearm.add(lower);
    }

    const hand = makeMittenHand(skinMat);
    hand.position.y = kits.isGK ? -2.4 : -2.95;
    forearm.add(hand);

    g.add(forearm);
    return { group: g, forearm, elbow };
  }

  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);
  body.add(leftLeg.group, rightLeg.group, leftArm.group, rightArm.group);

  const marker = makeControlMarker();
  marker.position.y = 21.9;
  root.add(marker);

  const numCanvas = document.createElement('canvas');
  numCanvas.width = 64;
  numCanvas.height = 64;
  const ng = numCanvas.getContext('2d');
  ng.fillStyle = '#0a2848';
  ng.font = 'bold 34px sans-serif';
  ng.textAlign = 'center';
  ng.textBaseline = 'middle';
  ng.fillText(String(player.number || 1), 32, 34);
  const numTex = new THREE.CanvasTexture(numCanvas);
  const numSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: numTex, transparent: true, depthTest: false }),
  );
  numSprite.scale.set(3.6, 3.6, 1);
  numSprite.position.y = 21.3;
  numSprite.visible = false;
  root.add(numSprite);

  const blob = new THREE.Mesh(
    new THREE.CircleGeometry(3.9, 20),
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    }),
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.06;
  root.add(blob);

  root.userData = {
    body,
    torsoGroup,
    headGroup,
    hipsGroup,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    tri: marker,
    numSprite,
    blob,
    playerId: player.id,
    markerBaseY: 21.9,
    numBaseY: 21.3,
    phaseOff: (hid % 100) / 100,
  };

  root.scale.setScalar(1.36);
  root.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = false;
      obj.receiveShadow = false;
    }
  });
  return root;
}

function createBallMesh() {
  const tex = makeBallTexture();
  const mat = new THREE.MeshLambertMaterial({ map: tex, color: 0xffffff });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(3.0, 16, 12), mat);
  const blob = new THREE.Mesh(
    new THREE.CircleGeometry(2.4, 14),
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    }),
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = -2.95;
  ball.add(blob);
  ball.userData.blob = blob;
  return ball;
}

/**
 * @param {HTMLCanvasElement} canvas
 */
export function createMatchRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setSize(canvas.clientWidth || 960, canvas.clientHeight || 640, false);
  renderer.shadowMap.enabled = false;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x8796a6);
  scene.fog = null;

  // Soft grey-blue sky dome (classic overcast stadium wash)
  {
    const skyMat = new THREE.MeshBasicMaterial({
      map: makeSkyTexture(),
      side: THREE.BackSide,
      depthWrite: false,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1800, 24, 12), skyMat);
    sky.position.set(PITCH.w / 2, 0, PITCH.h / 2);
    scene.add(sky);
  }

  // Tele broadcast: FOV ~39, elevated lateral
  const camera = new THREE.PerspectiveCamera(39, 960 / 640, 2, 4500);
  camera.position.set(PITCH.w / 2, 152, PITCH.h + 225);

  // Bright flat daylight — strong ambient + hemi + soft key
  const hemi = new THREE.HemisphereLight(0xf2f6fa, 0x6a9a62, 1.05);
  scene.add(hemi);

  const ambient = new THREE.AmbientLight(0xffffff, 0.92);
  scene.add(ambient);

  const sun = new THREE.DirectionalLight(0xfff8f0, 0.48);
  sun.position.set(PITCH.w * 0.45, 420, PITCH.h * 0.15);
  sun.castShadow = false;
  scene.add(sun);
  scene.add(sun.target);
  sun.target.position.set(PITCH.w / 2, 0, PITCH.h / 2);

  // Soft fill from camera side (flatten shadows further)
  const fill = new THREE.DirectionalLight(0xd8e4f0, 0.28);
  fill.position.set(PITCH.w * 0.5, 120, PITCH.h + 200);
  fill.castShadow = false;
  scene.add(fill);

  // Pitch — earthy albedo, slight wet diffuse via brighter tint (not night PBR)
  const grassTex = makeGrassTexture();
  const pitchMat = new THREE.MeshLambertMaterial({
    map: grassTex,
    color: 0xe0f0d8,
  });
  const pitch = new THREE.Mesh(
    new THREE.PlaneGeometry(PITCH.w, PITCH.h, 1, 1),
    pitchMat,
  );
  pitch.rotation.x = -Math.PI / 2;
  pitch.position.set(PITCH.w / 2, 0, PITCH.h / 2);
  scene.add(pitch);

  // Subtle bright sheen plane (classic wet, stays daylight-readable)
  const sheenMat = new THREE.MeshBasicMaterial({
    color: 0xc8e0c0,
    transparent: true,
    opacity: 0.07,
    depthWrite: false,
  });
  const sheen = new THREE.Mesh(new THREE.PlaneGeometry(PITCH.w, PITCH.h), sheenMat);
  sheen.rotation.x = -Math.PI / 2;
  sheen.position.set(PITCH.w / 2, 0.04, PITCH.h / 2);
  scene.add(sheen);

  const linesTex = makePitchLinesTexture();
  const linesMat = new THREE.MeshBasicMaterial({
    map: linesTex,
    transparent: true,
    depthWrite: false,
  });
  const lines = new THREE.Mesh(new THREE.PlaneGeometry(PITCH.w, PITCH.h), linesMat);
  lines.rotation.x = -Math.PI / 2;
  lines.position.set(PITCH.w / 2, 0.1, PITCH.h / 2);
  scene.add(lines);

  createStadium(scene);
  createGoal(scene, 0, -1);
  createGoal(scene, PITCH.w, 1);

  const ballMesh = createBallMesh();
  scene.add(ballMesh);

  /** @type {Map<string, THREE.Group>} */
  const playerMeshes = new Map();
  let camX = PITCH.w / 2;
  let boundIds = null;

  function ensurePlayers(match) {
    const ids = match.players.map((p) => p.id).join(',');
    if (boundIds === ids) return;
    for (const m of playerMeshes.values()) scene.remove(m);
    playerMeshes.clear();
    for (const p of match.players) {
      const mesh = createPlayerMesh(p);
      scene.add(mesh);
      playerMeshes.set(p.id, mesh);
    }
    boundIds = ids;
  }

  function syncPlayer(mesh, p, controlled, match) {
    mesh.position.set(p.x, 0, p.y);
    const facing = p.facing ?? (p.teamSide === 'home' ? 0 : Math.PI);
    mesh.rotation.y = -facing - Math.PI / 2;

    const ud = mesh.userData;
    const flat = p.sliding > 0 || p.down > 0;
    const spd = Math.hypot(p.vx || 0, p.vy || 0);
    const run = clamp(spd / 150, 0, 1);
    const phase = p.animPhase || 0;
    const kick = (p.kickTimer || 0) > 0 || (controlled && match.chargeAction && match.ball?.owner === p);
    const idle = 1 - run;
    const t = performance.now() / 1000;
    const breath = Math.sin(t * 2.2 + (ud.phaseOff || 0) * 6) * 0.015;
    const weight = Math.sin(t * 1.4 + (ud.phaseOff || 0) * 4) * 0.025 * idle;

    if (flat) {
      mesh.rotation.x = p.sliding > 0 ? 1.15 : 1.35;
      mesh.position.y = 2.5;
      if (ud.body) {
        ud.body.rotation.x = 0;
        ud.body.rotation.z = 0;
      }
      ud.leftLeg.group.rotation.x = 0.25;
      ud.rightLeg.group.rotation.x = -0.15;
      if (ud.leftLeg.shinGroup) ud.leftLeg.shinGroup.rotation.x = 0.4;
      if (ud.rightLeg.shinGroup) ud.rightLeg.shinGroup.rotation.x = 0.2;
      ud.leftArm.group.rotation.x = 0.3;
      ud.rightArm.group.rotation.x = -0.2;
    } else {
      mesh.rotation.x = 0;
      mesh.position.y = 0;
      const swing = Math.sin(phase) * run * 1.1;
      const kneeBend = idle * 0.12 + Math.max(0, -Math.sin(phase)) * run * 0.6;
      const kneeBendR = idle * 0.12 + Math.max(0, Math.sin(phase)) * run * 0.6;

      ud.leftLeg.group.rotation.x = swing + idle * 0.06;
      ud.rightLeg.group.rotation.x = -swing + idle * 0.06;
      if (ud.leftLeg.shinGroup) ud.leftLeg.shinGroup.rotation.x = kneeBend;
      if (ud.rightLeg.shinGroup) ud.rightLeg.shinGroup.rotation.x = kneeBendR;

      // Opposite arm swing
      ud.leftArm.group.rotation.x = -swing * 0.85 - idle * 0.18;
      ud.rightArm.group.rotation.x = swing * 0.85 - idle * 0.18;
      if (ud.leftArm.forearm) ud.leftArm.forearm.rotation.x = -0.48 - run * 0.2;
      if (ud.rightArm.forearm) ud.rightArm.forearm.rotation.x = -0.48 - run * 0.2;

      // Torso lean into run + idle breath / weight shift
      if (ud.body) {
        ud.body.rotation.x = run * 0.18 + breath;
        ud.body.rotation.z = weight + Math.sin(phase) * run * 0.04;
      }
      if (ud.torsoGroup) {
        ud.torsoGroup.scale.y = 1 + breath * 0.8;
      }

      // Controlled player: glance toward ball
      if (ud.headGroup) {
        if (controlled && match.ball) {
          const dx = match.ball.x - p.x;
          const dy = match.ball.y - p.y;
          const worldAng = Math.atan2(dy, dx);
          let local = worldAng - facing;
          while (local > Math.PI) local -= Math.PI * 2;
          while (local < -Math.PI) local += Math.PI * 2;
          ud.headGroup.rotation.y = clamp(-local, -0.55, 0.55);
          ud.headGroup.rotation.x = clamp(-(match.ball.z || 0) * 0.008, -0.25, 0.15);
        } else {
          ud.headGroup.rotation.y *= 0.85;
          ud.headGroup.rotation.x *= 0.85;
        }
      }

      if (kick) {
        ud.rightLeg.group.rotation.x = -1.2;
        ud.leftLeg.group.rotation.x = 0.32;
        if (ud.rightLeg.shinGroup) ud.rightLeg.shinGroup.rotation.x = 0.12;
        ud.rightArm.group.rotation.x = -0.55;
        ud.leftArm.group.rotation.x = 0.4;
        if (ud.body) ud.body.rotation.x = 0.25;
      }
    }

    const show = !!controlled;
    ud.tri.visible = show;
    ud.numSprite.visible = show;
    if (show) {
      const bob = Math.sin(performance.now() / 160) * 0.35;
      ud.tri.position.y = (ud.markerBaseY || 21.9) + bob;
      ud.numSprite.position.y = (ud.numBaseY || 21.3) + bob;
    }
  }

  function resize() {
    const w = canvas.clientWidth || 960;
    const h = canvas.clientHeight || 640;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }

  const ro = new ResizeObserver(() => resize());
  ro.observe(canvas.parentElement || canvas);
  resize();

  return {
    setVisible(v) {
      canvas.style.visibility = v ? 'visible' : 'hidden';
    },
    render(match) {
      if (!match) return;
      ensurePlayers(match);

      const bz = match.ball.z ?? 3.0;
      ballMesh.position.set(match.ball.x, bz, match.ball.y);
      if (ballMesh.userData.blob) {
        ballMesh.userData.blob.position.y = -bz + 0.08;
        ballMesh.userData.blob.scale.setScalar(clamp(1.15 - bz * 0.02, 0.45, 1.2));
      }
      const bspd = Math.hypot(match.ball.vx || 0, match.ball.vy || 0);
      if (bspd > 5) {
        ballMesh.rotation.x += (match.ball.vy || 0) * 0.002;
        ballMesh.rotation.z -= (match.ball.vx || 0) * 0.002;
      }

      for (const p of match.players) {
        const mesh = playerMeshes.get(p.id);
        if (!mesh) continue;
        syncPlayer(mesh, p, p.id === match.controlledId, match);
      }

      // Tele midfield framing — formation visible, players not ants
      const halfView = 300;
      const targetX = clamp(match.ball.x, halfView * 0.85, PITCH.w - halfView * 0.85);
      camX += (targetX - camX) * 0.08;
      const lookZ = PITCH.h * 0.48;
      camera.position.set(camX, 152, PITCH.h + 228);
      camera.lookAt(camX, 8, lookZ);
      sun.target.position.set(camX, 0, lookZ);
      sun.target.updateMatrixWorld();

      renderer.render(scene, camera);
    },
    dispose() {
      ro.disconnect();
      renderer.dispose();
    },
  };
}
