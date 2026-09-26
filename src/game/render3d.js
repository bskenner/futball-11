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
    return { shirt: '#e67e22', shorts: '#1a2330', socks: '#e67e22', skin: '#d4a574' };
  }
  const shirt = team.primary;
  const shorts =
    luminance(team.secondary) > 0.55
      ? team.secondary
      : luminance(shirt) > 0.55
        ? '#1a1a28'
        : '#eef1f4';
  return { shirt, shorts, socks: shirt, skin: '#d4a574' };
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
 * Shared low-poly human geometries — chunkier PS1 silhouette for tele distance.
 */
const geo = {
  chest: new THREE.CylinderGeometry(2.55, 2.1, 4.5, 10),
  waist: new THREE.CylinderGeometry(2.1, 2.2, 1.85, 10),
  shoulderPad: new THREE.SphereGeometry(1.28, 8, 6),
  collar: new THREE.TorusGeometry(1.1, 0.3, 6, 12),
  sleeve: new THREE.CylinderGeometry(1.05, 0.95, 2.3, 8),
  shorts: new THREE.CylinderGeometry(2.3, 2.5, 3.5, 10),
  cranium: new THREE.SphereGeometry(1.8, 12, 10),
  jaw: new THREE.SphereGeometry(1.38, 10, 8),
  ear: new THREE.SphereGeometry(0.44, 6, 5),
  eyeWhite: new THREE.SphereGeometry(0.28, 6, 5),
  pupil: new THREE.SphereGeometry(0.14, 5, 4),
  nose: new THREE.ConeGeometry(0.28, 0.55, 5),
  mouth: new THREE.BoxGeometry(0.7, 0.12, 0.18),
  brow: new THREE.BoxGeometry(0.55, 0.1, 0.18),
  hairCap: new THREE.SphereGeometry(1.88, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58),
  hairSide: new THREE.SphereGeometry(0.72, 6, 5),
  // Thicker limbs for tele readability
  thigh: new THREE.CapsuleGeometry(1.18, 2.55, 4, 8),
  shin: new THREE.CapsuleGeometry(0.95, 2.75, 4, 8),
  armUpper: new THREE.CapsuleGeometry(0.82, 2.35, 4, 6),
  armLower: new THREE.CapsuleGeometry(0.72, 2.15, 4, 6),
  hand: new THREE.SphereGeometry(0.78, 7, 6),
  bootSole: new THREE.BoxGeometry(1.85, 0.48, 3.55),
  bootUpper: new THREE.BoxGeometry(1.65, 1.15, 2.7),
  bootToe: new THREE.SphereGeometry(0.82, 7, 5),
  bootAnkle: new THREE.CylinderGeometry(0.92, 1.02, 1.15, 8),
  sockCuff: new THREE.CylinderGeometry(1.02, 0.95, 0.55, 8),
};

const SKIN_TONES = [0xd4a574, 0xc68642, 0xe0b089, 0x8d5524, 0xf1c27d, 0xb57845];
const HAIR_TONES = [0x1a120c, 0x2a1e16, 0x3b2a1a, 0x4a3020, 0x1c1c1c, 0x5c4030];

function hashId(id) {
  let h = 0;
  const s = String(id || '');
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** Flat WE2002-style blue triangle marker (down-pointing) */
function makeControlMarker() {
  const group = new THREE.Group();
  // Larger translucent cone = classic blue triangle silhouette
  const tri = new THREE.Mesh(
    new THREE.ConeGeometry(3.4, 5.2, 3),
    new THREE.MeshBasicMaterial({
      color: 0x3ec8ff,
      transparent: true,
      opacity: 0.88,
      depthTest: true,
    }),
  );
  tri.rotation.z = Math.PI;
  tri.position.y = 0;
  group.add(tri);
  // Soft outer glow plate (readability)
  const glow = new THREE.Mesh(
    new THREE.ConeGeometry(3.9, 5.6, 3),
    new THREE.MeshBasicMaterial({
      color: 0x80e8ff,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    }),
  );
  glow.rotation.z = Math.PI;
  glow.position.y = 0.15;
  group.add(glow);
  group.visible = false;
  return group;
}

function createPlayerMesh(player) {
  const kits = kitFor(player.team, player.isGK);
  const hid = hashId(player.id);
  const skinHex = SKIN_TONES[hid % SKIN_TONES.length];
  const hairHex = HAIR_TONES[(hid >> 3) % HAIR_TONES.length];

  const shirtMat = new THREE.MeshLambertMaterial({ color: hexToInt(kits.shirt) });
  const shortsMat = new THREE.MeshLambertMaterial({ color: hexToInt(kits.shorts) });
  const sockMat = new THREE.MeshLambertMaterial({ color: hexToInt(kits.socks) });
  const skinMat = new THREE.MeshLambertMaterial({ color: skinHex });
  const bootMat = new THREE.MeshLambertMaterial({
    color: player.isGK ? 0x1a3a6a : 0x0e0e12,
  });
  const bootSoleMat = new THREE.MeshLambertMaterial({ color: 0x2a2a2e });
  const hairMat = new THREE.MeshLambertMaterial({ color: hairHex });
  const eyeWhiteMat = new THREE.MeshLambertMaterial({ color: 0xf5f5f0 });
  const pupilMat = new THREE.MeshLambertMaterial({ color: 0x1a1208 });
  const lipMat = new THREE.MeshLambertMaterial({ color: 0xa06060 });

  const root = new THREE.Group();
  root.name = player.id;

  const torsoGroup = new THREE.Group();
  torsoGroup.position.y = 10.6;

  const chest = new THREE.Mesh(geo.chest, shirtMat);
  chest.position.y = 1.4;
  torsoGroup.add(chest);

  const waist = new THREE.Mesh(geo.waist, shirtMat);
  waist.position.y = -1.5;
  torsoGroup.add(waist);

  for (const side of [-1, 1]) {
    const sh = new THREE.Mesh(geo.shoulderPad, shirtMat);
    sh.position.set(side * 2.3, 2.95, 0);
    torsoGroup.add(sh);
  }

  const collar = new THREE.Mesh(geo.collar, shirtMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 3.6;
  torsoGroup.add(collar);

  root.add(torsoGroup);

  const shorts = new THREE.Mesh(geo.shorts, shortsMat);
  shorts.position.y = 6.85;
  root.add(shorts);

  const headGroup = new THREE.Group();
  headGroup.position.y = 16.4;

  const cranium = new THREE.Mesh(geo.cranium, skinMat);
  headGroup.add(cranium);

  const jaw = new THREE.Mesh(geo.jaw, skinMat);
  jaw.position.set(0, -0.85, 0.25);
  jaw.scale.set(0.95, 0.75, 0.9);
  headGroup.add(jaw);

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(geo.ear, skinMat);
    ear.position.set(side * 1.68, 0.05, 0);
    ear.scale.set(0.7, 1.1, 0.55);
    headGroup.add(ear);
  }

  for (const side of [-1, 1]) {
    const white = new THREE.Mesh(geo.eyeWhite, eyeWhiteMat);
    white.position.set(side * 0.55, 0.25, 1.48);
    headGroup.add(white);
    const pupil = new THREE.Mesh(geo.pupil, pupilMat);
    pupil.position.set(side * 0.55, 0.25, 1.7);
    headGroup.add(pupil);
    const brow = new THREE.Mesh(geo.brow, hairMat);
    brow.position.set(side * 0.55, 0.55, 1.52);
    brow.rotation.z = side * -0.15;
    headGroup.add(brow);
  }

  const nose = new THREE.Mesh(geo.nose, skinMat);
  nose.rotation.x = Math.PI;
  nose.position.set(0, 0.05, 1.72);
  headGroup.add(nose);

  const mouth = new THREE.Mesh(geo.mouth, lipMat);
  mouth.position.set(0, -0.55, 1.55);
  headGroup.add(mouth);

  const hair = new THREE.Mesh(geo.hairCap, hairMat);
  hair.position.y = 0.35;
  headGroup.add(hair);
  for (const side of [-1, 1]) {
    const sideHair = new THREE.Mesh(geo.hairSide, hairMat);
    sideHair.position.set(side * 1.38, -0.15, -0.1);
    sideHair.scale.set(0.85, 1.1, 0.9);
    headGroup.add(sideHair);
  }

  root.add(headGroup);

  function makeLeg(side) {
    const g = new THREE.Group();
    g.position.set(side * 1.3, 7.5, 0);

    const thigh = new THREE.Mesh(geo.thigh, shortsMat);
    thigh.position.y = -1.9;
    g.add(thigh);

    const shin = new THREE.Mesh(geo.shin, sockMat);
    shin.position.y = -5.35;
    g.add(shin);

    const cuff = new THREE.Mesh(geo.sockCuff, sockMat);
    cuff.position.y = -7.05;
    g.add(cuff);

    const boot = new THREE.Group();
    boot.position.set(0, -7.85, 0.4);

    const ankle = new THREE.Mesh(geo.bootAnkle, bootMat);
    ankle.position.y = 0.55;
    boot.add(ankle);

    const upper = new THREE.Mesh(geo.bootUpper, bootMat);
    upper.position.set(0, 0.15, 0.38);
    boot.add(upper);

    const toe = new THREE.Mesh(geo.bootToe, bootMat);
    toe.position.set(0, 0.05, 1.5);
    toe.scale.set(1.05, 0.75, 1.15);
    boot.add(toe);

    const sole = new THREE.Mesh(geo.bootSole, bootSoleMat);
    sole.position.set(0, -0.35, 0.48);
    boot.add(sole);

    g.add(boot);
    return { group: g, thigh, shin, boot };
  }

  function makeArm(side) {
    const g = new THREE.Group();
    g.position.set(side * 3.0, 13.45, 0);

    const sleeve = new THREE.Mesh(geo.sleeve, shirtMat);
    sleeve.position.y = -0.9;
    g.add(sleeve);

    const upper = new THREE.Mesh(geo.armUpper, shirtMat);
    upper.position.y = -1.5;
    g.add(upper);

    const lower = new THREE.Mesh(geo.armLower, skinMat);
    lower.position.y = -4.0;
    g.add(lower);

    const hand = new THREE.Mesh(geo.hand, skinMat);
    hand.position.y = -5.5;
    g.add(hand);

    return { group: g, arm: upper };
  }

  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);
  root.add(leftLeg.group, rightLeg.group, leftArm.group, rightArm.group);

  const marker = makeControlMarker();
  marker.position.y = 23.2;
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
  const numMat = new THREE.SpriteMaterial({
    map: numTex,
    transparent: true,
    depthTest: false,
  });
  const numSprite = new THREE.Sprite(numMat);
  numSprite.scale.set(3.8, 3.8, 1);
  numSprite.position.y = 22.6;
  numSprite.visible = false;
  root.add(numSprite);

  // Soft circular blob shadow
  const blob = new THREE.Mesh(
    new THREE.CircleGeometry(4.0, 20),
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    }),
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.06;
  root.add(blob);

  root.userData = {
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    tri: marker,
    numSprite,
    shirtMat,
    blob,
    playerId: player.id,
  };

  // Chunkier PS1 + readable tele scale
  root.scale.setScalar(1.38);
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

    if (flat) {
      mesh.rotation.x = p.sliding > 0 ? 1.15 : 1.35;
      mesh.position.y = 2.5;
      ud.leftLeg.group.rotation.x = 0.2;
      ud.rightLeg.group.rotation.x = -0.2;
    } else {
      mesh.rotation.x = 0;
      mesh.position.y = 0;
      const swing = Math.sin(phase) * run * 0.9;
      ud.leftLeg.group.rotation.x = swing;
      ud.rightLeg.group.rotation.x = -swing;
      ud.leftArm.group.rotation.x = -swing * 0.7;
      ud.rightArm.group.rotation.x = swing * 0.7;
      if (kick) {
        ud.rightLeg.group.rotation.x = -1.1;
        ud.leftLeg.group.rotation.x = 0.25;
        ud.rightArm.group.rotation.x = -0.6;
      }
    }

    const show = !!controlled;
    ud.tri.visible = show;
    ud.numSprite.visible = show;
    if (show) {
      const bob = Math.sin(performance.now() / 160) * 0.4;
      ud.tri.position.y = 23.2 + bob;
      ud.numSprite.position.y = 22.5 + bob;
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
