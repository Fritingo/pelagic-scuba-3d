import * as THREE from 'three';
import type { MarineSpeciesEntry } from '../types/simulation';
import {
  getSeabedHeight,
  createBrainCoralTextures,
  createTurtleShellTexture,
  createWreckHullTexture,
  createSoftCircleTexture,
} from './terrain';

// Reusable scratch math objects for zero-GC animation loop
const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _euler = new THREE.Euler();
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _lookMat = new THREE.Matrix4();
const _wagQuat = new THREE.Quaternion();

// Seeded PRNG so the reef ecosystem layout is reproducible and balanced
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface MantaRig {
  group: THREE.Group;
  leftInner: THREE.Object3D;
  leftOuter: THREE.Object3D;
  rightInner: THREE.Object3D;
  rightOuter: THREE.Object3D;
  tail: THREE.Object3D;
  phase: number;
  orbitRadiusX: number;
  orbitRadiusZ: number;
  centerY: number;
  speed: number;
}

interface TurtleRig {
  group: THREE.Group;
  frontLeft: THREE.Object3D;
  frontRight: THREE.Object3D;
  rearLeft: THREE.Object3D;
  rearRight: THREE.Object3D;
  head: THREE.Object3D;
  phase: number;
  centerX: number;
  centerZ: number;
  radius: number;
  baseY: number;
  speed: number;
}

interface SharkRig {
  group: THREE.Group;
  tailPivot: THREE.Object3D;
  phase: number;
}

interface JellyfishRig {
  group: THREE.Group;
  bell: THREE.Object3D;
  tentacles: THREE.Object3D[];
  basePos: THREE.Vector3;
  phase: number;
}

interface FishBoid {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  schoolIdx: number;
  scale: number;
  phase: number;
}

interface BubbleParticle {
  pos: THREE.Vector3;
  velY: number;
  wobblePhase: number;
  baseRadius: number;
  age: number;
  maxAge: number;
  isDiverBubble: boolean;
}

interface KelpInstance {
  x: number;
  y: number;
  z: number;
  height: number;
  rotY: number;
  phase: number;
}

export interface EcosystemHandle {
  root: THREE.Group;
  mantaLead: THREE.Group;
  wreckPosition: THREE.Vector3;
  reefCenterPosition: THREE.Vector3;
  spawnDiverBubbles: (origin: THREE.Vector3, forward: THREE.Vector3) => void;
  getSpeciesLog: (diverPos: THREE.Vector3) => MarineSpeciesEntry[];
  getTargetPose: (
    id: string,
    outPos: THREE.Vector3,
    outDir: THREE.Vector3
  ) => { radius: number; label: string } | null;
  update: (dt: number, elapsed: number, diverPos: THREE.Vector3, sunDir: THREE.Vector3) => string | null;
  dispose: () => void;
}

/**
 * Creates a sculpted streamlined reef fish BufferGeometry with dorsal and forked caudal fins.
 */
function createReefFishGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0.45, 0.0); // nose
  shape.quadraticCurveTo(0.22, 0.22, -0.05, 0.24); // upper dorsal curve
  shape.lineTo(-0.22, 0.12);
  shape.lineTo(-0.46, 0.26); // upper forked tail fin
  shape.lineTo(-0.34, 0.0);
  shape.lineTo(-0.46, -0.24); // lower forked tail fin
  shape.lineTo(-0.22, -0.11);
  shape.quadraticCurveTo(0.05, -0.22, 0.45, 0.0); // belly back to nose

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  geo.center();
  // Rotate so +Z is forward for lookAt orientation
  geo.rotateY(-Math.PI / 2);
  return geo;
}

/**
 * Composite 8-part Giant Manta Ray (Manta birostris) with articulated flapping pectoral wings.
 */
function createMantaRay(phase: number, rx: number, rz: number, centerY: number, speed: number): MantaRig {
  const group = new THREE.Group();

  const dorsalMat = new THREE.MeshStandardMaterial({
    color: 0x16293d,
    roughness: 0.24,
    metalness: 0.12,
  });
  const ventralMat = new THREE.MeshStandardMaterial({
    color: 0xdbe8f0,
    roughness: 0.65,
    metalness: 0.02,
  });
  const markingMat = new THREE.MeshStandardMaterial({
    color: 0x8fb5cc,
    roughness: 0.45,
    metalness: 0.05,
  });

  // 1. Primary sculpted fuselage torso
  const bodyGeo = new THREE.SphereGeometry(0.62, 16, 12);
  bodyGeo.scale(1.0, 0.32, 1.85);
  const body = new THREE.Mesh(bodyGeo, dorsalMat);
  group.add(body);

  // 2. Ventral pale belly plate
  const bellyGeo = new THREE.SphereGeometry(0.56, 14, 10);
  bellyGeo.scale(0.95, 0.24, 1.72);
  const belly = new THREE.Mesh(bellyGeo, ventralMat);
  belly.position.y = -0.07;
  group.add(belly);

  // 3. Subtle white shoulder chevron markings
  const markGeo = new THREE.SphereGeometry(0.24, 10, 8);
  markGeo.scale(1.3, 0.16, 1.1);
  const markL = new THREE.Mesh(markGeo, markingMat);
  markL.position.set(-0.28, 0.14, 0.42);
  const markR = markL.clone();
  markR.position.x = 0.28;
  group.add(markL, markR);

  // Wing shape builder (swept triangular airfoil)
  const buildWingSegment = (w: number, zFront: number, zBack: number, thickness: number, mirror: number) => {
    const s = new THREE.Shape();
    s.moveTo(0, zFront);
    s.quadraticCurveTo(mirror * w * 0.55, zFront * 0.4, mirror * w, zBack * 0.15);
    s.lineTo(mirror * w * 0.92, zBack * 0.72);
    s.quadraticCurveTo(mirror * w * 0.4, zBack * 1.1, 0, zBack);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, {
      depth: thickness,
      bevelEnabled: true,
      bevelThickness: thickness * 0.45,
      bevelSize: 0.04,
      bevelSegments: 2,
    });
    g.rotateX(Math.PI / 2);
    return g;
  };

  // 4 & 5. Left & Right articulated inner + outer pectoral wings
  const leftInner = new THREE.Group();
  leftInner.position.set(-0.42, 0.02, 0.12);
  const liMesh = new THREE.Mesh(buildWingSegment(1.25, 0.65, -0.82, 0.09, -1), dorsalMat);
  leftInner.add(liMesh);
  const leftOuter = new THREE.Group();
  leftOuter.position.set(-1.18, 0, -0.15);
  const loMesh = new THREE.Mesh(buildWingSegment(1.15, 0.44, -0.52, 0.05, -1), dorsalMat);
  leftOuter.add(loMesh);
  leftInner.add(leftOuter);
  group.add(leftInner);

  const rightInner = new THREE.Group();
  rightInner.position.set(0.42, 0.02, 0.12);
  const riMesh = new THREE.Mesh(buildWingSegment(1.25, 0.65, -0.82, 0.09, 1), dorsalMat);
  rightInner.add(riMesh);
  const rightOuter = new THREE.Group();
  rightOuter.position.set(1.18, 0, -0.15);
  const roMesh = new THREE.Mesh(buildWingSegment(1.15, 0.44, -0.52, 0.05, 1), dorsalMat);
  rightOuter.add(roMesh);
  rightInner.add(rightOuter);
  group.add(rightInner);

  // 6. Twin curved cephalic feeding lobes at mouth front
  const lobeCurveL = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.34, -0.02, 0.92),
    new THREE.Vector3(-0.38, -0.06, 1.32),
    new THREE.Vector3(-0.24, -0.08, 1.56),
  ]);
  const lobeL = new THREE.Mesh(new THREE.TubeGeometry(lobeCurveL, 8, 0.065, 6, false), dorsalMat);
  const lobeCurveR = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.34, -0.02, 0.92),
    new THREE.Vector3(0.38, -0.06, 1.32),
    new THREE.Vector3(0.24, -0.08, 1.56),
  ]);
  const lobeR = new THREE.Mesh(new THREE.TubeGeometry(lobeCurveR, 8, 0.065, 6, false), dorsalMat);
  group.add(lobeL, lobeR);

  // 7. Small dorsal ridge fin near tail base
  const dFin = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.24, 4), dorsalMat);
  dFin.position.set(0, 0.14, -0.92);
  dFin.rotation.x = -0.5;
  group.add(dFin);

  // 8. Long slender whip tail
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0, -1.05);
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -0.04, -0.95),
    new THREE.Vector3(0, -0.09, -2.05),
  ]);
  const tailMesh = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 10, 0.032, 6, false), dorsalMat);
  tailPivot.add(tailMesh);
  group.add(tailPivot);

  return {
    group,
    leftInner,
    leftOuter,
    rightInner,
    rightOuter,
    tail: tailPivot,
    phase,
    orbitRadiusX: rx,
    orbitRadiusZ: rz,
    centerY,
    speed,
  };
}

/**
 * Composite 10-part Green Sea Turtle (Chelonia mydas) with scute carapace texture & swimming flippers.
 */
function createSeaTurtle(
  shellTex: THREE.Texture,
  phase: number,
  centerX: number,
  centerZ: number,
  radius: number,
  baseY: number,
  speed: number
): TurtleRig {
  const group = new THREE.Group();

  const shellMat = new THREE.MeshStandardMaterial({
    map: shellTex,
    roughness: 0.42,
    metalness: 0.06,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0x5c5b3b,
    roughness: 0.72,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0x5d7252,
    roughness: 0.62,
  });
  const plastronMat = new THREE.MeshStandardMaterial({
    color: 0xd9cfa3,
    roughness: 0.78,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x0b0f14,
    roughness: 0.12,
    metalness: 0.2,
  });

  // 1. Sculpted domed carapace
  const shellGeo = new THREE.SphereGeometry(0.55, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56);
  shellGeo.scale(0.88, 0.56, 1.24);
  const shell = new THREE.Mesh(shellGeo, shellMat);
  group.add(shell);

  // 2. Beveled carapace rim ring
  const rimGeo = new THREE.TorusGeometry(0.52, 0.055, 8, 22);
  rimGeo.rotateX(Math.PI / 2);
  rimGeo.scale(0.88, 1, 1.22);
  const rim = new THREE.Mesh(rimGeo, rimMat);
  rim.position.y = -0.02;
  group.add(rim);

  // 3. Pale plastron belly
  const bellyGeo = new THREE.SphereGeometry(0.49, 14, 10);
  bellyGeo.scale(0.82, 0.18, 1.15);
  const belly = new THREE.Mesh(bellyGeo, plastronMat);
  belly.position.y = -0.08;
  group.add(belly);

  // 4 & 5. Articulated neck + head + glossy eyes
  const head = new THREE.Group();
  head.position.set(0, 0.02, 0.64);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.24, 10), skinMat);
  neck.rotation.x = Math.PI / 2;
  head.add(neck);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.145, 12, 10), skinMat);
  skull.scale.set(0.92, 0.85, 1.28);
  skull.position.set(0, 0.02, 0.18);
  head.add(skull);

  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), eyeMat);
  eyeL.position.set(-0.11, 0.05, 0.25);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.11;
  head.add(eyeL, eyeR);
  group.add(head);

  // 6 & 7. Sweeping paddle-shaped front flippers
  const makeFlipper = (len: number, width: number, mirror: number) => {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.quadraticCurveTo(mirror * len * 0.45, width * 0.6, mirror * len, -width * 0.1);
    s.quadraticCurveTo(mirror * len * 0.55, -width * 0.85, 0, -width * 0.35);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, {
      depth: 0.04,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.02,
      bevelSegments: 2,
    });
    g.rotateX(Math.PI / 2);
    return new THREE.Mesh(g, skinMat);
  };

  const frontLeft = new THREE.Group();
  frontLeft.position.set(-0.36, -0.02, 0.38);
  frontLeft.add(makeFlipper(0.76, 0.28, -1));
  group.add(frontLeft);

  const frontRight = new THREE.Group();
  frontRight.position.set(0.36, -0.02, 0.38);
  frontRight.add(makeFlipper(0.76, 0.28, 1));
  group.add(frontRight);

  // 8 & 9. Rear steering flippers
  const rearLeft = new THREE.Group();
  rearLeft.position.set(-0.24, -0.05, -0.52);
  rearLeft.add(makeFlipper(0.38, 0.22, -1));
  group.add(rearLeft);

  const rearRight = new THREE.Group();
  rearRight.position.set(0.24, -0.05, -0.52);
  rearRight.add(makeFlipper(0.38, 0.22, 1));
  group.add(rearRight);

  // 10. Short tail
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.22, 6), skinMat);
  tail.rotation.x = -Math.PI / 2;
  tail.position.set(0, -0.04, -0.68);
  group.add(tail);

  group.scale.setScalar(1.18);

  return {
    group,
    frontLeft,
    frontRight,
    rearLeft,
    rearRight,
    head,
    phase,
    centerX,
    centerZ,
    radius,
    baseY,
    speed,
  };
}

/**
 * Composite 9-part Blacktip Reef Shark patrolling the reef drop-off edge.
 */
function createReefShark(): SharkRig {
  const group = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x627786,
    roughness: 0.28,
    metalness: 0.16,
  });
  const bellyMat = new THREE.MeshStandardMaterial({
    color: 0xdce6ed,
    roughness: 0.55,
  });
  const blackTipMat = new THREE.MeshStandardMaterial({
    color: 0x11171f,
    roughness: 0.38,
  });

  // 1. Hydrodynamic fusiform fuselage via LatheGeometry
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.005, 1.55), // snout tip
    new THREE.Vector2(0.16, 1.22),
    new THREE.Vector2(0.28, 0.65),
    new THREE.Vector2(0.32, 0.1),
    new THREE.Vector2(0.24, -0.6),
    new THREE.Vector2(0.11, -1.25),
    new THREE.Vector2(0.04, -1.65),
  ];
  const bodyGeo = new THREE.LatheGeometry(profile, 16);
  bodyGeo.rotateX(Math.PI / 2);
  bodyGeo.scale(0.92, 1.0, 1.0);
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  group.add(body);

  // 2. Lighter ventral belly highlight
  const bellyGeo = new THREE.SphereGeometry(0.28, 12, 10);
  bellyGeo.scale(0.84, 0.45, 3.3);
  const belly = new THREE.Mesh(bellyGeo, bellyMat);
  belly.position.set(0, -0.14, 0.12);
  group.add(belly);

  // Fin extrusion helper
  const makeFin = (pts: [number, number][], depth: number, mat: THREE.Material) => {
    const s = new THREE.Shape();
    s.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, {
      depth,
      bevelEnabled: true,
      bevelThickness: depth * 0.4,
      bevelSize: 0.015,
      bevelSegments: 2,
    });
    g.center();
    return new THREE.Mesh(g, mat);
  };

  // 3. Tall primary dorsal fin + blacktip accent
  const dorsal = makeFin(
    [
      [0.32, 0],
      [-0.18, 0.56],
      [-0.28, 0],
    ],
    0.04,
    bodyMat
  );
  dorsal.rotation.y = Math.PI / 2;
  dorsal.position.set(0, 0.42, 0.15);
  group.add(dorsal);

  const dorsalTip = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.18, 5), blackTipMat);
  dorsalTip.position.set(0, 0.64, -0.02);
  dorsalTip.rotation.x = -0.35;
  group.add(dorsalTip);

  // 4. Secondary dorsal fin
  const dorsal2 = makeFin(
    [
      [0.14, 0],
      [-0.08, 0.2],
      [-0.12, 0],
    ],
    0.025,
    bodyMat
  );
  dorsal2.rotation.y = Math.PI / 2;
  dorsal2.position.set(0, 0.19, -0.95);
  group.add(dorsal2);

  // 5 & 6. Sweeping pectoral fins
  const pecL = makeFin(
    [
      [0, 0.2],
      [-0.82, -0.18],
      [-0.28, -0.34],
      [0, -0.16],
    ],
    0.03,
    bodyMat
  );
  pecL.rotation.x = Math.PI / 2;
  pecL.rotation.z = 0.12;
  pecL.position.set(-0.46, -0.16, 0.35);
  group.add(pecL);

  const pecR = makeFin(
    [
      [0, 0.2],
      [0.82, -0.18],
      [0.28, -0.34],
      [0, -0.16],
    ],
    0.03,
    bodyMat
  );
  pecR.rotation.x = Math.PI / 2;
  pecR.rotation.z = -0.12;
  pecR.position.set(0.46, -0.16, 0.35);
  group.add(pecR);

  // 7. Eyes
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), blackTipMat);
  eyeL.position.set(-0.18, 0.04, 1.08);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.18;
  group.add(eyeL, eyeR);

  // 8 & 9. Articulated asymmetrical heterocercal caudal tail fin
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.0, -1.42);
  const tailFin = makeFin(
    [
      [0.14, 0.06],
      [-0.58, 0.62],
      [-0.32, 0.0],
      [-0.42, -0.36],
      [0.12, -0.06],
    ],
    0.03,
    bodyMat
  );
  tailFin.rotation.y = Math.PI / 2;
  tailFin.position.set(0, 0.08, -0.32);
  tailPivot.add(tailFin);
  group.add(tailPivot);

  group.scale.setScalar(1.25);

  return { group, tailPivot, phase: 0 };
}

/**
 * Composite 7-part Bioluminescent Moon Jellyfish drifting in the deep canyon.
 */
function createJellyfish(basePos: THREE.Vector3, phase: number): JellyfishRig {
  const group = new THREE.Group();
  group.position.copy(basePos);

  const bellMat = new THREE.MeshStandardMaterial({
    color: 0xa6e8ff,
    emissive: 0x3482b8,
    emissiveIntensity: 0.65,
    roughness: 0.15,
    transparent: true,
    opacity: 0.56,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xf7b2ff,
    emissive: 0xd966ff,
    emissiveIntensity: 0.9,
    roughness: 0.3,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const tentacleMat = new THREE.MeshStandardMaterial({
    color: 0x9cdcf7,
    emissive: 0x2d6d9e,
    emissiveIntensity: 0.45,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });

  // 1. Sculpted bell dome via LatheGeometry
  const bellPts = [
    new THREE.Vector2(0.0, 0.36),
    new THREE.Vector2(0.24, 0.33),
    new THREE.Vector2(0.42, 0.16),
    new THREE.Vector2(0.46, -0.02),
    new THREE.Vector2(0.41, -0.07),
  ];
  const bell = new THREE.Mesh(new THREE.LatheGeometry(bellPts, 18), bellMat);
  group.add(bell);

  // 2. Inner glowing horseshoe gonad ring
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.04, 8, 16), coreMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.18;
  bell.add(ring);

  // 3..7. 5 trailing curved oral arms & tentacles
  const tentacles: THREE.Object3D[] = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const r = i === 0 ? 0.04 : 0.24;
    const len = i === 0 ? 1.05 : 1.35 + (i % 2) * 0.25;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(Math.cos(a) * 0.08, -len * 0.35, Math.sin(a) * 0.08),
      new THREE.Vector3(-Math.cos(a) * 0.06, -len * 0.72, -Math.sin(a) * 0.06),
      new THREE.Vector3(Math.cos(a) * 0.05, -len, Math.sin(a) * 0.05),
    ]);
    const tMesh = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 10, i === 0 ? 0.036 : 0.016, 5, false),
      tentacleMat
    );
    tMesh.position.set(Math.cos(a) * r, -0.02, Math.sin(a) * r);
    group.add(tMesh);
    tentacles.push(tMesh);
  }

  return { group, bell, tentacles, basePos: basePos.clone(), phase };
}

/**
 * Composite 11-part Sunken Research Vessel grounded cleanly on the deep canyon slope.
 */
function createShipwreck(wreckTex: THREE.Texture): { group: THREE.Group; pos: THREE.Vector3 } {
  const group = new THREE.Group();
  const wx = 5.5;
  const wz = -29.5;
  const wy = getSeabedHeight(wx, wz);

  const hullMat = new THREE.MeshStandardMaterial({
    map: wreckTex,
    roughness: 0.86,
    metalness: 0.14,
  });
  const rustSteelMat = new THREE.MeshStandardMaterial({
    color: 0x4d3428,
    roughness: 0.76,
    metalness: 0.38,
  });
  const cabinMat = new THREE.MeshStandardMaterial({
    color: 0x5c6b66,
    roughness: 0.82,
    metalness: 0.15,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xb58d3d,
    roughness: 0.32,
    metalness: 0.86,
  });
  const darkVoidMat = new THREE.MeshStandardMaterial({
    color: 0x07131d,
    roughness: 0.95,
  });
  const encrustMat = new THREE.MeshStandardMaterial({
    color: 0x356e57,
    roughness: 0.92,
  });

  // 1. Sculpted hull cross-section extruded along ship length
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-2.1, 1.35);
  hullShape.lineTo(2.1, 1.35);
  hullShape.quadraticCurveTo(2.2, -0.3, 1.1, -1.15);
  hullShape.lineTo(-1.1, -1.15);
  hullShape.quadraticCurveTo(-2.2, -0.3, -2.1, 1.35);
  const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 9.2,
    bevelEnabled: true,
    bevelThickness: 0.25,
    bevelSize: 0.15,
    bevelSegments: 2,
  });
  hullGeo.center();
  const hull = new THREE.Mesh(hullGeo, hullMat);
  hull.position.y = 1.05;
  group.add(hull);

  // 2. Pointed bow prow
  const bowGeo = new THREE.ConeGeometry(2.05, 3.6, 5);
  bowGeo.rotateX(Math.PI / 2);
  bowGeo.scale(1.0, 0.72, 1.0);
  const bow = new THREE.Mesh(bowGeo, hullMat);
  bow.position.set(0, 1.25, 6.2);
  group.add(bow);

  // 3. Weathered timber deck planking
  const deck = new THREE.Mesh(new THREE.BoxGeometry(3.85, 0.18, 9.0), rustSteelMat);
  deck.position.set(0, 2.38, 0.1);
  group.add(deck);

  // 4 & 5. Gunwale railings left & right
  const railL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.45, 8.9), hullMat);
  railL.position.set(-1.95, 2.66, 0.1);
  const railR = railL.clone();
  railR.position.x = 1.95;
  group.add(railL, railR);

  // 6. Wheelhouse pilot cabin
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.55, 2.1, 3.1), cabinMat);
  cabin.position.set(0, 3.45, -1.4);
  group.add(cabin);

  // 7. Overhanging wheelhouse roof visor
  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.18, 3.55), rustSteelMat);
  roof.position.set(0, 4.55, -1.32);
  group.add(roof);

  // 8. Recessed dark bridge windows + brass porthole rims
  const bridgeWin = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.72, 0.14), darkVoidMat);
  bridgeWin.position.set(0, 3.75, 0.12);
  group.add(bridgeWin);

  for (let i = -1; i <= 1; i += 2) {
    const portholeFrame = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.055, 8, 16), brassMat);
    portholeFrame.rotation.y = Math.PI / 2;
    portholeFrame.position.set(i * 1.29, 3.65, -1.5);
    const portholeInner = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.08, 12), darkVoidMat);
    portholeInner.rotation.z = Math.PI / 2;
    portholeInner.position.set(i * 1.26, 3.65, -1.5);
    group.add(portholeFrame, portholeInner);
  }

  // 9. Tilted communication mast & cross spar
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.13, 4.6, 8), rustSteelMat);
  mast.position.set(0, 6.2, -0.5);
  mast.rotation.z = 0.14;
  const spar = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 8), rustSteelMat);
  spar.rotation.z = Math.PI / 2;
  spar.position.set(0.2, 7.2, -0.5);
  group.add(mast, spar);

  // 10. Corroded 3-blade brass propeller + rudder at stern
  const propHub = new THREE.Group();
  propHub.position.set(0, 0.45, -4.95);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.42, 10), brassMat);
  hub.rotation.x = Math.PI / 2;
  propHub.add(hub);
  for (let b = 0; b < 3; b++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.72, 0.05), brassMat);
    const ang = (b / 3) * Math.PI * 2;
    blade.position.set(Math.cos(ang) * 0.36, Math.sin(ang) * 0.36, 0);
    blade.rotation.z = ang - Math.PI / 2;
    blade.rotation.y = 0.35;
    propHub.add(blade);
  }
  group.add(propHub);

  // 11. Encrusted reef coral & algae mounds growing on the deck
  for (let i = 0; i < 4; i++) {
    const mound = new THREE.Mesh(new THREE.DodecahedronGeometry(0.45 + i * 0.12, 1), encrustMat);
    mound.scale.set(1.4, 0.55, 1.1);
    mound.position.set(-1.0 + i * 0.7, 2.52, 2.2 - i * 0.6);
    group.add(mound);
  }

  // Ground cleanly into the deep sandy slope with dramatic shipwreck list
  group.position.set(wx, wy - 0.35, wz);
  group.rotation.set(0.14, -0.62, -0.26);

  return { group, pos: new THREE.Vector3(wx, wy + 2.5, wz) };
}

/**
 * Composite 9-boulder natural coral limestone swim-through archway.
 */
function createCoralArch(): THREE.Group {
  const arch = new THREE.Group();
  const cx = -2.2;
  const cz = -12.5;
  const baseLeftY = getSeabedHeight(cx - 5.2, cz);
  const baseRightY = getSeabedHeight(cx + 5.2, cz);

  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x566461,
    roughness: 0.94,
    metalness: 0.04,
  });
  const mossMat = new THREE.MeshStandardMaterial({
    color: 0x3b6e5c,
    roughness: 0.9,
  });

  const segments = 9;
  for (let i = 0; i < segments; i++) {
    const t = i / (segments - 1);
    const angle = Math.PI * (1 - t);
    const rx = Math.cos(angle) * 5.2;
    const ry = Math.sin(angle) * 5.0;
    const baseBlend = baseLeftY * (1 - t) + baseRightY * t;

    const radius = i === 0 || i === segments - 1 ? 2.15 : 1.45 + Math.sin(t * Math.PI) * 0.35;
    const geo = new THREE.DodecahedronGeometry(radius, 1);
    const boulder = new THREE.Mesh(geo, i % 3 === 1 ? mossMat : rockMat);
    boulder.position.set(cx + rx, baseBlend + ry + 0.35, cz + Math.sin(i * 1.3) * 0.45);
    boulder.scale.set(1.15, 0.88, 1.32);
    boulder.rotation.set(i * 0.5, i * 0.9, angle - Math.PI / 2);
    arch.add(boulder);
  }
  return arch;
}

/**
 * Creates a branching Staghorn Coral cluster using curved TubeGeometry antlers.
 */
function createStaghornCoral(colorHex: number, rand: () => number): THREE.Group {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.78,
    metalness: 0.03,
  });

  const branches = 6 + Math.floor(rand() * 4);
  for (let i = 0; i < branches; i++) {
    const angle = (i / branches) * Math.PI * 2 + rand() * 0.4;
    const h = 0.75 + rand() * 0.95;
    const spread = 0.35 + rand() * 0.55;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(Math.cos(angle) * spread * 0.45, h * 0.45, Math.sin(angle) * spread * 0.45),
      new THREE.Vector3(Math.cos(angle) * spread, h, Math.sin(angle) * spread),
    ]);
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 6, 0.065, 6, false), mat);
    group.add(mesh);

    // Secondary fork tip
    const subAngle = angle + (rand() - 0.5) * 1.1;
    const subCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(angle) * spread * 0.45, h * 0.45, Math.sin(angle) * spread * 0.45),
      new THREE.Vector3(Math.cos(subAngle) * spread * 0.85, h * 0.88, Math.sin(subAngle) * spread * 0.85),
    ]);
    const subMesh = new THREE.Mesh(new THREE.TubeGeometry(subCurve, 4, 0.048, 5, false), mat);
    group.add(subMesh);
  }
  return group;
}

/**
 * Creates a tiered Table Coral using LatheGeometry plates.
 */
function createTableCoral(colorHex: number): THREE.Group {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.82,
    metalness: 0.02,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xf7e7ce,
    roughness: 0.72,
  });

  const tiers = [
    { r: 1.05, y: 0.55, ox: 0, oz: 0 },
    { r: 0.72, y: 0.88, ox: 0.35, oz: -0.22 },
    { r: 0.58, y: 0.38, ox: -0.42, oz: 0.28 },
  ];

  // Central coral pedestal stalk
  const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 0.6, 8), mat);
  stalk.position.y = 0.28;
  group.add(stalk);

  for (const t of tiers) {
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(t.r, t.r * 0.75, 0.11, 14), mat);
    plate.position.set(t.ox, t.y, t.oz);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(t.r * 0.96, 0.035, 6, 16), rimMat);
    lip.rotation.x = Math.PI / 2;
    lip.position.set(t.ox, t.y + 0.03, t.oz);
    group.add(plate, lip);
  }
  return group;
}

/**
 * Creates a cluster of hollow fluted Tube Sponges.
 */
function createTubeSponges(colorHex: number, rand: () => number): THREE.Group {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.88,
    side: THREE.DoubleSide,
  });

  const count = 4 + Math.floor(rand() * 3);
  for (let i = 0; i < count; i++) {
    const h = 0.55 + rand() * 0.85;
    const rTop = 0.1 + rand() * 0.07;
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rTop * 0.75, h, 9, 1, true), mat);
    const a = (i / count) * Math.PI * 2;
    const dist = 0.12 + rand() * 0.2;
    tube.position.set(Math.cos(a) * dist, h * 0.45, Math.sin(a) * dist);
    tube.rotation.set((rand() - 0.5) * 0.32, 0, (rand() - 0.5) * 0.32);
    group.add(tube);
  }
  return group;
}

/**
 * Builds the entire underwater coral reef ecosystem, marine creatures, schools, kelp, and volumetric sunbeams.
 */
export function buildMarineEcosystem(
  maxAnisotropy: number,
  godRayMaterial: THREE.Material,
  quality: 'high' | 'medium' | 'eco'
): EcosystemHandle {
  const root = new THREE.Group();
  const rand = mulberry32(42077);
  const disposables: { dispose: () => void }[] = [];

  const brainTex = createBrainCoralTextures(maxAnisotropy);
  const turtleTex = createTurtleShellTexture(maxAnisotropy);
  const wreckTex = createWreckHullTexture(maxAnisotropy);
  const bubbleTex = createSoftCircleTexture(true);
  const snowTex = createSoftCircleTexture(false);
  disposables.push(
    brainTex.map,
    brainTex.bumpMap,
    turtleTex,
    wreckTex,
    bubbleTex,
    snowTex
  );

  // --- 1. Natural Limestone Swim-Through Archway ---
  const arch = createCoralArch();
  root.add(arch);

  // --- 2. Sunken Research Vessel (Deep Canyon Landmark) ---
  const wreck = createShipwreck(wreckTex);
  root.add(wreck.group);

  // --- 3. Reef Boulders (InstancedMesh with per-instance color tint & grounded Y) ---
  const boulderCount = quality === 'eco' ? 38 : 65;
  const boulderGeo = new THREE.DodecahedronGeometry(1.0, 1);
  const boulderMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.93,
    metalness: 0.03,
  });
  disposables.push(boulderGeo, boulderMat);
  const boulders = new THREE.InstancedMesh(boulderGeo, boulderMat, boulderCount);
  const rockColor = new THREE.Color();
  for (let i = 0; i < boulderCount; i++) {
    const angle = rand() * Math.PI * 2;
    const radius = 6.5 + rand() * 38;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius - 5;
    // Keep the immediate starting swim lane clear
    if (Math.hypot(x, z - 6) < 5.5) continue;
    const y = getSeabedHeight(x, z);
    const sx = 0.8 + rand() * 2.1;
    const sy = 0.55 + rand() * 1.45;
    const sz = 0.8 + rand() * 2.0;
    _pos.set(x, y + sy * 0.25, z);
    _euler.set(rand() * 0.5, rand() * Math.PI * 2, rand() * 0.5);
    _quat.setFromEuler(_euler);
    _scale.set(sx, sy, sz);
    _mat4.compose(_pos, _quat, _scale);
    boulders.setMatrixAt(i, _mat4);
    rockColor.setHSL(0.45 + (rand() - 0.5) * 0.08, 0.14 + rand() * 0.1, 0.28 + rand() * 0.16);
    boulders.setColorAt(i, rockColor);
  }
  boulders.instanceMatrix.needsUpdate = true;
  if (boulders.instanceColor) boulders.instanceColor.needsUpdate = true;
  boulders.computeBoundingSphere();
  root.add(boulders);

  // --- 4. Vibrant Coral Reef Garden (Staghorn, Table, Brain, Tube Sponges) ---
  const coralPalette = [0xe86f51, 0xf28482, 0xe9c46a, 0xa855f7, 0x2ec4b6, 0xf4a261, 0xd946ef];
  const brainMat = new THREE.MeshStandardMaterial({
    map: brainTex.map,
    bumpMap: brainTex.bumpMap,
    bumpScale: 0.18,
    roughness: 0.78,
  });
  const brainGeo = new THREE.SphereGeometry(0.75, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62);
  disposables.push(brainMat, brainGeo);

  const coralClusters = quality === 'eco' ? 32 : 52;
  for (let i = 0; i < coralClusters; i++) {
    // Cluster corals naturally along the sunny reef ridges and lagoon edges
    const zone = i % 3;
    let cx = 0;
    let cz = 0;
    if (zone === 0) {
      cx = -16 + rand() * 14;
      cz = -14 + rand() * 24;
    } else if (zone === 1) {
      cx = 3 + rand() * 16;
      cz = -14 + rand() * 24;
    } else {
      cx = -9 + rand() * 18;
      cz = -4 + rand() * 14;
    }
    const cy = getSeabedHeight(cx, cz);
    if (cy < -16.5) continue;

    const kind = i % 4;
    const hex = coralPalette[Math.floor(rand() * coralPalette.length)];
    let coralObj: THREE.Object3D;

    if (kind === 0) {
      coralObj = createStaghornCoral(hex, rand);
    } else if (kind === 1) {
      coralObj = createTableCoral(hex);
    } else if (kind === 2) {
      const m = new THREE.Mesh(brainGeo, brainMat);
      m.scale.set(0.75 + rand() * 0.75, 0.55 + rand() * 0.5, 0.75 + rand() * 0.75);
      coralObj = m;
    } else {
      coralObj = createTubeSponges(hex, rand);
    }

    coralObj.position.set(cx, cy - 0.08, cz);
    coralObj.rotation.y = rand() * Math.PI * 2;
    const s = 0.75 + rand() * 0.65;
    coralObj.scale.multiplyScalar(s);
    root.add(coralObj);
  }

  // --- 5. Swaying Giant Kelp & Seagrass Meadow (InstancedMesh) ---
  const kelpCount = quality === 'eco' ? 140 : 240;
  const kelpGeo = new THREE.PlaneGeometry(0.32, 1.0, 1, 5);
  // Shift pivot to bottom-center so blades anchor flush in the seabed
  kelpGeo.translate(0, 0.5, 0);
  const kelpMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.75,
    side: THREE.DoubleSide,
  });
  disposables.push(kelpGeo, kelpMat);
  const kelpMesh = new THREE.InstancedMesh(kelpGeo, kelpMat, kelpCount);
  kelpMesh.frustumCulled = false;

  const kelpData: KelpInstance[] = [];
  const kelpColor = new THREE.Color();
  for (let i = 0; i < kelpCount; i++) {
    // Group kelp into natural swaying forests along outer reef flanks
    const side = i % 2 === 0 ? -1 : 1;
    const x = side * (9 + rand() * 20) + (rand() - 0.5) * 6;
    const z = -22 + rand() * 38;
    const y = getSeabedHeight(x, z);
    const height = 1.8 + rand() * 4.4;
    kelpData.push({
      x,
      y: y - 0.1,
      z,
      height,
      rotY: rand() * Math.PI * 2,
      phase: rand() * Math.PI * 2,
    });
    kelpColor.setHSL(0.33 + (rand() - 0.5) * 0.07, 0.45 + rand() * 0.2, 0.22 + rand() * 0.14);
    kelpMesh.setColorAt(i, kelpColor);
  }
  if (kelpMesh.instanceColor) kelpMesh.instanceColor.needsUpdate = true;
  root.add(kelpMesh);

  // --- 6. Hero Marine Creatures (Mantas, Sea Turtles, Reef Shark, Jellyfish) ---
  const mantas: MantaRig[] = [
    createMantaRay(0.0, 14.5, 11.5, -3.4, 0.22),
    createMantaRay(3.15, 18.0, 14.0, -5.2, 0.18),
  ];
  mantas[1].group.scale.setScalar(0.84);
  mantas.forEach((m) => root.add(m.group));

  const turtles: TurtleRig[] = [
    createSeaTurtle(turtleTex, 0.5, -4.5, -1.5, 8.2, -5.4, 0.24),
    createSeaTurtle(turtleTex, 3.8, 8.5, -10.0, 9.5, -6.8, 0.2),
  ];
  turtles.forEach((t) => root.add(t.group));

  const shark = createReefShark();
  root.add(shark.group);

  const jellyfish: JellyfishRig[] = [
    createJellyfish(new THREE.Vector3(-4.5, -11.5, -24), 0.2),
    createJellyfish(new THREE.Vector3(-1.2, -13.2, -27.5), 1.4),
    createJellyfish(new THREE.Vector3(2.8, -10.8, -22.5), 2.7),
    createJellyfish(new THREE.Vector3(10.5, -13.5, -26.0), 3.9),
    createJellyfish(new THREE.Vector3(1.2, -14.8, -34.0), 4.8),
    createJellyfish(new THREE.Vector3(-7.8, -12.4, -29.0), 5.6),
  ];
  jellyfish.forEach((j) => root.add(j.group));

  // --- 7. Schooling Boids Tropical Reef Fish (InstancedMesh, 3 Vibrant Species) ---
  const fishCount = quality === 'eco' ? 110 : 180;
  const fishGeo = createReefFishGeometry();
  const fishMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.34,
    metalness: 0.22,
  });
  disposables.push(fishGeo, fishMat);
  const fishMesh = new THREE.InstancedMesh(fishGeo, fishMat, fishCount);
  fishMesh.frustumCulled = false;

  const schoolCenters = [
    new THREE.Vector3(4.5, -5.2, 1.5), // Golden Anthias over sunny coral reef
    new THREE.Vector3(-5.0, -6.4, -9.5), // Blue Chromis swirling near limestone arch
    new THREE.Vector3(5.0, -13.2, -26.5), // Silver/Gold Fusiliers around shipwreck
  ];
  const schoolBaseColors = [
    new THREE.Color(0xf59e0b),
    new THREE.Color(0x38bdf8),
    new THREE.Color(0xe2e8f0),
  ];

  const boids: FishBoid[] = [];
  const fCol = new THREE.Color();
  for (let i = 0; i < fishCount; i++) {
    const sIdx = i % 3;
    const c = schoolCenters[sIdx];
    boids.push({
      pos: new THREE.Vector3(
        c.x + (rand() - 0.5) * 8,
        c.y + (rand() - 0.5) * 3,
        c.z + (rand() - 0.5) * 8
      ),
      vel: new THREE.Vector3(rand() - 0.5, (rand() - 0.5) * 0.2, rand() - 0.5)
        .normalize()
        .multiplyScalar(2.2),
      schoolIdx: sIdx,
      scale: 0.42 + rand() * 0.28,
      phase: rand() * Math.PI * 2,
    });
    fCol.copy(schoolBaseColors[sIdx]);
    fCol.offsetHSL((rand() - 0.5) * 0.05, (rand() - 0.5) * 0.1, (rand() - 0.5) * 0.08);
    fishMesh.setColorAt(i, fCol);
  }
  if (fishMesh.instanceColor) fishMesh.instanceColor.needsUpdate = true;
  root.add(fishMesh);

  // --- 8. Volumetric Sunbeams (God Ray Shafts descending from ocean surface) ---
  const rayGroup = new THREE.Group();
  const rayCount = quality === 'eco' ? 9 : 15;
  const rayGeo = new THREE.PlaneGeometry(5.5, 22, 1, 1);
  rayGeo.translate(0, -11, 0);
  disposables.push(rayGeo);
  const rayShafts: THREE.Mesh[] = [];
  for (let i = 0; i < rayCount; i++) {
    const mesh = new THREE.Mesh(rayGeo, godRayMaterial);
    const angle = (i / rayCount) * Math.PI * 2 + rand() * 0.35;
    const dist = 3 + rand() * 24;
    mesh.position.set(Math.cos(angle) * dist, 0.2, Math.sin(angle) * dist - 4);
    mesh.rotation.y = rand() * Math.PI;
    mesh.scale.set(0.75 + rand() * 0.9, 0.85 + rand() * 0.45, 1);
    rayGroup.add(mesh);
    rayShafts.push(mesh);
  }
  root.add(rayGroup);

  // --- 9. Suspended Marine Snow Plankton Motes (Points) ---
  const snowCount = quality === 'eco' ? 320 : 620;
  const snowPositions = new Float32Array(snowCount * 3);
  for (let i = 0; i < snowCount; i++) {
    snowPositions[i * 3] = (rand() - 0.5) * 68;
    snowPositions[i * 3 + 1] = -0.6 - rand() * 22;
    snowPositions[i * 3 + 2] = (rand() - 0.5) * 68 - 6;
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3));
  const snowMat = new THREE.PointsMaterial({
    map: snowTex,
    color: 0xb7ebff,
    size: 0.16,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  disposables.push(snowGeo, snowMat);
  const marineSnow = new THREE.Points(snowGeo, snowMat);
  root.add(marineSnow);

  // --- 10. Rising Reef Vent & Scuba Regulator Air Bubbles (InstancedMesh) ---
  const bubbleCount = 140;
  const bubbleGeo = new THREE.SphereGeometry(1, 8, 8);
  const bubbleMat = new THREE.MeshStandardMaterial({
    color: 0xdff8ff,
    emissive: 0x3b8fb8,
    emissiveIntensity: 0.35,
    roughness: 0.08,
    metalness: 0.25,
    transparent: true,
    opacity: 0.62,
  });
  disposables.push(bubbleGeo, bubbleMat);
  const bubbleMesh = new THREE.InstancedMesh(bubbleGeo, bubbleMat, bubbleCount);
  bubbleMesh.frustumCulled = false;

  const ventOrigins = [
    new THREE.Vector3(-7.5, getSeabedHeight(-7.5, -5.5), -5.5),
    new THREE.Vector3(8.2, getSeabedHeight(8.2, -7.2), -7.2),
    new THREE.Vector3(5.8, getSeabedHeight(5.8, -28.0) + 1.8, -28.0),
  ];

  const bubbles: BubbleParticle[] = [];
  for (let i = 0; i < bubbleCount; i++) {
    const isDiver = i >= 85;
    const vent = ventOrigins[i % ventOrigins.length];
    bubbles.push({
      pos: new THREE.Vector3(
        vent.x + (rand() - 0.5) * 0.7,
        isDiver ? -999 : vent.y + rand() * 8,
        vent.z + (rand() - 0.5) * 0.7
      ),
      velY: 1.15 + rand() * 1.1,
      wobblePhase: rand() * Math.PI * 2,
      baseRadius: 0.03 + rand() * 0.055,
      age: rand() * 8,
      maxAge: 7 + rand() * 5,
      isDiverBubble: isDiver,
    });
  }
  root.add(bubbleMesh);

  let diverBubbleCursor = 85;
  const spawnDiverBubbles = (origin: THREE.Vector3, forward: THREE.Vector3) => {
    const burst = 14;
    for (let k = 0; k < burst; k++) {
      const idx = 85 + ((diverBubbleCursor - 85 + k) % (bubbleCount - 85));
      const b = bubbles[idx];
      b.pos.set(
        origin.x + forward.x * 0.45 + (Math.random() - 0.5) * 0.45,
        origin.y - 0.25 + (Math.random() - 0.5) * 0.2,
        origin.z + forward.z * 0.45 + (Math.random() - 0.5) * 0.45
      );
      b.velY = 1.45 + Math.random() * 1.15;
      b.baseRadius = 0.028 + Math.random() * 0.052;
      b.age = 0;
      b.maxAge = 6.5;
    }
    diverBubbleCursor = 85 + ((diverBubbleCursor - 85 + burst) % (bubbleCount - 85));
  };

  // --- Per-Frame Kinematics Update (Zero GC Allocations) ---
  const update = (
    dt: number,
    elapsed: number,
    diverPos: THREE.Vector3,
    sunDir: THREE.Vector3
  ): string | null => {
    const safeDt = Math.min(dt, 0.05);

    // 1. Update Manta Rays (figure-8 gliding + sinusoidal pectoral wing propagation)
    for (let i = 0; i < mantas.length; i++) {
      const m = mantas[i];
      const t = elapsed * m.speed + m.phase;
      const x = Math.sin(t) * m.orbitRadiusX;
      const z = Math.sin(t * 2.0) * 0.5 * m.orbitRadiusZ - 6.0;
      const y = m.centerY + Math.sin(t * 1.6) * 1.15;

      const nextT = t + 0.04;
      const nx = Math.sin(nextT) * m.orbitRadiusX;
      const nz = Math.sin(nextT * 2.0) * 0.5 * m.orbitRadiusZ - 6.0;
      const ny = m.centerY + Math.sin(nextT * 1.6) * 1.15;

      m.group.position.set(x, y, z);
      _vecA.set(nx, ny, nz);
      m.group.lookAt(_vecA);

      // Bank gently into turns
      m.group.rotateZ(-Math.cos(t * 2.0) * 0.22);

      // Graceful undulating wing beat
      const beat = elapsed * 2.2 + m.phase;
      const innerRot = Math.sin(beat) * 0.34;
      const outerRot = Math.sin(beat - 0.85) * 0.46;
      m.leftInner.rotation.z = -innerRot;
      m.leftOuter.rotation.z = -outerRot;
      m.rightInner.rotation.z = innerRot;
      m.rightOuter.rotation.z = outerRot;
      m.tail.rotation.x = Math.sin(beat - 1.2) * 0.14;
    }

    // 2. Update Green Sea Turtles
    for (let i = 0; i < turtles.length; i++) {
      const tr = turtles[i];
      const t = elapsed * tr.speed + tr.phase;
      const x = tr.centerX + Math.cos(t) * tr.radius;
      const z = tr.centerZ + Math.sin(t) * tr.radius * 0.78;
      const y = tr.baseY + Math.sin(t * 2.1) * 0.7;

      const nt = t + 0.05;
      _vecA.set(
        tr.centerX + Math.cos(nt) * tr.radius,
        tr.baseY + Math.sin(nt * 2.1) * 0.7,
        tr.centerZ + Math.sin(nt) * tr.radius * 0.78
      );
      tr.group.position.set(x, y, z);
      tr.group.lookAt(_vecA);

      const stroke = elapsed * 2.6 + tr.phase;
      const flapZ = Math.sin(stroke) * 0.45;
      const sweepY = Math.cos(stroke) * 0.28;
      tr.frontLeft.rotation.set(0.12, sweepY, -flapZ);
      tr.frontRight.rotation.set(0.12, -sweepY, flapZ);
      tr.rearLeft.rotation.z = Math.sin(stroke + 1.5) * 0.16;
      tr.rearRight.rotation.z = -Math.sin(stroke + 1.5) * 0.16;
      tr.head.rotation.y = Math.sin(elapsed * 0.8 + tr.phase) * 0.14;
    }

    // 3. Update Blacktip Reef Shark patrolling the drop-off canyon
    const st = elapsed * 0.26;
    const sx = Math.cos(st) * 18.0 + 1.5;
    const sz = Math.sin(st) * 11.0 - 25.0;
    const sy = -10.5 + Math.sin(st * 1.7) * 1.6;
    const snt = st + 0.04;
    shark.group.position.set(sx, sy, sz);
    _vecA.set(
      Math.cos(snt) * 18.0 + 1.5,
      -10.5 + Math.sin(snt * 1.7) * 1.6,
      Math.sin(snt) * 11.0 - 25.0
    );
    shark.group.lookAt(_vecA);
    shark.tailPivot.rotation.y = Math.sin(elapsed * 5.2) * 0.36;
    shark.group.rotateY(Math.sin(elapsed * 5.2 - 0.6) * 0.06);

    // 4. Update Pulsing Moon Jellyfish
    for (let i = 0; i < jellyfish.length; i++) {
      const jf = jellyfish[i];
      const pulse = Math.sin(elapsed * 2.1 + jf.phase);
      const radial = 1.0 + pulse * 0.15;
      const vertical = 1.0 - pulse * 0.18;
      jf.bell.scale.set(radial, vertical, radial);
      jf.group.position.set(
        jf.basePos.x + Math.sin(elapsed * 0.35 + jf.phase) * 0.9,
        jf.basePos.y + Math.sin(elapsed * 0.55 + jf.phase) * 1.15,
        jf.basePos.z + Math.cos(elapsed * 0.32 + jf.phase) * 0.9
      );
      jf.group.rotation.z = Math.sin(elapsed * 0.6 + jf.phase) * 0.16;
      for (let k = 0; k < jf.tentacles.length; k++) {
        jf.tentacles[k].rotation.x = Math.sin(elapsed * 2.1 + jf.phase - 0.7 + k) * 0.14;
      }
    }

    // 5. Update Swaying Kelp Forest
    for (let i = 0; i < kelpCount; i++) {
      const k = kelpData[i];
      const swayX = Math.sin(elapsed * 1.25 + k.phase + k.x * 0.12) * 0.26;
      const swayZ = Math.cos(elapsed * 0.95 + k.phase + k.z * 0.12) * 0.2;
      _pos.set(k.x, k.y, k.z);
      _euler.set(swayX, k.rotY, swayZ);
      _quat.setFromEuler(_euler);
      _scale.set(1, k.height, 1);
      _mat4.compose(_pos, _quat, _scale);
      kelpMesh.setMatrixAt(i, _mat4);
    }
    kelpMesh.instanceMatrix.needsUpdate = true;

    // 6. Update Boids Reef Fish Schools (cohesion, home-reef attraction, diver parting)
    for (let i = 0; i < fishCount; i++) {
      const b = boids[i];
      const home = schoolCenters[b.schoolIdx];

      // Moving school anchor gently circles its coral territory
      const orbitA = elapsed * 0.32 + b.schoolIdx * 2.1;
      _vecA.set(
        home.x + Math.cos(orbitA) * 5.2,
        home.y + Math.sin(orbitA * 1.3) * 1.2,
        home.z + Math.sin(orbitA) * 4.8
      );

      // Pull toward moving school anchor
      _vecB.subVectors(_vecA, b.pos);
      const distHome = _vecB.length();
      if (distHome > 0.01) {
        b.vel.addScaledVector(_vecB.normalize(), Math.min(2.6, distHome * 0.38) * safeDt);
      }

      // Gentle swirling vortex tangent
      b.vel.x += -Math.sin(elapsed * 0.8 + b.phase) * 0.45 * safeDt;
      b.vel.z += Math.cos(elapsed * 0.8 + b.phase) * 0.45 * safeDt;

      // Diver avoidance (fish smoothly part around the scuba diver!)
      _vecC.subVectors(b.pos, diverPos);
      const distDiver = _vecC.length();
      if (distDiver < 4.5 && distDiver > 0.05) {
        b.vel.addScaledVector(_vecC.normalize(), ((4.5 - distDiver) * 4.2) * safeDt);
      }

      // Clamp speed & vertical underwater bounds
      const speed = b.vel.length();
      const targetSpeed = distDiver < 4.5 ? 4.4 : 2.3;
      if (speed > 0.001) {
        b.vel.multiplyScalar(THREE.MathUtils.lerp(speed, targetSpeed, safeDt * 3) / speed);
      }

      b.pos.addScaledVector(b.vel, safeDt);
      const floorY = getSeabedHeight(b.pos.x, b.pos.z) + 0.9;
      if (b.pos.y < floorY) {
        b.pos.y = floorY;
        b.vel.y = Math.abs(b.vel.y) + 0.6;
      }
      if (b.pos.y > -1.0) {
        b.pos.y = -1.0;
        b.vel.y = -Math.abs(b.vel.y) - 0.5;
      }

      // Orient fish along velocity + subtle tail-wag yaw
      _vecA.copy(b.pos).add(b.vel);
      _lookMat.lookAt(_vecA, b.pos, _up);
      _quat.setFromRotationMatrix(_lookMat);
      _euler.set(0, Math.sin(elapsed * 11.0 + b.phase) * 0.14, 0);
      _wagQuat.setFromEuler(_euler);
      _quat.multiply(_wagQuat);
      _scale.setScalar(b.scale);
      _mat4.compose(b.pos, _quat, _scale);
      fishMesh.setMatrixAt(i, _mat4);
    }
    fishMesh.instanceMatrix.needsUpdate = true;

    // 7. Tilt Volumetric God Rays to match refracted sunlight angle
    const tiltX = -sunDir.z * 0.35;
    const tiltZ = sunDir.x * 0.35;
    for (let i = 0; i < rayShafts.length; i++) {
      rayShafts[i].rotation.x = tiltX;
      rayShafts[i].rotation.z = tiltZ;
    }

    // 8. Gentle Marine Snow Drift
    const sAttr = snowGeo.attributes.position as THREE.BufferAttribute;
    const sArr = sAttr.array as Float32Array;
    for (let i = 0; i < snowCount; i++) {
      const idx = i * 3;
      sArr[idx] += Math.sin(elapsed * 0.4 + i) * 0.06 * safeDt;
      sArr[idx + 1] += 0.08 * safeDt;
      if (sArr[idx + 1] > -0.4) sArr[idx + 1] = -22.5;
    }
    sAttr.needsUpdate = true;

    // 9. Rising Air Bubbles (expand smoothly via Boyle's Law as pressure decreases near surface!)
    for (let i = 0; i < bubbleCount; i++) {
      const b = bubbles[i];
      b.age += safeDt;
      if (b.pos.y > -0.15 || b.age > b.maxAge) {
        if (b.isDiverBubble) {
          b.pos.y = -999;
        } else {
          const vent = ventOrigins[i % ventOrigins.length];
          b.pos.set(
            vent.x + (Math.random() - 0.5) * 0.55,
            vent.y + 0.15,
            vent.z + (Math.random() - 0.5) * 0.55
          );
          b.age = 0;
        }
      }

      if (b.pos.y > -500) {
        b.pos.y += b.velY * safeDt;
        b.pos.x += Math.sin(elapsed * 3.8 + b.wobblePhase) * 0.28 * safeDt;
        b.pos.z += Math.cos(elapsed * 3.2 + b.wobblePhase) * 0.28 * safeDt;

        // Pressure expansion: bubbles grow larger as they approach Y = 0
        const expansion = 1.0 + Math.max(0, 1.0 - Math.abs(b.pos.y) / 16.0) * 0.65;
        const r = b.baseRadius * expansion;
        _scale.set(r * 1.08, r * 0.88, r * 1.08);
        _quat.identity();
        _mat4.compose(b.pos, _quat, _scale);
      } else {
        _scale.set(0, 0, 0);
        _mat4.compose(b.pos, _quat, _scale);
      }
      bubbleMesh.setMatrixAt(i, _mat4);
    }
    bubbleMesh.instanceMatrix.needsUpdate = true;

    // 10. Detect nearest notable marine species or landmark for subtle educational callout
    let nearestLabel: string | null = null;
    let nearestDist = 11.5;

    for (const m of mantas) {
      const d = diverPos.distanceTo(m.group.position);
      if (d < nearestDist) {
        nearestDist = d;
        nearestLabel = '鬼蝠魟 Manta birostris';
      }
    }
    for (const t of turtles) {
      const d = diverPos.distanceTo(t.group.position);
      if (d < nearestDist) {
        nearestDist = d;
        nearestLabel = '綠蠵龜 Chelonia mydas';
      }
    }
    const dShark = diverPos.distanceTo(shark.group.position);
    if (dShark < 13.0 && dShark < nearestDist) {
      nearestDist = dShark;
      nearestLabel = '烏翅真鯊 Carcharhinus melanopterus';
    }
    for (const j of jellyfish) {
      const d = diverPos.distanceTo(j.group.position);
      if (d < 8.5 && d < nearestDist) {
        nearestDist = d;
        nearestLabel = '海月水母 Aurelia aurita';
      }
    }
    const dWreck = diverPos.distanceTo(wreck.pos);
    if (dWreck < 12.5 && dWreck < nearestDist) {
      nearestLabel = '深海探勘沉船遺址';
    }

    return nearestLabel;
  };

  // Live tracked targets for the HUD Observation Log (觀測日誌) & Camera Lock
  const liveSchoolAnchors = [
    new THREE.Vector3(4.5, -5.2, 1.5),
    new THREE.Vector3(-5.0, -6.4, -9.5),
    new THREE.Vector3(5.0, -13.2, -26.5),
  ];

  interface TrackableDef {
    id: string;
    commonName: string;
    scientificName: string;
    category: string;
    radius: number;
    getPos: (out: THREE.Vector3) => void;
    getDir: (out: THREE.Vector3) => void;
  }

  const trackables: TrackableDef[] = [
    {
      id: 'manta-1',
      commonName: '鬼蝠魟（領航）',
      scientificName: 'Manta birostris',
      category: '軟骨魚',
      radius: 6.2,
      getPos: (o) => o.copy(mantas[0].group.position),
      getDir: (o) => mantas[0].group.getWorldDirection(o),
    },
    {
      id: 'manta-2',
      commonName: '鬼蝠魟（深巡）',
      scientificName: 'Manta birostris',
      category: '軟骨魚',
      radius: 5.8,
      getPos: (o) => o.copy(mantas[1].group.position),
      getDir: (o) => mantas[1].group.getWorldDirection(o),
    },
    {
      id: 'turtle-1',
      commonName: '綠蠵龜（淺礁）',
      scientificName: 'Chelonia mydas',
      category: '海龜',
      radius: 4.2,
      getPos: (o) => o.copy(turtles[0].group.position),
      getDir: (o) => turtles[0].group.getWorldDirection(o),
    },
    {
      id: 'turtle-2',
      commonName: '綠蠵龜（外礁）',
      scientificName: 'Chelonia mydas',
      category: '海龜',
      radius: 4.2,
      getPos: (o) => o.copy(turtles[1].group.position),
      getDir: (o) => turtles[1].group.getWorldDirection(o),
    },
    {
      id: 'shark-1',
      commonName: '烏翅真鯊',
      scientificName: 'Carcharhinus melanopterus',
      category: '軟骨魚',
      radius: 6.4,
      getPos: (o) => o.copy(shark.group.position),
      getDir: (o) => shark.group.getWorldDirection(o),
    },
    {
      id: 'jelly-1',
      commonName: '海月水母群',
      scientificName: 'Aurelia aurita',
      category: '刺絲胞動物',
      radius: 3.8,
      getPos: (o) => o.copy(jellyfish[0].group.position),
      getDir: (o) => o.set(0, 0, 1),
    },
    {
      id: 'school-anthias',
      commonName: '金花鱸魚群',
      scientificName: 'Pseudanthias squamipinnis',
      category: '礁魚群',
      radius: 5.5,
      getPos: (o) => {
        // Compute live centroid of first school's lead fish
        o.copy(boids[0]?.pos ?? liveSchoolAnchors[0]);
      },
      getDir: (o) => {
        if (boids[0] && boids[0].vel.lengthSq() > 0.01) {
          o.copy(boids[0].vel).normalize();
        } else {
          o.set(0, 0, -1);
        }
      },
    },
    {
      id: 'school-chromis',
      commonName: '藍綠雀鯛魚群',
      scientificName: 'Chromis viridis',
      category: '礁魚群',
      radius: 5.5,
      getPos: (o) => {
        o.copy(boids[1]?.pos ?? liveSchoolAnchors[1]);
      },
      getDir: (o) => {
        if (boids[1] && boids[1].vel.lengthSq() > 0.01) {
          o.copy(boids[1].vel).normalize();
        } else {
          o.set(0, 0, -1);
        }
      },
    },
    {
      id: 'wreck-1',
      commonName: '深海探勘沉船',
      scientificName: '人工礁體生態區',
      category: '海底地標',
      radius: 10.5,
      getPos: (o) => o.copy(wreck.pos),
      getDir: (o) => o.set(0.6, 0, -0.8).normalize(),
    },
  ];

  const getSpeciesLog = (diverPos: THREE.Vector3): MarineSpeciesEntry[] => {
    const entries: MarineSpeciesEntry[] = [];
    for (let i = 0; i < trackables.length; i++) {
      const tr = trackables[i];
      tr.getPos(_vecA);
      const dist = diverPos.distanceTo(_vecA);
      const depth = Math.max(0, -_vecA.y);
      entries.push({
        id: tr.id,
        commonName: tr.commonName,
        scientificName: tr.scientificName,
        category: tr.category,
        distanceMeters: Number(dist.toFixed(1)),
        depthMeters: Number(depth.toFixed(1)),
        inCloseRange: dist < 16.0,
      });
    }
    entries.sort((a, b) => a.distanceMeters - b.distanceMeters);
    return entries;
  };

  const getTargetPose = (
    id: string,
    outPos: THREE.Vector3,
    outDir: THREE.Vector3
  ): { radius: number; label: string } | null => {
    for (let i = 0; i < trackables.length; i++) {
      const tr = trackables[i];
      if (tr.id === id) {
        tr.getPos(outPos);
        tr.getDir(outDir);
        return {
          radius: tr.radius,
          label: `${tr.commonName} ${tr.scientificName}`,
        };
      }
    }
    return null;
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

  return {
    root,
    mantaLead: mantas[0].group,
    wreckPosition: wreck.pos,
    reefCenterPosition: new THREE.Vector3(0, -5.8, -1.5),
    spawnDiverBubbles,
    getSpeciesLog,
    getTargetPose,
    update,
    dispose,
  };
}
