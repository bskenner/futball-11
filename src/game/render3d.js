/**
 * Futball 11 — Three.js / WebGL match renderer.
 * Gameplay stays in match.js (2D pitch coords); this syncs visuals each frame.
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

function makeGrassTexture() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  const stripes = 16;
  for (let i = 0; i < stripes; i++) {
    g.fillStyle = i % 2 === 0 ? '#55d070' : '#3db355';
    g.fillRect((i / stripes) * size, 0, size / stripes + 1, size);
  }
  const img = g.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = ((Math.random() * 40) | 0) - 20;
    d[i] = clamp(d[i] + n * 0.3, 40, 120);
    d[i + 1] = clamp(d[i + 1] + n, 90, 220);
    d[i + 2] = clamp(d[i + 2] + n * 0.25, 40, 110);
  }
  g.putImageData(img, 0, 0);
  // Wet specular streaks hint baked in
  g.globalAlpha = 0.12;
  g.fillStyle = '#e8f0ff';
  for (let i = 0; i < 8; i++) {
    g.fillRect(40 + i * 55, 0, 10, size);
  }
  g.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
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
  g.strokeStyle = 'rgba(255,255,255,0.98)';
  g.lineWidth = 3.0;
  g.strokeRect(1, 1, w - 2, h - 2);
  g.beginPath();
  g.moveTo(w / 2, 0);
  g.lineTo(w / 2, h);
  g.stroke();
  g.beginPath();
  g.arc(w / 2, h / 2, 91.5 * sx, 0, Math.PI * 2);
  g.stroke();
  // boxes
  const boxY = ((PITCH.h - PITCH.boxH) / 2) * sy;
  g.strokeRect(0, boxY, PITCH.boxW * sx, PITCH.boxH * sy);
  g.strokeRect(w - PITCH.boxW * sx, boxY, PITCH.boxW * sx, PITCH.boxH * sy);
  const sixY = ((PITCH.h - PITCH.sixH) / 2) * sy;
  g.strokeRect(0, sixY, PITCH.sixW * sx, PITCH.sixH * sy);
  g.strokeRect(w - PITCH.sixW * sx, sixY, PITCH.sixW * sx, PITCH.sixH * sy);
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(w / 2, h / 2, 3, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(110 * sx, h / 2, 2.5, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(w - 110 * sx, h / 2, 2.5, 0, Math.PI * 2);
  g.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createStadium(scene) {
  const standMat = new THREE.MeshStandardMaterial({
    color: 0x3a4250,
    roughness: 0.92,
    metalness: 0.05,
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e2830, roughness: 0.92 });

  // Floor beyond pitch
  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(PITCH.w + 280, PITCH.h + 220),
    darkMat,
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(PITCH.w / 2, -0.4, PITCH.h / 2);
  scene.add(apron);

  // Far stand
  const far = new THREE.Mesh(new THREE.BoxGeometry(PITCH.w + 200, 55, 40), standMat);
  far.position.set(PITCH.w / 2, 22, -35);
  far.castShadow = false;
  far.receiveShadow = true;
  scene.add(far);

  // Near stand (behind camera side — lower so we see over)
  const near = new THREE.Mesh(new THREE.BoxGeometry(PITCH.w + 200, 28, 36), standMat);
  near.position.set(PITCH.w / 2, 8, PITCH.h + 40);
  scene.add(near);

  // End stands
  for (const x of [-50, PITCH.w + 50]) {
    const end = new THREE.Mesh(new THREE.BoxGeometry(40, 50, PITCH.h + 80), standMat);
    end.position.set(x, 20, PITCH.h / 2);
    scene.add(end);
  }

  // Floodlight towers (simple)
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x8899aa, metalness: 0.6, roughness: 0.4 });
  for (const [lx, lz] of [
    [80, -20],
    [PITCH.w - 80, -20],
    [80, PITCH.h + 20],
    [PITCH.w - 80, PITCH.h + 20],
  ]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.6, 70, 6), poleMat);
    pole.position.set(lx, 35, lz);
    scene.add(pole);
    const lamp = new THREE.Mesh(
      new THREE.BoxGeometry(14, 3, 6),
      new THREE.MeshStandardMaterial({ color: 0xffffee, emissive: 0xaa9944, emissiveIntensity: 1.4 }),
    );
    lamp.position.set(lx, 70, lz);
    scene.add(lamp);
  }
}

function createGoal(scene, goalX, dir) {
  const white = new THREE.MeshStandardMaterial({
    color: 0xe8eef4,
    roughness: 0.35,
    metalness: 0.2,
  });
  const postR = 0.7;
  const gy0 = PITCH.h / 2 - PITCH.goalW / 2;
  const gy1 = PITCH.h / 2 + PITCH.goalW / 2;
  const height = 28;
  const depth = PITCH.goalD;

  const mkPost = (x, z) => {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(postR, postR, height, 8), white);
    p.position.set(x, height / 2, z);
    p.castShadow = true;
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

  // Net back
  const netMat = new THREE.MeshStandardMaterial({
    color: 0xc8d0d8,
    transparent: true,
    opacity: 0.22,
    side: THREE.DoubleSide,
  });
  const net = new THREE.Mesh(
    new THREE.PlaneGeometry(PITCH.goalW, height),
    netMat,
  );
  net.position.set(goalX + dir * depth, height / 2, PITCH.h / 2);
  net.rotation.y = Math.PI / 2;
  scene.add(net);
}

/**
 * Shared low-poly human geometries — face / torso / feet elaborated,
 * still cheap (one set of BufferGeometries for all 22 players).
 */
const geo = {
  // Torso volume
  chest: new THREE.CylinderGeometry(2.35, 1.95, 4.4, 10),
  waist: new THREE.CylinderGeometry(1.95, 2.05, 1.8, 10),
  shoulderPad: new THREE.SphereGeometry(1.15, 8, 6),
  collar: new THREE.TorusGeometry(1.05, 0.28, 6, 12),
  sleeve: new THREE.CylinderGeometry(0.95, 0.85, 2.2, 8),
  shorts: new THREE.CylinderGeometry(2.15, 2.35, 3.4, 10),
  // Head / face
  cranium: new THREE.SphereGeometry(1.75, 12, 10),
  jaw: new THREE.SphereGeometry(1.35, 10, 8),
  ear: new THREE.SphereGeometry(0.42, 6, 5),
  eyeWhite: new THREE.SphereGeometry(0.28, 6, 5),
  pupil: new THREE.SphereGeometry(0.14, 5, 4),
  nose: new THREE.ConeGeometry(0.28, 0.55, 5),
  mouth: new THREE.BoxGeometry(0.7, 0.12, 0.18),
  brow: new THREE.BoxGeometry(0.55, 0.1, 0.18),
  hairCap: new THREE.SphereGeometry(1.82, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58),
  hairSide: new THREE.SphereGeometry(0.7, 6, 5),
  // Limbs
  thigh: new THREE.CapsuleGeometry(1.05, 2.6, 4, 8),
  shin: new THREE.CapsuleGeometry(0.85, 2.8, 4, 8),
  armUpper: new THREE.CapsuleGeometry(0.72, 2.4, 4, 6),
  armLower: new THREE.CapsuleGeometry(0.62, 2.2, 4, 6),
  hand: new THREE.SphereGeometry(0.72, 7, 6),
  // Boots
  bootSole: new THREE.BoxGeometry(1.7, 0.45, 3.4),
  bootUpper: new THREE.BoxGeometry(1.55, 1.1, 2.6),
  bootToe: new THREE.SphereGeometry(0.75, 7, 5),
  bootAnkle: new THREE.CylinderGeometry(0.85, 0.95, 1.1, 8),
  sockCuff: new THREE.CylinderGeometry(0.95, 0.9, 0.55, 8),
};

const SKIN_TONES = [0xd4a574, 0xc68642, 0xe0b089, 0x8d5524, 0xf1c27d, 0xb57845];
const HAIR_TONES = [0x1a120c, 0x2a1e16, 0x3b2a1a, 0x4a3020, 0x1c1c1c, 0x5c4030];

function hashId(id) {
  let h = 0;
  const s = String(id || '');
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function createPlayerMesh(player) {
  const kits = kitFor(player.team, player.isGK);
  const hid = hashId(player.id);
  const skinHex = SKIN_TONES[hid % SKIN_TONES.length];
  const hairHex = HAIR_TONES[(hid >> 3) % HAIR_TONES.length];

  const shirtMat = new THREE.MeshStandardMaterial({
    color: hexToInt(kits.shirt),
    roughness: 0.48,
    metalness: 0.1,
    emissive: hexToInt(kits.shirt),
    emissiveIntensity: 0.08,
  });
  const shortsMat = new THREE.MeshStandardMaterial({
    color: hexToInt(kits.shorts),
    roughness: 0.58,
  });
  const sockMat = new THREE.MeshStandardMaterial({
    color: hexToInt(kits.socks),
    roughness: 0.55,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: skinHex,
    roughness: 0.72,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: player.isGK ? 0x1a3a6a : 0x0e0e12,
    roughness: 0.42,
    metalness: 0.25,
  });
  const bootSoleMat = new THREE.MeshStandardMaterial({
    color: 0x222226,
    roughness: 0.85,
  });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairHex, roughness: 0.92 });
  const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf5f5f0, roughness: 0.4 });
  const pupilMat = new THREE.MeshStandardMaterial({ color: 0x1a1208, roughness: 0.35 });
  const lipMat = new THREE.MeshStandardMaterial({ color: 0xa06060, roughness: 0.55 });

  const root = new THREE.Group();
  root.name = player.id;

  // ——— Torso (chest + waist + shoulders + collar) ———
  const torsoGroup = new THREE.Group();
  torsoGroup.position.y = 10.6;

  const chest = new THREE.Mesh(geo.chest, shirtMat);
  chest.position.y = 1.4;
  chest.castShadow = true;
  torsoGroup.add(chest);

  const waist = new THREE.Mesh(geo.waist, shirtMat);
  waist.position.y = -1.5;
  waist.castShadow = true;
  torsoGroup.add(waist);

  for (const side of [-1, 1]) {
    const sh = new THREE.Mesh(geo.shoulderPad, shirtMat);
    sh.position.set(side * 2.15, 2.9, 0);
    sh.castShadow = true;
    torsoGroup.add(sh);
  }

  const collar = new THREE.Mesh(geo.collar, shirtMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 3.55;
  torsoGroup.add(collar);

  root.add(torsoGroup);

  // Shorts
  const shorts = new THREE.Mesh(geo.shorts, shortsMat);
  shorts.position.y = 6.85;
  shorts.castShadow = true;
  root.add(shorts);

  // ——— Head + face ———
  const headGroup = new THREE.Group();
  headGroup.position.y = 16.35;

  const cranium = new THREE.Mesh(geo.cranium, skinMat);
  cranium.castShadow = true;
  headGroup.add(cranium);

  const jaw = new THREE.Mesh(geo.jaw, skinMat);
  jaw.position.set(0, -0.85, 0.25);
  jaw.scale.set(0.95, 0.75, 0.9);
  jaw.castShadow = true;
  headGroup.add(jaw);

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(geo.ear, skinMat);
    ear.position.set(side * 1.65, 0.05, 0);
    ear.scale.set(0.7, 1.1, 0.55);
    headGroup.add(ear);
  }

  // Eyes (forward = +Z in local model; root faces via rotation.y)
  for (const side of [-1, 1]) {
    const white = new THREE.Mesh(geo.eyeWhite, eyeWhiteMat);
    white.position.set(side * 0.55, 0.25, 1.45);
    headGroup.add(white);
    const pupil = new THREE.Mesh(geo.pupil, pupilMat);
    pupil.position.set(side * 0.55, 0.25, 1.68);
    headGroup.add(pupil);
    const brow = new THREE.Mesh(geo.brow, hairMat);
    brow.position.set(side * 0.55, 0.55, 1.5);
    brow.rotation.z = side * -0.15;
    headGroup.add(brow);
  }

  const nose = new THREE.Mesh(geo.nose, skinMat);
  nose.rotation.x = Math.PI;
  nose.position.set(0, 0.05, 1.7);
  headGroup.add(nose);

  const mouth = new THREE.Mesh(geo.mouth, lipMat);
  mouth.position.set(0, -0.55, 1.55);
  headGroup.add(mouth);

  // Hair silhouette
  const hair = new THREE.Mesh(geo.hairCap, hairMat);
  hair.position.y = 0.35;
  headGroup.add(hair);
  for (const side of [-1, 1]) {
    const sideHair = new THREE.Mesh(geo.hairSide, hairMat);
    sideHair.position.set(side * 1.35, -0.15, -0.1);
    sideHair.scale.set(0.85, 1.1, 0.9);
    headGroup.add(sideHair);
  }

  root.add(headGroup);

  // ——— Legs + boots ———
  function makeLeg(side) {
    const g = new THREE.Group();
    g.position.set(side * 1.25, 7.5, 0);

    const thigh = new THREE.Mesh(geo.thigh, shortsMat);
    thigh.position.y = -1.9;
    thigh.castShadow = true;
    g.add(thigh);

    const shin = new THREE.Mesh(geo.shin, sockMat);
    shin.position.y = -5.35;
    shin.castShadow = true;
    g.add(shin);

    const cuff = new THREE.Mesh(geo.sockCuff, sockMat);
    cuff.position.y = -7.05;
    g.add(cuff);

    // Boot assembly
    const boot = new THREE.Group();
    boot.position.set(0, -7.85, 0.35);

    const ankle = new THREE.Mesh(geo.bootAnkle, bootMat);
    ankle.position.y = 0.55;
    ankle.castShadow = true;
    boot.add(ankle);

    const upper = new THREE.Mesh(geo.bootUpper, bootMat);
    upper.position.set(0, 0.15, 0.35);
    upper.castShadow = true;
    boot.add(upper);

    const toe = new THREE.Mesh(geo.bootToe, bootMat);
    toe.position.set(0, 0.05, 1.45);
    toe.scale.set(1.05, 0.75, 1.15);
    toe.castShadow = true;
    boot.add(toe);

    const sole = new THREE.Mesh(geo.bootSole, bootSoleMat);
    sole.position.set(0, -0.35, 0.45);
    sole.castShadow = true;
    boot.add(sole);

    g.add(boot);
    return { group: g, thigh, shin, boot };
  }

  function makeArm(side) {
    const g = new THREE.Group();
    g.position.set(side * 2.85, 13.4, 0);

    const sleeve = new THREE.Mesh(geo.sleeve, shirtMat);
    sleeve.position.y = -0.9;
    sleeve.castShadow = true;
    g.add(sleeve);

    const upper = new THREE.Mesh(geo.armUpper, shirtMat);
    upper.position.y = -1.5;
    upper.castShadow = true;
    g.add(upper);

    const lower = new THREE.Mesh(geo.armLower, skinMat);
    lower.position.y = -4.0;
    lower.castShadow = true;
    g.add(lower);

    const hand = new THREE.Mesh(geo.hand, skinMat);
    hand.position.y = -5.5;
    hand.castShadow = true;
    g.add(hand);

    return { group: g, arm: upper };
  }

  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);
  root.add(leftLeg.group, rightLeg.group, leftArm.group, rightArm.group);

  // Control indicator
  const tri = new THREE.Mesh(
    new THREE.ConeGeometry(2.8, 4.0, 3),
    new THREE.MeshStandardMaterial({
      color: 0x40e8ff,
      emissive: 0x22aacc,
      emissiveIntensity: 0.85,
      transparent: true,
      opacity: 0.95,
    }),
  );
  tri.rotation.z = Math.PI;
  tri.position.y = 22.5;
  tri.visible = false;
  root.add(tri);

  const numCanvas = document.createElement('canvas');
  numCanvas.width = 64;
  numCanvas.height = 64;
  const ng = numCanvas.getContext('2d');
  ng.fillStyle = '#0a3050';
  ng.font = 'bold 36px sans-serif';
  ng.textAlign = 'center';
  ng.textBaseline = 'middle';
  ng.fillText(String(player.number || 1), 32, 34);
  const numTex = new THREE.CanvasTexture(numCanvas);
  const numMat = new THREE.SpriteMaterial({ map: numTex, transparent: true, depthTest: false });
  const numSprite = new THREE.Sprite(numMat);
  numSprite.scale.set(4.2, 4.2, 1);
  numSprite.position.y = 22.1;
  numSprite.visible = false;
  root.add(numSprite);

  root.userData = {
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    tri,
    numSprite,
    shirtMat,
    playerId: player.id,
  };

  root.scale.setScalar(1.28);
  return root;
}

function createBallMesh() {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.28,
    metalness: 0.18,
    emissive: 0x222222,
    emissiveIntensity: 0.05,
  });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(2.9, 16, 12), mat);
  ball.castShadow = true;
  // Dark patches
  const patch = new THREE.Mesh(
    new THREE.SphereGeometry(2.42, 8, 6),
    new THREE.MeshStandardMaterial({ color: 0x1a1a1e, roughness: 0.5 }),
  );
  patch.scale.set(0.35, 0.35, 0.35);
  patch.position.set(-0.8, 0.5, 0.9);
  ball.add(patch);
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
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(canvas.clientWidth || 960, canvas.clientHeight || 640, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  // Remaster floodlit: push mid-tones hard so pitch/players pop
  renderer.toneMappingExposure = 1.72;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1a2438);
  // Very light fog only — was crushing the image
  scene.fog = new THREE.Fog(0x2a3848, 900, 2800);

  // WE2002-scale players: closer tele camera (still elevated sideline)
  const camera = new THREE.PerspectiveCamera(36, 960 / 640, 2, 4000);
  camera.position.set(PITCH.w / 2, 112, PITCH.h + 155);

  // Lights — bright stadium floodlit (readable, not murky)
  const hemi = new THREE.HemisphereLight(0xe8f0ff, 0x3a6a40, 1.15);
  scene.add(hemi);

  const ambient = new THREE.AmbientLight(0xc8d4e0, 0.72);
  scene.add(ambient);

  const sun = new THREE.DirectionalLight(0xfff6e0, 2.15);
  sun.position.set(PITCH.w * 0.4, 380, PITCH.h * 0.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 20;
  sun.shadow.camera.far = 1400;
  sun.shadow.camera.left = -480;
  sun.shadow.camera.right = 480;
  sun.shadow.camera.top = 360;
  sun.shadow.camera.bottom = -360;
  sun.shadow.bias = -0.0002;
  sun.shadow.normalBias = 0.04;
  sun.shadow.radius = 3;
  scene.add(sun);
  scene.add(sun.target);
  sun.target.position.set(PITCH.w / 2, 0, PITCH.h / 2);

  // Center flood “glow” like remaster
  const centerGlow = new THREE.PointLight(0xfff5dd, 120, 900, 1.6);
  centerGlow.position.set(PITCH.w / 2, 140, PITCH.h / 2);
  scene.add(centerGlow);

  // Fill spots (no shadows — cheaper)
  for (const [lx, lz] of [
    [160, 80],
    [890, 80],
    [160, 600],
    [890, 600],
  ]) {
    const spot = new THREE.SpotLight(0xf0f6ff, 90, 900, Math.PI / 4.2, 0.5, 1.0);
    spot.position.set(lx, 200, lz < 340 ? -40 : PITCH.h + 40);
    spot.target.position.set(PITCH.w / 2, 0, PITCH.h / 2);
    scene.add(spot);
    scene.add(spot.target);
  }

  // Pitch
  const grassTex = makeGrassTexture();
  grassTex.repeat.set(1, 1);
  const pitchMat = new THREE.MeshStandardMaterial({
    map: grassTex,
    color: 0xc8f0c8, // lift albedo mid-tones
    roughness: 0.38,
    metalness: 0.22,
    envMapIntensity: 0.85,
  });
  const pitch = new THREE.Mesh(
    new THREE.PlaneGeometry(PITCH.w, PITCH.h, 1, 1),
    pitchMat,
  );
  pitch.rotation.x = -Math.PI / 2;
  pitch.position.set(PITCH.w / 2, 0, PITCH.h / 2);
  pitch.receiveShadow = true;
  scene.add(pitch);

  // Lines overlay (slightly above pitch)
  const linesTex = makePitchLinesTexture();
  const linesMat = new THREE.MeshStandardMaterial({
    map: linesTex,
    transparent: true,
    roughness: 0.55,
    metalness: 0.05,
    depthWrite: false,
  });
  const lines = new THREE.Mesh(new THREE.PlaneGeometry(PITCH.w, PITCH.h), linesMat);
  lines.rotation.x = -Math.PI / 2;
  lines.position.set(PITCH.w / 2, 0.08, PITCH.h / 2);
  lines.receiveShadow = true;
  scene.add(lines);

  // Wet sheen plane (additive-ish via transparent white)
  const sheenMat = new THREE.MeshBasicMaterial({
    color: 0xe8f2ff,
    transparent: true,
    opacity: 0.11,
    depthWrite: false,
  });
  const sheen = new THREE.Mesh(new THREE.PlaneGeometry(PITCH.w * 0.85, PITCH.h * 0.55), sheenMat);
  sheen.rotation.x = -Math.PI / 2;
  sheen.position.set(PITCH.w / 2, 0.12, PITCH.h * 0.45);
  scene.add(sheen);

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
    // Rebuild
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
    // match facing: 0 = +x; Three Y-rot: -facing (because Z is match Y)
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
      const bob = Math.sin(performance.now() / 160) * 0.35;
      ud.tri.position.y = 22.5 + bob;
      ud.numSprite.position.y = 22.0 + bob;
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
    /**
     * @param {import('./match.js').createMatch extends Function ? any : any} match
     */
    render(match) {
      if (!match) return;
      ensurePlayers(match);

      // Ball
      ballMesh.position.set(match.ball.x, match.ball.z ?? 2.9, match.ball.y);
      const bspd = Math.hypot(match.ball.vx || 0, match.ball.vy || 0);
      if (bspd > 5) {
        ballMesh.rotation.x += (match.ball.vy || 0) * 0.002;
        ballMesh.rotation.z -= (match.ball.vx || 0) * 0.002;
      }

      // Players
      for (const p of match.players) {
        const mesh = playerMeshes.get(p.id);
        if (!mesh) continue;
        syncPlayer(mesh, p, p.id === match.controlledId, match);
      }

      // Zoomed tele: players ~1/10–1/12 of view height; still show nearby teammates
      const halfView = 250;
      const targetX = clamp(match.ball.x, halfView, PITCH.w - halfView);
      camX += (targetX - camX) * 0.09;
      const lookZ = PITCH.h * 0.52;
      camera.position.set(camX, 108, PITCH.h + 148);
      camera.lookAt(camX, 12, lookZ);
      centerGlow.position.set(camX, 110, lookZ);
      sun.target.position.set(camX, 0, lookZ);
      sun.target.updateMatrixWorld();
      sheen.position.x = camX;

      renderer.render(scene, camera);
    },
    dispose() {
      ro.disconnect();
      renderer.dispose();
    },
  };
}
