import * as THREE from 'three';
import { getSeabedHeight } from './terrain';
import type { TimePhase } from '../types/simulation';

export const CLEANING_STATION_POS = new THREE.Vector3(14.5, -5.2, -4.5);
export const OVERWATER_VILLA_POS = new THREE.Vector3(20.5, 0, 16.5);
export const BLUE_HOLE_POS = new THREE.Vector3(-20.5, -10.5, -15.5);
export const RASDHOO_DROPOFF_POS = new THREE.Vector3(-14.0, -13.5, -31.0);

export interface MaldivesLandmarksHandle {
  group: THREE.Group;
  update: (dt: number, elapsed: number, timePhase: TimePhase) => void;
  dispose: () => void;
}

const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();

function createThatchRoofTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#9c7e4c';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 6) {
    ctx.fillStyle = y % 12 === 0 ? 'rgba(65, 48, 22, 0.28)' : 'rgba(215, 192, 136, 0.22)';
    ctx.fillRect(0, y, size, 3);
  }
  for (let i = 0; i < 420; i++) {
    const x = (i * 53) % size;
    const y = (i * 29) % size;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(130, 102, 56, 0.55)' : 'rgba(222, 200, 148, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + ((i % 5) - 2) * 2, y + 14);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

function createWoodBoardTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#8b633c';
  ctx.fillRect(0, 0, size, size);
  const planks = 10;
  const pw = size / planks;
  for (let i = 0; i < planks; i++) {
    const delta = (i % 3) * 7 - 7;
    ctx.fillStyle = `rgb(${139 + delta}, ${99 + Math.round(delta * 0.7)}, ${60 + Math.round(delta * 0.4)})`;
    ctx.fillRect(i * pw + 1, 0, pw - 2, size);
    ctx.fillStyle = '#332012';
    ctx.fillRect(i * pw, 0, 1.5, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 5);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

/**
 * Helper to build a vibrant Gorgonian Sea Fan (海扇珊瑚) jutting horizontally from reef walls & cleaning bommies.
 */
function createGorgonianSeaFan(colorHex: number): THREE.Group {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.72,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });

  const branches = 7;
  for (let i = 0; i < branches; i++) {
    const t = i / (branches - 1) - 0.5;
    const spreadX = t * 1.9;
    const height = 1.15 - Math.abs(t) * 0.42;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(spreadX * 0.48, height * 0.52, Math.sin(i) * 0.08),
      new THREE.Vector3(spreadX, height, Math.cos(i) * 0.1),
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 6, 0.028, 5, false), mat));

    // Delicate lacy secondary fronds
    const sub = new THREE.CatmullRomCurve3([
      new THREE.Vector3(spreadX * 0.48, height * 0.52, 0),
      new THREE.Vector3(spreadX * 0.75 + 0.18, height * 0.82, 0.05),
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(sub, 4, 0.016, 4, false), mat));
  }
  return group;
}

/**
 * Builds 4 iconic Maldives dive landmarks inside the continuous 3D atoll:
 * 1. Maldives Overwater Bungalow Villa & Lagoon Jetty (水上屋礁湖棧橋)
 * 2. Hanifaru Manta Cleaning Station Bommie + Orbiting Cleaner Wrasse (哈尼法魯鬼蝠魟清潔站)
 * 3. Maldives Blue Hole Underwater Cavern & Skylight Sunbeam (深藍洞窟)
 * 4. Rasdhoo Deep Blue Drop-Off Wall draped in Gorgonian Sea Fans (拉斯杜深藍斷崖)
 */
export function buildMaldivesLandmarks(
  maxAnisotropy: number,
  godRayMaterial: THREE.Material
): MaldivesLandmarksHandle {
  const root = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];

  const thatchTex = createThatchRoofTexture(maxAnisotropy);
  const woodTex = createWoodBoardTexture(maxAnisotropy);
  disposables.push(thatchTex, woodTex);

  const woodMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.74 });
  const pilingMat = new THREE.MeshStandardMaterial({ color: 0x5c432d, roughness: 0.9 });
  const thatchMat = new THREE.MeshStandardMaterial({ map: thatchTex, roughness: 0.92 });
  const stuccoMat = new THREE.MeshStandardMaterial({ color: 0xf7f2e8, roughness: 0.65 });
  const cushionMat = new THREE.MeshStandardMaterial({ color: 0x14b8a6, roughness: 0.78 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x174563,
    roughness: 0.15,
    metalness: 0.35,
    transparent: true,
    opacity: 0.75,
  });
  const villaLanternMat = new THREE.MeshStandardMaterial({
    color: 0xfff1c9,
    emissive: 0xffa62b,
    emissiveIntensity: 0.2,
    roughness: 0.25,
  });
  const reefRockMat = new THREE.MeshStandardMaterial({ color: 0x4d5f5e, roughness: 0.94 });
  const caveRockMat = new THREE.MeshStandardMaterial({ color: 0x2c424d, roughness: 0.95 });
  const glowSpongeMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.65,
    roughness: 0.45,
  });

  disposables.push(
    woodMat,
    pilingMat,
    thatchMat,
    stuccoMat,
    cushionMat,
    glassMat,
    villaLanternMat,
    reefRockMat,
    caveRockMat,
    glowSpongeMat
  );

  // =========================================================================
  // 1. MALDIVES OVERWATER BUNGALOW VILLA & JETTY (20.5, 0, 16.5)
  // =========================================================================
  const villaGroup = new THREE.Group();
  villaGroup.position.set(OVERWATER_VILLA_POS.x, 0, OVERWATER_VILLA_POS.z);
  villaGroup.rotation.y = -0.58;

  const deckY = 1.68;
  const floorDepth = getSeabedHeight(OVERWATER_VILLA_POS.x, OVERWATER_VILLA_POS.z);
  const pilingHeight = deckY - floorDepth + 0.8;

  // Wooden stilts anchored right down into the sunlit coral white sand!
  const pilingGeo = new THREE.CylinderGeometry(0.14, 0.17, pilingHeight, 8);
  disposables.push(pilingGeo);
  const pilingCoords: [number, number][] = [
    [-3.1, -2.7],
    [0, -2.7],
    [3.1, -2.7],
    [-3.1, 0],
    [3.1, 0],
    [-3.1, 2.7],
    [0, 2.7],
    [3.1, 2.7],
    [-1.1, 5.2],
    [1.1, 5.2],
    [-1.1, 8.4],
    [1.1, 8.4],
  ];
  for (const [px, pz] of pilingCoords) {
    const pile = new THREE.Mesh(pilingGeo, pilingMat);
    pile.position.set(px, deckY - pilingHeight * 0.5, pz);
    villaGroup.add(pile);
  }

  // Main wooden sun deck + connecting boardwalk jetty
  const mainDeck = new THREE.Mesh(new THREE.BoxGeometry(7.0, 0.24, 6.2), woodMat);
  mainDeck.position.set(0, deckY, 0);
  mainDeck.receiveShadow = true;
  const jettyDeck = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.2, 6.8), woodMat);
  jettyDeck.position.set(0, deckY - 0.02, 6.2);
  villaGroup.add(mainDeck, jettyDeck);

  // Thatched villa suite structure
  const suiteBody = new THREE.Mesh(new THREE.BoxGeometry(4.8, 2.55, 3.8), stuccoMat);
  suiteBody.position.set(0, deckY + 1.38, -0.75);
  suiteBody.castShadow = true;
  const patioDoor = new THREE.Mesh(new THREE.BoxGeometry(3.1, 2.05, 0.12), glassMat);
  patioDoor.position.set(0, deckY + 1.15, 1.18);
  villaGroup.add(suiteBody, patioDoor);

  // Iconic pyramidal Maldivian palm-thatch pitched roof
  const roofGeo = new THREE.ConeGeometry(4.55, 2.35, 4);
  roofGeo.rotateY(Math.PI / 4);
  disposables.push(roofGeo);
  const roof = new THREE.Mesh(roofGeo, thatchMat);
  roof.position.set(0, deckY + 3.72, -0.65);
  roof.castShadow = true;
  villaGroup.add(roof);

  // Sun deck loungers with turquoise cushions
  for (const lx of [-1.45, 1.45]) {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.16, 1.85), woodMat);
    frame.position.set(lx, deckY + 0.2, 2.05);
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.09, 1.75), cushionMat);
    pad.position.set(lx, deckY + 0.31, 2.05);
    villaGroup.add(frame, pad);
  }

  // Wooden stair ladder descending straight into the turquoise lagoon
  const stairGroup = new THREE.Group();
  stairGroup.position.set(-2.35, deckY - 0.95, 3.15);
  stairGroup.rotation.x = 0.25;
  for (const sx of [-0.36, 0.36]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.5, 0.1), woodMat);
    rail.position.x = sx;
    stairGroup.add(rail);
  }
  for (let s = 0; s < 5; s++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.07, 0.24), woodMat);
    step.position.y = -0.95 + s * 0.44;
    stairGroup.add(step);
  }
  villaGroup.add(stairGroup);

  // Warm deck lanterns (glow richly at dusk/night!)
  const villaLight = new THREE.PointLight(0xffb85c, 0, 22, 1.5);
  villaLight.position.set(0, deckY + 2.2, 2.2);
  villaGroup.add(villaLight);
  for (const lx of [-2.8, 2.8]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.95, 6), pilingMat);
    post.position.set(lx, deckY + 0.55, 2.8);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), villaLanternMat);
    bulb.position.set(lx, deckY + 1.08, 2.8);
    villaGroup.add(post, bulb);
  }
  root.add(villaGroup);

  // =========================================================================
  // 2. HANIFARU MANTA CLEANING STATION BOMMIE (14.5, y, -4.5)
  // =========================================================================
  const cleanGroup = new THREE.Group();
  const cleanFloor = getSeabedHeight(CLEANING_STATION_POS.x, CLEANING_STATION_POS.z);
  cleanGroup.position.set(CLEANING_STATION_POS.x, cleanFloor, CLEANING_STATION_POS.z);

  // Sculpted tiered coral bommie pinnacle
  const baseMound = new THREE.Mesh(new THREE.DodecahedronGeometry(3.2, 1), reefRockMat);
  baseMound.scale.set(1.25, 0.72, 1.15);
  baseMound.position.y = 1.15;
  const upperCrown = new THREE.Mesh(new THREE.DodecahedronGeometry(1.95, 1), reefRockMat);
  upperCrown.scale.set(1.08, 0.86, 1.02);
  upperCrown.position.set(0.25, 2.55, -0.15);
  cleanGroup.add(baseMound, upperCrown);

  // Crowned with vibrant coral table discs & sea fans!
  const fanColors = [0xf43f5e, 0xf59e0b, 0xa855f7, 0x14b8a6];
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    const fan = createGorgonianSeaFan(fanColors[i % fanColors.length]);
    fan.position.set(Math.cos(ang) * 1.9, 1.85 + (i % 2) * 0.75, Math.sin(ang) * 1.7);
    fan.rotation.y = ang + Math.PI * 0.5;
    fan.rotation.z = 0.28;
    fan.scale.setScalar(0.85 + (i % 3) * 0.18);
    cleanGroup.add(fan);
  }

  // Shimmering school of 28 iridescent blue-gold Cleaner Wrasse hovering around the cleaning bommie!
  const cleanerCount = 28;
  const cleanerGeo = new THREE.ConeGeometry(0.055, 0.24, 5);
  cleanerGeo.rotateX(Math.PI / 2);
  const cleanerMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.45,
    roughness: 0.25,
    metalness: 0.35,
  });
  disposables.push(cleanerGeo, cleanerMat);
  const cleanerMesh = new THREE.InstancedMesh(cleanerGeo, cleanerMat, cleanerCount);
  cleanerMesh.frustumCulled = false;
  cleanGroup.add(cleanerMesh);
  root.add(cleanGroup);

  // =========================================================================
  // 3. MALDIVES BLUE HOLE UNDERWATER CAVERN & SKYLIGHT (-20.5, y, -15.5)
  // =========================================================================
  const caveGroup = new THREE.Group();
  const caveFloor = getSeabedHeight(BLUE_HOLE_POS.x, BLUE_HOLE_POS.z);
  caveGroup.position.set(BLUE_HOLE_POS.x, caveFloor, BLUE_HOLE_POS.z);

  // Sculpted limestone ring wall + overhanging skylight roof framing a vertical sunbeam!
  const wallCount = 12;
  for (let i = 0; i < wallCount; i++) {
    const a = (i / wallCount) * Math.PI * 2;
    // Leave a wide dramatic diver swim-through entrance facing the main lagoon (+X/+Z)!
    if (a > 0.25 && a < 1.35) continue;
    const r = 6.2;
    const pillarH = 6.8 + Math.sin(i * 1.7) * 1.2;
    const col = new THREE.Mesh(new THREE.DodecahedronGeometry(2.45, 1), caveRockMat);
    col.position.set(Math.cos(a) * r, pillarH * 0.45, Math.sin(a) * r);
    col.scale.set(1.15, pillarH * 0.42, 1.15);
    col.rotation.set(i * 0.3, a, i * 0.2);
    caveGroup.add(col);
  }

  // Cavern skylight rim ring overhead (open center aperture for vertical sunbeam!)
  const roofRing = new THREE.Mesh(new THREE.TorusGeometry(4.8, 1.55, 8, 16), caveRockMat);
  roofRing.rotation.x = Math.PI / 2;
  roofRing.position.y = 6.9;
  roofRing.scale.set(1.1, 1.0, 0.72);
  caveGroup.add(roofRing);

  // Dramatic vertical volumetric skylight sunbeam pouring straight down into the Blue Hole
  const beamGeo = new THREE.CylinderGeometry(2.2, 4.1, 12.5, 16, 1, true);
  disposables.push(beamGeo);
  const caveBeam = new THREE.Mesh(beamGeo, godRayMaterial);
  caveBeam.position.set(0, 6.0, 0);
  caveGroup.add(caveBeam);

  // Bioluminescent azure cave sponges glowing softly inside the cavern shadows
  for (let i = 0; i < 8; i++) {
    const a = 1.6 + (i / 8) * 4.4;
    const sp = new THREE.Mesh(new THREE.DodecahedronGeometry(0.45 + (i % 3) * 0.16, 1), glowSpongeMat);
    sp.position.set(Math.cos(a) * 4.6, 1.4 + (i % 3) * 1.3, Math.sin(a) * 4.6);
    caveGroup.add(sp);
  }
  root.add(caveGroup);

  // =========================================================================
  // 4. RASDHOO DEEP BLUE DROP-OFF WALL (-14.0, y, -31.0)
  // =========================================================================
  const wallGroup = new THREE.Group();
  const wallFloor = getSeabedHeight(RASDHOO_DROPOFF_POS.x, RASDHOO_DROPOFF_POS.z);
  wallGroup.position.set(RASDHOO_DROPOFF_POS.x, wallFloor, RASDHOO_DROPOFF_POS.z);

  // Terraced vertical reef wall cliff buttresses facing out into the pelagic blue
  for (let i = 0; i < 7; i++) {
    const wx = -9.5 + i * 3.1;
    const wz = Math.sin(i * 0.85) * 1.8 - 2.5;
    const h = 8.5 + (i % 3) * 2.4;
    const buttress = new THREE.Mesh(new THREE.DodecahedronGeometry(2.6, 1), reefRockMat);
    buttress.position.set(wx, h * 0.45, wz);
    buttress.scale.set(1.15, h * 0.38, 0.95);
    buttress.rotation.set(0.15, i * 0.7, 0.1);
    wallGroup.add(buttress);

    // Giant vibrant gorgonian sea fans jutting horizontally out from the drop-off wall!
    const fan = createGorgonianSeaFan(i % 2 === 0 ? 0xf97316 : 0xd946ef);
    fan.position.set(wx, 3.2 + (i % 3) * 1.8, wz + 2.1);
    fan.rotation.x = Math.PI * 0.42;
    fan.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.25;
    fan.scale.setScalar(1.35 + (i % 2) * 0.35);
    wallGroup.add(fan);
  }
  root.add(wallGroup);

  // Per-frame subtle animation: cleaner wrasse orbiting the bommie & overwater villa lanterns
  const update = (_dt: number, elapsed: number, timePhase: TimePhase) => {
    // Orbit cleaner wrasse eagerly around the top of the Hanifaru cleaning bommie
    for (let i = 0; i < cleanerCount; i++) {
      const a = elapsed * (0.9 + (i % 5) * 0.18) + i * 0.65;
      const r = 1.65 + (i % 4) * 0.52 + Math.sin(elapsed * 1.6 + i) * 0.3;
      const y = 3.1 + Math.sin(elapsed * 2.1 + i * 1.3) * 0.95 + (i % 3) * 0.5;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      _pos.set(x, y, z);
      _euler.set(Math.sin(elapsed * 3.0 + i) * 0.15, -a, 0);
      _quat.setFromEuler(_euler);
      _scale.setScalar(0.85 + (i % 3) * 0.15);
      _mat4.compose(_pos, _quat, _scale);
      cleanerMesh.setMatrixAt(i, _mat4);
    }
    cleanerMesh.instanceMatrix.needsUpdate = true;

    // Warm Maldivian water-villa lanterns glow softly at dawn/dusk/night
    const warmGlow =
      timePhase === 'night' ? 1.0 : timePhase === 'dusk' || timePhase === 'dawn' ? 0.6 : 0.0;
    villaLanternMat.emissiveIntensity = 0.15 + warmGlow * 2.4;
    villaLight.intensity = warmGlow * 18.0;
  };

  const dispose = () => {
    disposables.forEach((d) => d.dispose());
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry?.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material?.dispose();
        }
      }
    });
  };

  return { group: root, update, dispose };
}
