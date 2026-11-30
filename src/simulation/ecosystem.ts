import * as THREE from 'three';
import type {
  BehaviorCategory,
  MaldivesSeason,
  MarineSpeciesEntry,
  TimePhase,
  WildlifeDynamics,
} from '../types/simulation';
import {
  getSeabedHeight,
  createBrainCoralTextures,
  createTurtleShellTexture,
  createHawksbillShellTexture,
  createWreckHullTexture,
  createSoftCircleTexture,
  createWhaleSharkTexture,
  createEagleRayTexture,
  createNapoleonWrasseTexture,
  createBluespottedRayTexture,
} from './terrain';
import {
  createWhaleShark,
  createSpottedEagleRay,
  createTypedReefShark,
  createTawnyNurseShark,
  createHammerheadShark,
  createNapoleonWrasse,
  createBluespottedRay,
  type SwimmingTailRig,
  type WingedRayRig,
  type WrasseRig,
  type BenthicRayRig,
} from './maldivesSpecies';
import { MALDIVES_SPECIES_BY_ID } from '../data/maldivesSpeciesCatalog';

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
  restPos: THREE.Vector3;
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
  ) => { radius: number; label: string; activeNow: boolean } | null;
  update: (
    dt: number,
    elapsed: number,
    diverPos: THREE.Vector3,
    sunDir: THREE.Vector3,
    season: MaldivesSeason,
    timePhase: TimePhase,
    dynamics: WildlifeDynamics
  ) => string | null;
  dispose: () => void;
}

function createReefFishGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0.45, 0.0);
  shape.quadraticCurveTo(0.22, 0.22, -0.05, 0.24);
  shape.lineTo(-0.22, 0.12);
  shape.lineTo(-0.46, 0.26);
  shape.lineTo(-0.34, 0.0);
  shape.lineTo(-0.46, -0.24);
  shape.lineTo(-0.22, -0.11);
  shape.quadraticCurveTo(0.05, -0.22, 0.45, 0.0);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  geo.center();
  geo.rotateY(-Math.PI / 2);
  return geo;
}

/**
 * Composite 8-part Reef Manta Ray (Mobula alfredi).
 */
function createMantaRay(
  phase: number,
  rx: number,
  rz: number,
  centerY: number,
  speed: number
): MantaRig {
  const group = new THREE.Group();

  const dorsalMat = new THREE.MeshStandardMaterial({
    color: 0x15283b,
    roughness: 0.24,
    metalness: 0.12,
  });
  const ventralMat = new THREE.MeshStandardMaterial({
    color: 0xdbe8f0,
    roughness: 0.65,
    metalness: 0.02,
  });
  const markingMat = new THREE.MeshStandardMaterial({
    color: 0x91b8cf,
    roughness: 0.45,
    metalness: 0.05,
  });

  const bodyGeo = new THREE.SphereGeometry(0.62, 16, 12);
  bodyGeo.scale(1.0, 0.32, 1.85);
  group.add(new THREE.Mesh(bodyGeo, dorsalMat));

  const bellyGeo = new THREE.SphereGeometry(0.56, 14, 10);
  bellyGeo.scale(0.95, 0.24, 1.72);
  const belly = new THREE.Mesh(bellyGeo, ventralMat);
  belly.position.y = -0.07;
  group.add(belly);

  const markGeo = new THREE.SphereGeometry(0.24, 10, 8);
  markGeo.scale(1.3, 0.16, 1.1);
  const markL = new THREE.Mesh(markGeo, markingMat);
  markL.position.set(-0.28, 0.14, 0.42);
  const markR = markL.clone();
  markR.position.x = 0.28;
  group.add(markL, markR);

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

  const leftInner = new THREE.Group();
  leftInner.position.set(-0.42, 0.02, 0.12);
  leftInner.add(new THREE.Mesh(buildWingSegment(1.25, 0.65, -0.82, 0.09, -1), dorsalMat));
  const leftOuter = new THREE.Group();
  leftOuter.position.set(-1.18, 0, -0.15);
  leftOuter.add(new THREE.Mesh(buildWingSegment(1.15, 0.44, -0.52, 0.05, -1), dorsalMat));
  leftInner.add(leftOuter);
  group.add(leftInner);

  const rightInner = new THREE.Group();
  rightInner.position.set(0.42, 0.02, 0.12);
  rightInner.add(new THREE.Mesh(buildWingSegment(1.25, 0.65, -0.82, 0.09, 1), dorsalMat));
  const rightOuter = new THREE.Group();
  rightOuter.position.set(1.18, 0, -0.15);
  rightOuter.add(new THREE.Mesh(buildWingSegment(1.15, 0.44, -0.52, 0.05, 1), dorsalMat));
  rightInner.add(rightOuter);
  group.add(rightInner);

  const lobeCurveL = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.34, -0.02, 0.92),
    new THREE.Vector3(-0.38, -0.06, 1.32),
    new THREE.Vector3(-0.24, -0.08, 1.56),
  ]);
  const lobeCurveR = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.34, -0.02, 0.92),
    new THREE.Vector3(0.38, -0.06, 1.32),
    new THREE.Vector3(0.24, -0.08, 1.56),
  ]);
  group.add(
    new THREE.Mesh(new THREE.TubeGeometry(lobeCurveL, 8, 0.065, 6, false), dorsalMat),
    new THREE.Mesh(new THREE.TubeGeometry(lobeCurveR, 8, 0.065, 6, false), dorsalMat)
  );

  const dFin = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.24, 4), dorsalMat);
  dFin.position.set(0, 0.14, -0.92);
  dFin.rotation.x = -0.5;
  group.add(dFin);

  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0, -1.05);
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -0.04, -0.95),
    new THREE.Vector3(0, -0.09, -2.05),
  ]);
  tailPivot.add(new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 10, 0.032, 6, false), dorsalMat));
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
 * Composite 10-part Sea Turtle builder supporting both Green Sea Turtle & Hawksbill Turtle (hawk beak + amber shell).
 */
function createSeaTurtle(
  shellTex: THREE.Texture,
  species: 'green' | 'hawksbill',
  phase: number,
  centerX: number,
  centerZ: number,
  radius: number,
  baseY: number,
  speed: number,
  restX: number,
  restZ: number
): TurtleRig {
  const group = new THREE.Group();
  const isHawksbill = species === 'hawksbill';

  const shellMat = new THREE.MeshStandardMaterial({
    map: shellTex,
    roughness: 0.4,
    metalness: 0.06,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: isHawksbill ? 0x854418 : 0x5c5b3b,
    roughness: 0.72,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: isHawksbill ? 0x8c633c : 0x5d7252,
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

  const shellGeo = new THREE.SphereGeometry(0.55, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56);
  shellGeo.scale(isHawksbill ? 0.82 : 0.9, 0.54, isHawksbill ? 1.28 : 1.2);
  group.add(new THREE.Mesh(shellGeo, shellMat));

  const rimGeo = new THREE.TorusGeometry(0.52, 0.055, 8, 22);
  rimGeo.rotateX(Math.PI / 2);
  rimGeo.scale(isHawksbill ? 0.82 : 0.9, 1, isHawksbill ? 1.26 : 1.18);
  const rim = new THREE.Mesh(rimGeo, rimMat);
  rim.position.y = -0.02;
  group.add(rim);

  const bellyGeo = new THREE.SphereGeometry(0.49, 14, 10);
  bellyGeo.scale(0.82, 0.18, 1.15);
  const belly = new THREE.Mesh(bellyGeo, plastronMat);
  belly.position.y = -0.08;
  group.add(belly);

  const head = new THREE.Group();
  head.position.set(0, 0.02, 0.64);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.24, 10), skinMat);
  neck.rotation.x = Math.PI / 2;
  head.add(neck);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), skinMat);
  skull.scale.set(isHawksbill ? 0.8 : 0.95, 0.84, isHawksbill ? 1.4 : 1.22);
  skull.position.set(0, 0.02, 0.18);
  head.add(skull);

  if (isHawksbill) {
    // Pointed hooked hawk-like beak for sponge feeding!
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.18, 6), rimMat);
    beak.rotation.x = Math.PI / 2 + 0.25;
    beak.position.set(0, -0.02, 0.36);
    head.add(beak);
  }

  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), eyeMat);
  eyeL.position.set(-0.1, 0.05, 0.25);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.1;
  head.add(eyeL, eyeR);
  group.add(head);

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
  const frontRight = new THREE.Group();
  frontRight.position.set(0.36, -0.02, 0.38);
  frontRight.add(makeFlipper(0.76, 0.28, 1));
  const rearLeft = new THREE.Group();
  rearLeft.position.set(-0.24, -0.05, -0.52);
  rearLeft.add(makeFlipper(0.38, 0.22, -1));
  const rearRight = new THREE.Group();
  rearRight.position.set(0.24, -0.05, -0.52);
  rearRight.add(makeFlipper(0.38, 0.22, 1));
  group.add(frontLeft, frontRight, rearLeft, rearRight);

  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.22, 6), skinMat);
  tail.rotation.x = -Math.PI / 2;
  tail.position.set(0, -0.04, -0.68);
  group.add(tail);

  group.scale.setScalar(isHawksbill ? 0.96 : 1.22);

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
    restPos: new THREE.Vector3(restX, getSeabedHeight(restX, restZ) + 0.32, restZ),
  };
}

function createJellyfish(basePos: THREE.Vector3, phase: number): JellyfishRig {
  const group = new THREE.Group();
  group.position.copy(basePos);

  const bellMat = new THREE.MeshStandardMaterial({
    color: 0xa6e8ff,
    emissive: 0x3482b8,
    emissiveIntensity: 0.72,
    roughness: 0.15,
    transparent: true,
    opacity: 0.56,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xf7b2ff,
    emissive: 0xd966ff,
    emissiveIntensity: 0.95,
    roughness: 0.3,
    transparent: true,
    opacity: 0.75,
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

  const bellPts = [
    new THREE.Vector2(0.0, 0.36),
    new THREE.Vector2(0.24, 0.33),
    new THREE.Vector2(0.42, 0.16),
    new THREE.Vector2(0.46, -0.02),
    new THREE.Vector2(0.41, -0.07),
  ];
  const bell = new THREE.Mesh(new THREE.LatheGeometry(bellPts, 18), bellMat);
  group.add(bell);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.04, 8, 16), coreMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.18;
  bell.add(ring);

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

  const bowGeo = new THREE.ConeGeometry(2.05, 3.6, 5);
  bowGeo.rotateX(Math.PI / 2);
  bowGeo.scale(1.0, 0.72, 1.0);
  const bow = new THREE.Mesh(bowGeo, hullMat);
  bow.position.set(0, 1.25, 6.2);
  group.add(bow);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(3.85, 0.18, 9.0), rustSteelMat);
  deck.position.set(0, 2.38, 0.1);
  group.add(deck);

  const railL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.45, 8.9), hullMat);
  railL.position.set(-1.95, 2.66, 0.1);
  const railR = railL.clone();
  railR.position.x = 1.95;
  group.add(railL, railR);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.55, 2.1, 3.1), cabinMat);
  cabin.position.set(0, 3.45, -1.4);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.18, 3.55), rustSteelMat);
  roof.position.set(0, 4.55, -1.32);
  const bridgeWin = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.72, 0.14), darkVoidMat);
  bridgeWin.position.set(0, 3.75, 0.12);
  group.add(cabin, roof, bridgeWin);

  for (let i = -1; i <= 1; i += 2) {
    const portholeFrame = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.055, 8, 16), brassMat);
    portholeFrame.rotation.y = Math.PI / 2;
    portholeFrame.position.set(i * 1.29, 3.65, -1.5);
    const portholeInner = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.08, 12), darkVoidMat);
    portholeInner.rotation.z = Math.PI / 2;
    portholeInner.position.set(i * 1.26, 3.65, -1.5);
    group.add(portholeFrame, portholeInner);
  }

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.13, 4.6, 8), rustSteelMat);
  mast.position.set(0, 6.2, -0.5);
  mast.rotation.z = 0.14;
  const spar = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 8), rustSteelMat);
  spar.rotation.z = Math.PI / 2;
  spar.position.set(0.2, 7.2, -0.5);
  group.add(mast, spar);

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

  for (let i = 0; i < 4; i++) {
    const mound = new THREE.Mesh(new THREE.DodecahedronGeometry(0.45 + i * 0.12, 1), encrustMat);
    mound.scale.set(1.4, 0.55, 1.1);
    mound.position.set(-1.0 + i * 0.7, 2.52, 2.2 - i * 0.6);
    group.add(mound);
  }

  group.position.set(wx, wy - 0.35, wz);
  group.rotation.set(0.14, -0.62, -0.26);

  return { group, pos: new THREE.Vector3(wx, wy + 2.5, wz) };
}

function createCoralArch(): THREE.Group {
  const arch = new THREE.Group();
  const cx = -2.2;
  const cz = -12.5;
  const baseLeftY = getSeabedHeight(cx - 5.2, cz);
  const baseRightY = getSeabedHeight(cx + 5.2, cz);

  const rockMat = new THREE.MeshStandardMaterial({ color: 0x566461, roughness: 0.94, metalness: 0.04 });
  const mossMat = new THREE.MeshStandardMaterial({ color: 0x3b6e5c, roughness: 0.9 });

  const segments = 9;
  for (let i = 0; i < segments; i++) {
    const t = i / (segments - 1);
    const angle = Math.PI * (1 - t);
    const rx = Math.cos(angle) * 5.2;
    const ry = Math.sin(angle) * 5.0;
    const baseBlend = baseLeftY * (1 - t) + baseRightY * t;
    const radius = i === 0 || i === segments - 1 ? 2.15 : 1.45 + Math.sin(t * Math.PI) * 0.35;
    const boulder = new THREE.Mesh(new THREE.DodecahedronGeometry(radius, 1), i % 3 === 1 ? mossMat : rockMat);
    boulder.position.set(cx + rx, baseBlend + ry + 0.35, cz + Math.sin(i * 1.3) * 0.45);
    boulder.scale.set(1.15, 0.88, 1.32);
    boulder.rotation.set(i * 0.5, i * 0.9, angle - Math.PI / 2);
    arch.add(boulder);
  }
  return arch;
}

function createStaghornCoral(colorHex: number, rand: () => number): THREE.Group {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.78, metalness: 0.03 });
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
    group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 6, 0.065, 6, false), mat));

    const subAngle = angle + (rand() - 0.5) * 1.1;
    const subCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(angle) * spread * 0.45, h * 0.45, Math.sin(angle) * spread * 0.45),
      new THREE.Vector3(Math.cos(subAngle) * spread * 0.85, h * 0.88, Math.sin(subAngle) * spread * 0.85),
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(subCurve, 4, 0.048, 5, false), mat));
  }
  return group;
}

function createTableCoral(colorHex: number): THREE.Group {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.82, metalness: 0.02 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xf7e7ce, roughness: 0.72 });

  const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 0.6, 8), mat);
  stalk.position.y = 0.28;
  group.add(stalk);

  for (const t of [
    { r: 1.05, y: 0.55, ox: 0, oz: 0 },
    { r: 0.72, y: 0.88, ox: 0.35, oz: -0.22 },
    { r: 0.58, y: 0.38, ox: -0.42, oz: 0.28 },
  ]) {
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(t.r, t.r * 0.75, 0.11, 14), mat);
    plate.position.set(t.ox, t.y, t.oz);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(t.r * 0.96, 0.035, 6, 16), rimMat);
    lip.rotation.x = Math.PI / 2;
    lip.position.set(t.ox, t.y + 0.03, t.oz);
    group.add(plate, lip);
  }
  return group;
}

function createTubeSponges(colorHex: number, rand: () => number): THREE.Group {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.88, side: THREE.DoubleSide });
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
 * Builds the Maldives Atoll coral reef ecosystem with ALL 12 iconic Maldives marine species,
 * responding dynamically to Monsoon Season (5-11月西南季風 / 12-4月東北乾季) and User Time-of-Day.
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
  const greenTurtleTex = createTurtleShellTexture(maxAnisotropy);
  const hawksbillTex = createHawksbillShellTexture(maxAnisotropy);
  const wreckTex = createWreckHullTexture(maxAnisotropy);
  const whaleTex = createWhaleSharkTexture(maxAnisotropy);
  const eagleTex = createEagleRayTexture(maxAnisotropy);
  const wrasseTex = createNapoleonWrasseTexture(maxAnisotropy);
  const blueRayTex = createBluespottedRayTexture(maxAnisotropy);
  const bubbleTex = createSoftCircleTexture(true);
  const snowTex = createSoftCircleTexture(false);
  disposables.push(
    brainTex.map,
    brainTex.bumpMap,
    greenTurtleTex,
    hawksbillTex,
    wreckTex,
    whaleTex,
    eagleTex,
    wrasseTex,
    blueRayTex,
    bubbleTex,
    snowTex
  );

  // --- 1. Maldives Kandu Coral Arch & Deep Reef Shipwreck ---
  root.add(createCoralArch());
  const wreck = createShipwreck(wreckTex);
  root.add(wreck.group);

  // --- 2. Reef Boulders (InstancedMesh) ---
  const boulderCount = quality === 'eco' ? 38 : 65;
  const boulderGeo = new THREE.DodecahedronGeometry(1.0, 1);
  const boulderMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.93, metalness: 0.03 });
  disposables.push(boulderGeo, boulderMat);
  const boulders = new THREE.InstancedMesh(boulderGeo, boulderMat, boulderCount);
  const rockColor = new THREE.Color();
  for (let i = 0; i < boulderCount; i++) {
    const angle = rand() * Math.PI * 2;
    const radius = 6.5 + rand() * 38;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius - 5;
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

  // --- 3. Vibrant Maldives Coral Reef Gardens ---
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
    const zone = i % 3;
    const cx = zone === 0 ? -16 + rand() * 14 : zone === 1 ? 3 + rand() * 16 : -9 + rand() * 18;
    const cz = zone === 2 ? -4 + rand() * 14 : -14 + rand() * 24;
    const cy = getSeabedHeight(cx, cz);
    if (cy < -16.5) continue;

    const kind = i % 4;
    const hex = coralPalette[Math.floor(rand() * coralPalette.length)];
    let coralObj: THREE.Object3D;
    if (kind === 0) coralObj = createStaghornCoral(hex, rand);
    else if (kind === 1) coralObj = createTableCoral(hex);
    else if (kind === 2) {
      const m = new THREE.Mesh(brainGeo, brainMat);
      m.scale.set(0.75 + rand() * 0.75, 0.55 + rand() * 0.5, 0.75 + rand() * 0.75);
      coralObj = m;
    } else coralObj = createTubeSponges(hex, rand);

    coralObj.position.set(cx, cy - 0.08, cz);
    coralObj.rotation.y = rand() * Math.PI * 2;
    coralObj.scale.multiplyScalar(0.75 + rand() * 0.65);
    root.add(coralObj);
  }

  // --- 4. Swaying Seagrass & Kelp Meadows (InstancedMesh) ---
  const kelpCount = quality === 'eco' ? 140 : 230;
  const kelpGeo = new THREE.PlaneGeometry(0.32, 1.0, 1, 5);
  kelpGeo.translate(0, 0.5, 0);
  const kelpMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75, side: THREE.DoubleSide });
  disposables.push(kelpGeo, kelpMat);
  const kelpMesh = new THREE.InstancedMesh(kelpGeo, kelpMat, kelpCount);
  kelpMesh.frustumCulled = false;

  const kelpData: KelpInstance[] = [];
  const kelpColor = new THREE.Color();
  for (let i = 0; i < kelpCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const x = side * (9 + rand() * 20) + (rand() - 0.5) * 6;
    const z = -22 + rand() * 38;
    const y = getSeabedHeight(x, z);
    kelpData.push({
      x,
      y: y - 0.1,
      z,
      height: 1.4 + rand() * 3.8,
      rotY: rand() * Math.PI * 2,
      phase: rand() * Math.PI * 2,
    });
    kelpColor.setHSL(0.33 + (rand() - 0.5) * 0.07, 0.45 + rand() * 0.2, 0.22 + rand() * 0.14);
    kelpMesh.setColorAt(i, kelpColor);
  }
  if (kelpMesh.instanceColor) kelpMesh.instanceColor.needsUpdate = true;
  root.add(kelpMesh);

  // =========================================================================
  // 5. ALL 12 ICONIC MALDIVES MARINE SPECIES (Composite 3D Models + Seasonal/Diurnal Rules)
  // =========================================================================

  // (1) 珊瑚礁鬼蝠魟 (Mobula alfredi) — 3 individuals (1 in dry season, 3 flocking in SW monsoon!)
  const mantas: MantaRig[] = [
    createMantaRay(0.0, 14.0, 11.0, -3.5, 0.22),
    createMantaRay(2.1, 17.5, 13.5, -4.8, 0.19),
    createMantaRay(4.2, 12.0, 9.5, -2.7, 0.25),
  ];
  mantas[1].group.scale.setScalar(0.88);
  mantas[2].group.scale.setScalar(0.78);
  mantas.forEach((m) => root.add(m.group));

  // (2) 鯨鯊 (Rhincodon typus) — Massive filter-feeding gentle giant
  const whaleShark: SwimmingTailRig = createWhaleShark(whaleTex);
  root.add(whaleShark.group);

  // (3) 灰礁鯊 (Carcharhinus amblyrhynchos) — 3 channel-patrolling sharks (3 in dry season Kandu, 1 in SW monsoon)
  const greySharks: SwimmingTailRig[] = [
    createTypedReefShark('grey', 0.0),
    createTypedReefShark('grey', 0.55),
    createTypedReefShark('grey', 1.15),
  ];
  greySharks.forEach((s) => root.add(s.group));

  // (4) 白鰭礁鯊 (Triaenodon obesus) — 2 sharks: continuous slow reef-margin cruise by day, agile reef-top hunting at dusk/night
  const whitetipSharks: SwimmingTailRig[] = [
    createTypedReefShark('whitetip', 0.2),
    createTypedReefShark('whitetip', 2.4),
  ];
  whitetipSharks.forEach((s) => root.add(s.group));

  // (5) 黑鰭礁鯊 (Carcharhinus melanopterus) — Obligate ram ventilator: 24/7 continuous shallow lagoon & reef-edge patrol
  const blacktipShark: SwimmingTailRig = createTypedReefShark('blacktip', 1.2);
  root.add(blacktipShark.group);

  // (6) 斑點鷹魟 (Aetobatus narinari) — 3-ray V-formation squadron in dry season, 1 solo in SW monsoon!
  const eagleRays: WingedRayRig[] = [
    createSpottedEagleRay(eagleTex, 0.0),
    createSpottedEagleRay(eagleTex, 0.35),
    createSpottedEagleRay(eagleTex, 0.7),
  ];
  eagleRays[1].group.scale.setScalar(0.88);
  eagleRays[2].group.scale.setScalar(0.84);
  eagleRays.forEach((r) => root.add(r.group));

  // (7) 玳瑁 (Eretmochelys imbricata) — Tortoiseshell coral-wall grazer
  const hawksbillTurtle = createSeaTurtle(
    hawksbillTex,
    'hawksbill',
    0.4,
    -5.8,
    -2.5,
    7.8,
    -5.6,
    0.23,
    -8.5,
    -4.5
  );
  root.add(hawksbillTurtle.group);

  // (8) 綠蠵龜 (Chelonia mydas) — Larger seagrass & coral lagoon grazer
  const greenTurtle = createSeaTurtle(
    greenTurtleTex,
    'green',
    3.6,
    8.2,
    -7.5,
    9.2,
    -6.4,
    0.2,
    11.5,
    -5.5
  );
  root.add(greenTurtle.group);

  // (9) 蘇眉魚／曲紋唇魚 (Cheilinus undulatus) — Channel-mouth reef giant
  const napoleonWrasse: WrasseRig = createNapoleonWrasse(wrasseTex, 0.6);
  root.add(napoleonWrasse.group);

  // (10) 護士鯊／鏽色鬚鯊 (Nebrius ferrugineus) — 2 sharks: slow benthic cruising by day, active dusk/night suction feeding
  const nurseSharks: SwimmingTailRig[] = [
    createTawnyNurseShark(0.0),
    createTawnyNurseShark(2.1),
  ];
  nurseSharks.forEach((s) => root.add(s.group));

  // (11) 雙髻鯊／鎚頭鯊 (Sphyrna lewini) — 2 sharks ascending Rasdhoo deep drop-off during DRY SEASON DAWN!
  const hammerheads: SwimmingTailRig[] = [
    createHammerheadShark(0.0),
    createHammerheadShark(0.6),
  ];
  hammerheads[1].group.scale.setScalar(1.12);
  hammerheads.forEach((s) => root.add(s.group));

  // (12) 藍點箱魟 (Taeniura lymma) — Gliding close over sunlit coral sand boundary
  const bluespottedRay: BenthicRayRig = createBluespottedRay(blueRayTex, 0.9);
  root.add(bluespottedRay.group);

  // Bonus nocturnal atmosphere: Bioluminescent Moon Jellyfish glowing in deep water / night dives
  const jellyfish: JellyfishRig[] = [
    createJellyfish(new THREE.Vector3(-4.5, -11.5, -24), 0.2),
    createJellyfish(new THREE.Vector3(-1.2, -13.2, -27.5), 1.4),
    createJellyfish(new THREE.Vector3(2.8, -10.8, -22.5), 2.7),
    createJellyfish(new THREE.Vector3(10.5, -13.5, -26.0), 3.9),
  ];
  jellyfish.forEach((j) => root.add(j.group));

  // --- 6. Schooling Boids Tropical Reef Fish (InstancedMesh) ---
  const fishCount = quality === 'eco' ? 110 : 180;
  const fishGeo = createReefFishGeometry();
  const fishMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.34, metalness: 0.22 });
  disposables.push(fishGeo, fishMat);
  const fishMesh = new THREE.InstancedMesh(fishGeo, fishMat, fishCount);
  fishMesh.frustumCulled = false;

  const schoolCenters = [
    new THREE.Vector3(4.5, -5.2, 1.5),
    new THREE.Vector3(-5.0, -6.4, -9.5),
    new THREE.Vector3(5.0, -13.2, -26.5),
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

  // --- 7. Volumetric Sunbeams (God Rays) ---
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

  // --- 8. Plankton / Marine Snow (intensifies visibly during SW Monsoon 5–11月!) ---
  const snowCount = quality === 'eco' ? 360 : 680;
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
    color: 0xbef2ff,
    size: 0.16,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  disposables.push(snowGeo, snowMat);
  root.add(new THREE.Points(snowGeo, snowMat));

  // --- 9. Rising Vent & Scuba Regulator Bubbles ---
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

  // Track active seasonal/time states + biologically authentic stochastic behavior state machines
  let currentSeason: MaldivesSeason = 'northeast_dry';
  let currentPhase: TimePhase = 'day';

  type MantaMode = 'cleaning_hover' | 'barrel_feeding' | 'courtship_train' | 'reef_glide';
  type SharkMode = 'cruise' | 'glide' | 'hunting' | 'courtship' | 'curious_pass';
  type TurtleMode = 'cruising' | 'grazing' | 'surfacing';
  type EagleMode = 'formation_beat' | 'soar_glide' | 'feeding' | 'courtship';
  type WrasseMode = 'patrol' | 'cleaning' | 'feeding';
  type BlueRayMode = 'glide' | 'feeding';

  interface MantaBehaviorState {
    mode: MantaMode;
    timer: number;
    u: number;
    wingPhase: number;
    cleanWeight: number;
    barrelWeight: number;
    courtshipWeight: number;
    barrelRoll: number;
    pace: number;
    cleanAngle: number;
  }

  interface SharkRhythmState {
    mode: SharkMode;
    timer: number;
    u: number;
    tailPhase: number;
    pace: number;
    tailFreqMul: number;
    tailAmpMul: number;
    curiousWeight: number;
    courtshipWeight: number;
  }

  interface TurtleBehaviorState {
    mode: TurtleMode;
    timer: number;
    u: number;
    strokePhase: number;
    pace: number;
    surfaceWeight: number;
    grazeWeight: number;
  }

  const mantaBehaviors: MantaBehaviorState[] = mantas.map((m, idx) => ({
    mode: idx === 0 ? 'cleaning_hover' : idx === 1 ? 'reef_glide' : 'barrel_feeding',
    timer: 11 + idx * 5.5,
    u: m.phase,
    wingPhase: m.phase,
    cleanWeight: idx === 0 ? 1 : 0,
    barrelWeight: idx === 2 ? 1 : 0,
    courtshipWeight: 0,
    barrelRoll: 0,
    pace: idx === 0 ? 0.72 : 1.0,
    cleanAngle: idx * 2.1,
  }));

  const createSharkState = (phase: number, initialMode: SharkMode, timerOffset: number): SharkRhythmState => ({
    mode: initialMode,
    timer: 7 + timerOffset,
    u: phase,
    tailPhase: phase,
    pace: 1.0,
    tailFreqMul: 1.0,
    tailAmpMul: 1.0,
    curiousWeight: 0,
    courtshipWeight: initialMode === 'courtship' ? 1 : 0,
  });

  const whaleState = createSharkState(0.0, 'hunting', 4.5);
  const greyStates = greySharks.map((s, idx) =>
    createSharkState(s.phase * 0.45, idx === 0 ? 'cruise' : idx === 1 ? 'glide' : 'hunting', idx * 3.1)
  );
  const whitetipStates = whitetipSharks.map((s, idx) =>
    createSharkState(s.phase, idx === 0 ? 'cruise' : 'glide', idx * 4.0)
  );
  const blacktipState = createSharkState(1.2, 'cruise', 2.4);
  const nurseStates = nurseSharks.map((s, idx) =>
    createSharkState(s.phase, idx === 0 ? 'cruise' : 'glide', idx * 5.2)
  );
  const hammerStates = hammerheads.map((s, idx) =>
    createSharkState(s.phase * 0.5, idx === 0 ? 'cruise' : 'glide', idx * 3.8)
  );

  const eagleState = {
    mode: 'formation_beat' as EagleMode,
    timer: 10.5,
    u: 0,
    flapPhase: 0,
    pace: 1.0,
    soarWeight: 0,
    feedWeight: 0,
    courtshipWeight: 0,
  };

  const turtleStates: TurtleBehaviorState[] = [hawksbillTurtle, greenTurtle].map((tr, idx) => ({
    mode: idx === 0 ? 'grazing' : 'cruising',
    timer: 11 + idx * 6.0,
    u: tr.phase,
    strokePhase: tr.phase,
    pace: idx === 0 ? 0.55 : 1.0,
    surfaceWeight: 0,
    grazeWeight: idx === 0 ? 1 : 0,
  }));

  const wrasseState = {
    mode: 'patrol' as WrasseMode,
    timer: 9.5,
    u: 0.6,
    finPhase: 0.6,
    pace: 1.0,
  };

  const blueRayState = {
    mode: 'glide' as BlueRayMode,
    timer: 11.0,
    u: 0.9,
    discPhase: 0.9,
    pace: 1.0,
    feedWeight: 0,
  };

  const describeSharkBehavior = (
    mode: SharkMode,
    feedingLabel = '追捕獵物進食',
    cruiseLabel = '持續游泳撞擊換氣'
  ): { stateLabel: string; category: BehaviorCategory; detail: string } => {
    switch (mode) {
      case 'hunting':
        return { stateLabel: '進食中', category: 'hunting', detail: feedingLabel };
      case 'courtship':
        return { stateLabel: '求偶中', category: 'courtship', detail: '雙鯊緊密追尾同步游動' };
      case 'curious_pass':
        return { stateLabel: '持續巡航', category: 'cruising', detail: '好奇繞行偵察並維持前游換氣' };
      case 'glide':
        return { stateLabel: '持續巡航', category: 'cruising', detail: '順流省力滑行（水流持續過鰓）' };
      default:
        return { stateLabel: '持續巡航', category: 'cruising', detail: cruiseLabel };
    }
  };

  interface MaldivesCatalogDef {
    id: string;
    commonName: string;
    scientificName: string;
    category: string;
    zone: string;
    scheduleHint: string;
    bioSummary: string;
    radius: number;
    getState: (season: MaldivesSeason, phase: TimePhase) => {
      activeNow: boolean;
      behavior: string;
      behaviorStateLabel: string;
      behaviorCategory: BehaviorCategory;
      abundanceCount: number;
    };
    getPos: (out: THREE.Vector3) => void;
    getDir: (out: THREE.Vector3) => void;
  }

  const catalog: MaldivesCatalogDef[] = [
    {
      id: 'manta',
      commonName: '珊瑚礁鬼蝠魟',
      scientificName: 'Mobula alfredi',
      category: '軟骨魚',
      zone: '芭環礁・哈尼法魯清潔站',
      scheduleHint: '5–11月西南季風白天最密集',
      bioSummary: '體寬 3～5 公尺、無尾刺，常於清潔站盤旋或在表層張口濾食浮游生物。',
      radius: 6.4,
      getState: (s, p) => {
        if (p === 'night') {
          return {
            activeNow: false,
            behavior: '離岸深海夜間持續滑翔',
            behaviorStateLabel: '離岸巡游',
            behaviorCategory: 'cruising',
            abundanceCount: 0,
          };
        }
        const count =
          s === 'southwest_monsoon'
            ? p === 'day'
              ? 3
              : 2
            : p === 'day' || p === 'dawn'
              ? 1
              : 0;
        if (count === 0) {
          return {
            activeNow: false,
            behavior: '外海游離巡弋',
            behaviorStateLabel: '離岸巡游',
            behaviorCategory: 'cruising',
            abundanceCount: 0,
          };
        }
        const leadMode = mantaBehaviors[0].mode;
        if (leadMode === 'cleaning_hover') {
          return {
            activeNow: true,
            behavior: count > 1 ? `清潔站盤旋讓清潔魚清理（${count}隻）` : '清潔站盤旋讓清潔魚清理',
            behaviorStateLabel: '清潔中',
            behaviorCategory: 'cleaning',
            abundanceCount: count,
          };
        }
        if (leadMode === 'barrel_feeding') {
          return {
            activeNow: true,
            behavior: count > 1 ? `表層翻滾張口濾食浮游生物（${count}隻）` : '表層翻滾張口濾食浮游生物',
            behaviorStateLabel: '進食中',
            behaviorCategory: 'feeding',
            abundanceCount: count,
          };
        }
        if (leadMode === 'courtship_train' && count >= 2) {
          return {
            activeNow: true,
            behavior: `求偶列車縱隊跟隨翻飛（${count}隻）`,
            behaviorStateLabel: '求偶中',
            behaviorCategory: 'courtship',
            abundanceCount: count,
          };
        }
        return {
          activeNow: true,
          behavior: count > 1 ? `環礁滑翔持續換氣巡游（${count}隻）` : '環礁滑翔持續換氣巡游',
          behaviorStateLabel: '持續巡航',
          behaviorCategory: 'cruising',
          abundanceCount: count,
        };
      },
      getPos: (o) => o.copy(mantas[0].group.position),
      getDir: (o) => mantas[0].group.getWorldDirection(o),
    },
    {
      id: 'whale-shark',
      commonName: '鯨鯊',
      scientificName: 'Rhincodon typus',
      category: '軟骨魚',
      zone: '南阿里環礁・Maamigili 外海',
      scheduleHint: '全年可見，5–11月白天高機率',
      bioSummary: '世界最大魚類，性情溫馴，體表具獨特白色斑點與條紋，於表層至中層持續游泳濾食。',
      radius: 9.8,
      getState: (s, p) => {
        if (p === 'night') {
          return {
            activeNow: false,
            behavior: '深水層持續游泳覓食',
            behaviorStateLabel: '深海巡游',
            behaviorCategory: 'cruising',
            abundanceCount: 0,
          };
        }
        const active = s === 'southwest_monsoon' || p === 'day';
        if (!active) {
          return {
            activeNow: false,
            behavior: '外海深層持續巡航',
            behaviorStateLabel: '外海巡游',
            behaviorCategory: 'cruising',
            abundanceCount: 0,
          };
        }
        if (whaleState.mode === 'hunting') {
          return {
            activeNow: true,
            behavior: '表層張口濾食浮游生物（持續推進）',
            behaviorStateLabel: '進食中',
            behaviorCategory: 'feeding',
            abundanceCount: 1,
          };
        }
        if (whaleState.mode === 'curious_pass') {
          return {
            activeNow: true,
            behavior: '貼近礁緣溫馴伴游（撞擊換氣）',
            behaviorStateLabel: '持續巡航',
            behaviorCategory: 'cruising',
            abundanceCount: 1,
          };
        }
        return {
          activeNow: true,
          behavior: '外海斜坡穩定濾食巡航（終生持續游泳）',
          behaviorStateLabel: '持續巡航',
          behaviorCategory: 'cruising',
          abundanceCount: 1,
        };
      },
      getPos: (o) => o.copy(whaleShark.group.position),
      getDir: (o) => whaleShark.group.getWorldDirection(o),
    },
    {
      id: 'grey-reef',
      commonName: '灰礁鯊',
      scientificName: 'Carcharhinus amblyrhynchos',
      category: '軟骨魚',
      zone: '阿里 / 費利杜環礁水道 (Kandu)',
      scheduleHint: '全年 24 小時持續游動，12–4月乾季水道成群',
      bioSummary: '強制撞擊換氣鯊魚，必須終生持續游泳以呼吸，常成群於環礁水道口頂流巡邏。',
      radius: 6.4,
      getState: (s, p) => {
        const count = s === 'northeast_dry' ? 3 : 1;
        const effectiveMode =
          greyStates[0].mode === 'courtship' && count < 2 ? 'cruise' : greyStates[0].mode;
        const desc = describeSharkBehavior(
          effectiveMode,
          '水道入流口加速衝刺捕獵礁魚',
          p === 'night' ? '水道夜巡持續撞擊換氣' : '水道頂流持續游泳換氣'
        );
        return {
          activeNow: true,
          behavior: count > 1 ? `${desc.detail}（${count}隻）` : desc.detail,
          behaviorStateLabel: desc.stateLabel,
          behaviorCategory: desc.category,
          abundanceCount: count,
        };
      },
      getPos: (o) => o.copy(greySharks[0].group.position),
      getDir: (o) => greySharks[0].group.getWorldDirection(o),
    },
    {
      id: 'whitetip-reef',
      commonName: '白鰭礁鯊',
      scientificName: 'Triaenodon obesus',
      category: '軟骨魚',
      zone: '環礁礁盤・House Reef 外緣',
      scheduleHint: '全年持續巡游（白天低速貼礁／夜晚高速獵食）',
      bioSummary: '背鰭與尾鰭尖端明顯呈白色，白天沿礁盤慢速持續巡航，黃昏至夜間高速穿梭礁縫狩獵。',
      radius: 5.2,
      getState: (_s, p) => {
        const huntingHour = p === 'night' || p === 'dusk';
        const st = whitetipStates[0];
        if (st.mode === 'courtship') {
          return {
            activeNow: true,
            behavior: '礁盤雙鯊追尾求偶繞游（2隻）',
            behaviorStateLabel: '求偶中',
            behaviorCategory: 'courtship',
            abundanceCount: 2,
          };
        }
        if (huntingHour || st.mode === 'hunting') {
          return {
            activeNow: true,
            behavior: huntingHour
              ? '礁盤礁縫高速穿梭獵食（2隻）'
              : '貼礁加速追捕小型礁魚（2隻）',
            behaviorStateLabel: '進食中',
            behaviorCategory: 'hunting',
            abundanceCount: 2,
          };
        }
        return {
          activeNow: true,
          behavior: '沿白沙礁緣低速持續巡航換氣（2隻）',
          behaviorStateLabel: '持續巡航',
          behaviorCategory: 'cruising',
          abundanceCount: 2,
        };
      },
      getPos: (o) => o.copy(whitetipSharks[0].group.position),
      getDir: (o) => whitetipSharks[0].group.getWorldDirection(o),
    },
    {
      id: 'blacktip-reef',
      commonName: '黑鰭礁鯊',
      scientificName: 'Carcharhinus melanopterus',
      category: '軟骨魚',
      zone: '度假村淺灘潟湖・水上屋礁坪',
      scheduleHint: '全年 24 小時持續巡游（白天淺潟湖最常見）',
      bioSummary: '強制撞擊換氣型淺海礁鯊，終日持續穿梭於白沙潟湖、水上屋木樁與礁坪邊緣。',
      radius: 5.0,
      getState: (_s, p) => {
        const desc = describeSharkBehavior(
          blacktipState.mode === 'courtship' ? 'cruise' : blacktipState.mode,
          '淺潟湖加速追捕銀魚群進食',
          p === 'night' ? '夜間礁緣持續游泳換氣' : '淺白沙潟湖持續巡航換氣'
        );
        return {
          activeNow: true,
          behavior: desc.detail,
          behaviorStateLabel: desc.stateLabel,
          behaviorCategory: desc.category,
          abundanceCount: 1,
        };
      },
      getPos: (o) => o.copy(blacktipShark.group.position),
      getDir: (o) => blacktipShark.group.getWorldDirection(o),
    },
    {
      id: 'eagle-ray',
      commonName: '斑點鷹魟',
      scientificName: 'Aetobatus narinari',
      category: '軟骨魚',
      zone: '南北馬列 / 阿里環礁水道',
      scheduleHint: '全年可見，12–4月乾季大群編隊',
      bioSummary: '深色背部佈滿白色斑點，善於在強流中編隊滑翔、貼沙挖掘貝類或展開求偶伴飛。',
      radius: 6.2,
      getState: (s, p) => {
        if (p === 'night') {
          return {
            activeNow: false,
            behavior: '深沙區夜間巡弋',
            behaviorStateLabel: '夜間巡游',
            behaviorCategory: 'cruising',
            abundanceCount: 0,
          };
        }
        const count = s === 'northeast_dry' ? 3 : 1;
        if (eagleState.mode === 'feeding') {
          return {
            activeNow: true,
            behavior: count > 1 ? `低飛貼沙搜尋貝類進食（${count}隻）` : '低飛貼沙搜尋貝類進食',
            behaviorStateLabel: '進食中',
            behaviorCategory: 'feeding',
            abundanceCount: count,
          };
        }
        if (eagleState.mode === 'courtship' && count >= 2) {
          return {
            activeNow: true,
            behavior: `水道緊密同步求偶編隊（${count}隻）`,
            behaviorStateLabel: '求偶中',
            behaviorCategory: 'courtship',
            abundanceCount: count,
          };
        }
        const motion = eagleState.mode === 'soar_glide' ? '乘強流展翼 V 字滑翔' : '同步拍翼編隊巡航';
        return {
          activeNow: true,
          behavior: count > 1 ? `${motion}（${count}隻）` : motion,
          behaviorStateLabel: '持續巡航',
          behaviorCategory: 'cruising',
          abundanceCount: count,
        };
      },
      getPos: (o) => o.copy(eagleRays[0].group.position),
      getDir: (o) => eagleRays[0].group.getWorldDirection(o),
    },
    {
      id: 'hawksbill',
      commonName: '玳瑁',
      scientificName: 'Eretmochelys imbricata',
      category: '海龜',
      zone: '馬列 / 芭環礁珊瑚礁壁',
      scheduleHint: '全年可見（白天珊瑚礁壁進食與換氣）',
      bioSummary: '鷹喙狀尖嘴與鮮豔玳瑁紋背甲，主食海綿與軟珊瑚，並定時上浮至水面肺部換氣。',
      radius: 4.2,
      getState: (_s, p) => {
        if (p === 'night') {
          return {
            activeNow: true,
            behavior: '珊瑚礁壁凹處夜間休眠',
            behaviorStateLabel: '休眠中',
            behaviorCategory: 'resting',
            abundanceCount: 1,
          };
        }
        const tm = turtleStates[0].mode;
        if (tm === 'surfacing') {
          return {
            activeNow: true,
            behavior: '上浮至海面進行肺部換氣',
            behaviorStateLabel: '換氣中',
            behaviorCategory: 'breathing',
            abundanceCount: 1,
          };
        }
        if (tm === 'grazing') {
          return {
            activeNow: true,
            behavior: '低頭啃食珊瑚礁壁海綿與軟珊瑚',
            behaviorStateLabel: '進食中',
            behaviorCategory: 'feeding',
            abundanceCount: 1,
          };
        }
        return {
          activeNow: true,
          behavior: '沿珊瑚礁壁悠閒滑行巡游',
          behaviorStateLabel: '持續巡航',
          behaviorCategory: 'cruising',
          abundanceCount: 1,
        };
      },
      getPos: (o) => o.copy(hawksbillTurtle.group.position),
      getDir: (o) => hawksbillTurtle.group.getWorldDirection(o),
    },
    {
      id: 'green-turtle',
      commonName: '綠蠵龜',
      scientificName: 'Chelonia mydas',
      category: '海龜',
      zone: '拉環礁海草床・平緩礁區',
      scheduleHint: '全年可見（白天海草床進食與換氣）',
      bioSummary: '體型較玳瑁圓潤大型，以海草與藻類為主食，白天於海草床啃食並定時上浮換氣。',
      radius: 4.4,
      getState: (_s, p) => {
        if (p === 'night') {
          return {
            activeNow: true,
            behavior: '平緩礁石平台夜間休眠',
            behaviorStateLabel: '休眠中',
            behaviorCategory: 'resting',
            abundanceCount: 1,
          };
        }
        const tm = turtleStates[1].mode;
        if (tm === 'surfacing') {
          return {
            activeNow: true,
            behavior: '上浮至海面進行肺部換氣',
            behaviorStateLabel: '換氣中',
            behaviorCategory: 'breathing',
            abundanceCount: 1,
          };
        }
        if (tm === 'grazing') {
          return {
            activeNow: true,
            behavior: '海草床緩慢低頭啃食海草與藻類',
            behaviorStateLabel: '進食中',
            behaviorCategory: 'feeding',
            abundanceCount: 1,
          };
        }
        return {
          activeNow: true,
          behavior: '潟湖礁坪平緩滑行巡游',
          behaviorStateLabel: '持續巡航',
          behaviorCategory: 'cruising',
          abundanceCount: 1,
        };
      },
      getPos: (o) => o.copy(greenTurtle.group.position),
      getDir: (o) => greenTurtle.group.getWorldDirection(o),
    },
    {
      id: 'napoleon',
      commonName: '蘇眉魚（曲紋唇魚）',
      scientificName: 'Cheilinus undulatus',
      category: '大型硬骨魚',
      zone: '阿里 / 美慕環礁水道口斜坡',
      scheduleHint: '全年可見（白天水道口巡邏與清潔）',
      bioSummary: '額頭具明顯隆起、體色呈藍綠並帶迷宮紋路，以棘冠海星與甲殼類為食。',
      radius: 4.8,
      getState: (_s, p) => {
        if (p === 'night') {
          return {
            activeNow: false,
            behavior: '礁洞內夜間隱蔽休息',
            behaviorStateLabel: '休眠中',
            behaviorCategory: 'resting',
            abundanceCount: 0,
          };
        }
        if (wrasseState.mode === 'cleaning') {
          return {
            activeNow: true,
            behavior: '礁頂定點懸停讓清潔魚清理鰓部',
            behaviorStateLabel: '清潔中',
            behaviorCategory: 'cleaning',
            abundanceCount: 1,
          };
        }
        if (wrasseState.mode === 'feeding') {
          return {
            activeNow: true,
            behavior: '礁坡覓食棘冠海星與甲殼類',
            behaviorStateLabel: '進食中',
            behaviorCategory: 'feeding',
            abundanceCount: 1,
          };
        }
        return {
          activeNow: true,
          behavior: '水道口頂流穩定巡邏',
          behaviorStateLabel: '持續巡航',
          behaviorCategory: 'cruising',
          abundanceCount: 1,
        };
      },
      getPos: (o) => o.copy(napoleonWrasse.group.position),
      getDir: (o) => napoleonWrasse.group.getWorldDirection(o),
    },
    {
      id: 'nurse-shark',
      commonName: '護士鯊（鏽色鬚鯊）',
      scientificName: 'Nebrius ferrugineus',
      category: '軟骨魚',
      zone: '費利杜環礁・Alimatha 外礁',
      scheduleHint: '全年持續巡游（黃昏與夜潛進食最活躍）',
      bioSummary: '吻部具味覺觸鬚、性情溫和，白天貼底緩慢巡游，傍晚至夜間於外礁集結強力吸食獵物。',
      radius: 5.5,
      getState: (_s, p) => {
        const activeHunt = p === 'dusk' || p === 'night';
        const st = nurseStates[0];
        if (st.mode === 'courtship') {
          return {
            activeNow: true,
            behavior: '雙鯊貼底並行求偶追隨（2隻）',
            behaviorStateLabel: '求偶中',
            behaviorCategory: 'courtship',
            abundanceCount: 2,
          };
        }
        if (activeHunt || st.mode === 'hunting') {
          return {
            activeNow: true,
            behavior: activeHunt
              ? '外礁礁縫強力吸食甲殼類與小魚（2隻）'
              : '低空觸鬚探測沙底覓食（2隻）',
            behaviorStateLabel: '進食中',
            behaviorCategory: 'feeding',
            abundanceCount: 2,
          };
        }
        return {
          activeNow: true,
          behavior: '外礁深沙低速持續貼底巡游（2隻）',
          behaviorStateLabel: '持續巡航',
          behaviorCategory: 'cruising',
          abundanceCount: 2,
        };
      },
      getPos: (o) => o.copy(nurseSharks[0].group.position),
      getDir: (o) => nurseSharks[0].group.getWorldDirection(o),
    },
    {
      id: 'hammerhead',
      commonName: '雙髻鯊（鎚頭鯊）',
      scientificName: 'Sphyrna lewini',
      category: '軟骨魚',
      zone: '拉斯杜環礁・Madivaru 深藍斷崖',
      scheduleHint: '12–4月東北乾季 × 清晨日出前後',
      bioSummary: '強制撞擊換氣遠洋鯊魚，乾季清晨自深海持續游泳上浮至懸崖外緣並以微傾側泳姿節能巡航。',
      radius: 7.2,
      getState: (s, p) => {
        const present = s === 'northeast_dry' && p === 'dawn';
        if (!present) {
          return {
            activeNow: false,
            behavior: '深藍外海持續巡航（乾季清晨上浮）',
            behaviorStateLabel: '深海巡游',
            behaviorCategory: 'cruising',
            abundanceCount: 0,
          };
        }
        const desc = describeSharkBehavior(
          hammerStates[0].mode,
          '電場掃描加速追擊中層洄游魚',
          '斷崖清晨傾側節能持續巡航'
        );
        return {
          activeNow: true,
          behavior: `${desc.detail}（2隻）`,
          behaviorStateLabel: desc.stateLabel,
          behaviorCategory: desc.category,
          abundanceCount: 2,
        };
      },
      getPos: (o) => o.copy(hammerheads[0].group.position),
      getDir: (o) => hammerheads[0].group.getWorldDirection(o),
    },
    {
      id: 'bluespotted-ray',
      commonName: '藍點箱魟',
      scientificName: 'Taeniura lymma',
      category: '軟骨魚',
      zone: '珊瑚礁盤與白沙地交界處',
      scheduleHint: '全年可見（白天礁沙交界常見）',
      bioSummary: '亮黃綠體盤佈滿螢光藍點，性格害羞，常貼近白沙波狀滑行並噴水翻沙覓食底棲小生物。',
      radius: 3.8,
      getState: (_s, p) => {
        if (p === 'night') {
          return {
            activeNow: false,
            behavior: '珊瑚岩下夜間隱蔽',
            behaviorStateLabel: '休眠中',
            behaviorCategory: 'resting',
            abundanceCount: 0,
          };
        }
        if (blueRayState.mode === 'feeding') {
          return {
            activeNow: true,
            behavior: '貼沙拍動體盤翻找底棲蝦蟹進食',
            behaviorStateLabel: '進食中',
            behaviorCategory: 'feeding',
            abundanceCount: 1,
          };
        }
        return {
          activeNow: true,
          behavior: '珊瑚礁與白沙交界貼地滑行',
          behaviorStateLabel: '持續巡航',
          behaviorCategory: 'cruising',
          abundanceCount: 1,
        };
      },
      getPos: (o) => o.copy(bluespottedRay.group.position),
      getDir: (o) => bluespottedRay.group.getWorldDirection(o),
    },
    {
      id: 'wreck-1',
      commonName: '環礁深海沉船',
      scientificName: 'Maldives Reef Wreck',
      category: '海底地標',
      zone: '外礁深水斜坡 (-18m)',
      scheduleHint: '全年可探訪（建議開啟手電筒）',
      bioSummary: '沉沒於外礁斜坡的探勘船骸，吸引大量擬花鮨、雀鯛與水母群棲息。',
      radius: 10.5,
      getState: () => ({
        activeNow: true,
        behavior: '人工魚礁微型生態棲地',
        behaviorStateLabel: '海底地標',
        behaviorCategory: 'landmark',
        abundanceCount: 1,
      }),
      getPos: (o) => o.copy(wreck.pos),
      getDir: (o) => o.set(0.6, 0, -0.8).normalize(),
    },
  ];

  // Helper to step per-shark continuous swimming rhythm (ALL sharks keep moving forward to breathe!)
  const stepSharkRhythm = (
    st: SharkRhythmState,
    safeDt: number,
    dynamics: WildlifeDynamics,
    curiousBias: number,
    allowCourtship: boolean
  ) => {
    const activity = THREE.MathUtils.clamp(dynamics.activityLevel, 0.4, 1.6);
    st.timer -= safeDt * (0.75 + activity * 0.45);
    if (st.timer <= 0) {
      const r = Math.random();
      const huntChance = THREE.MathUtils.clamp(
        0.18 + (dynamics.currentSurge - 0.85) * 0.25 + (activity - 1.0) * 0.12,
        0.1,
        0.4
      );
      const courtshipChance = allowCourtship ? 0.2 : 0;
      const curiousChance = curiousBias * (0.6 + dynamics.diverCalmness * 0.5);
      if (r < huntChance) {
        st.mode = 'hunting';
        st.timer = 5.0 + Math.random() * 5.0;
      } else if (r < huntChance + courtshipChance) {
        st.mode = 'courtship';
        st.timer = 11.0 + Math.random() * 8.0;
      } else if (r < huntChance + courtshipChance + curiousChance) {
        st.mode = 'curious_pass';
        st.timer = 7.5 + Math.random() * 6.0;
      } else if (r < huntChance + courtshipChance + curiousChance + 0.24) {
        st.mode = 'glide';
        st.timer = 6.5 + Math.random() * 6.0;
      } else {
        st.mode = 'cruise';
        st.timer = 8.5 + Math.random() * 7.5;
      }
    }

    // Never drops below 0.64x forward speed so every shark continuously maintains oxygenated water flow!
    const targetPace =
      (st.mode === 'hunting'
        ? 1.56
        : st.mode === 'courtship'
          ? 1.12
          : st.mode === 'glide'
            ? 0.68
            : st.mode === 'curious_pass'
              ? 0.92
              : 1.0) *
      (0.78 + 0.22 * dynamics.currentSurge) *
      (0.75 + 0.25 * activity);

    const targetTailFreq =
      st.mode === 'hunting'
        ? 1.54
        : st.mode === 'courtship'
          ? 1.14
          : st.mode === 'glide'
            ? 0.64
            : st.mode === 'curious_pass'
              ? 0.94
              : 1.0;

    const targetTailAmp =
      st.mode === 'hunting' ? 1.28 : st.mode === 'glide' ? 0.66 : 1.0;

    const blend = 1 - Math.exp(-2.1 * safeDt);
    st.pace += (targetPace - st.pace) * blend;
    st.tailFreqMul += (targetTailFreq - st.tailFreqMul) * blend;
    st.tailAmpMul += (targetTailAmp - st.tailAmpMul) * blend;
    st.curiousWeight += ((st.mode === 'curious_pass' ? 1 : 0) - st.curiousWeight) * (1 - Math.exp(-1.1 * safeDt));
    st.courtshipWeight += ((st.mode === 'courtship' ? 1 : 0) - st.courtshipWeight) * (1 - Math.exp(-1.2 * safeDt));
  };

  // Gently curve a cruising shark slightly closer to the diver during 'curious_pass' while keeping >= 5.8m clearance
  const applyCuriousDetour = (
    baseX: number,
    baseY: number,
    baseZ: number,
    diverPos: THREE.Vector3,
    weight: number,
    out: THREE.Vector3
  ) => {
    out.set(baseX, baseY, baseZ);
    if (weight < 0.01) return;
    _vecC.set(diverPos.x - baseX, (Math.min(-2.2, diverPos.y) - baseY) * 0.45, diverPos.z - baseZ);
    const dist = _vecC.length();
    if (dist > 6.5 && dist < 34) {
      const pull = Math.min(3.8, (dist - 6.0) * 0.32) * weight;
      out.addScaledVector(_vecC.normalize(), pull);
    }
  };

  // --- Per-Frame Kinematics & Authentic Marine Ecology Simulation modulated by OceanSceneController ---
  const update = (
    dt: number,
    elapsed: number,
    diverPos: THREE.Vector3,
    sunDir: THREE.Vector3,
    season: MaldivesSeason,
    timePhase: TimePhase,
    dynamics: WildlifeDynamics
  ): string | null => {
    const safeDt = Math.min(dt, 0.05);
    currentSeason = season;
    currentPhase = timePhase;

    const isDry = season === 'northeast_dry';
    const isNight = timePhase === 'night';
    const isDuskOrNight = timePhase === 'dusk' || timePhase === 'night';
    const isDawn = timePhase === 'dawn';
    const activity = THREE.MathUtils.clamp(dynamics.activityLevel, 0.4, 1.6);
    const surge = THREE.MathUtils.clamp(dynamics.currentSurge, 0.65, 1.5);

    // Adjust plankton marine snow visibility for Southwest Monsoon (5–11月 plankton bloom!)
    snowMat.opacity = isDry ? 0.34 : 0.72;
    snowMat.size = isDry ? 0.13 : 0.21;
    snowMat.color.setHex(isDry ? 0xc2f0ff : 0xbcf7df);

    // 1. Reef Manta Rays (Mobula alfredi): Cleaning Station Hover, Barrel-Roll Feeding, Mating Train Courtship & Reef Glide!
    const activeMantas = isNight ? 0 : isDry ? (timePhase === 'dusk' ? 0 : 1) : timePhase === 'day' ? 3 : 2;
    const mantaDamp = 1 - Math.exp(-1.15 * safeDt);

    // Lead manta decides group courtship train when >=2 mantas are active
    for (let i = 0; i < mantas.length; i++) {
      const m = mantas[i];
      const st = mantaBehaviors[i];
      m.group.visible = i < activeMantas;
      if (!m.group.visible) continue;

      if (i > 0 && mantaBehaviors[0].mode === 'courtship_train' && activeMantas >= 2) {
        // Followers join the iconic Maldives Manta Mating Train behind the lead female!
        st.mode = 'courtship_train';
      } else {
        st.timer -= safeDt * (0.75 + activity * 0.35);
        if (st.timer <= 0) {
          const roll = Math.random();
          const cleanProb =
            (dynamics.diverCalmness > 0.5 ? 0.38 : 0.24) + (isDry ? -0.04 : 0.06);
          const barrelProb = isDry ? 0.18 : 0.3;
          const courtProb = i === 0 && activeMantas >= 2 ? 0.2 : 0;
          if (roll < cleanProb) {
            st.mode = 'cleaning_hover';
            st.timer = 14.0 + Math.random() * 9.0;
          } else if (roll < cleanProb + barrelProb) {
            st.mode = 'barrel_feeding';
            st.timer = 10.0 + Math.random() * 7.5;
          } else if (roll < cleanProb + barrelProb + courtProb) {
            st.mode = 'courtship_train';
            st.timer = 13.0 + Math.random() * 8.0;
          } else {
            st.mode = 'reef_glide';
            st.timer = 11.0 + Math.random() * 8.5;
          }
        }
      }

      const targetClean = st.mode === 'cleaning_hover' ? 1 : 0;
      const targetBarrel = st.mode === 'barrel_feeding' ? 1 : 0;
      const targetCourt = st.mode === 'courtship_train' && activeMantas >= 2 ? 1 : 0;
      st.cleanWeight += (targetClean - st.cleanWeight) * mantaDamp;
      st.barrelWeight += (targetBarrel - st.barrelWeight) * mantaDamp;
      st.courtshipWeight += (targetCourt - st.courtshipWeight) * mantaDamp;

      const targetPace =
        (st.mode === 'cleaning_hover'
          ? 0.7
          : st.mode === 'barrel_feeding'
            ? 1.18
            : st.mode === 'courtship_train'
              ? 1.24
              : 1.0) *
        (0.78 + 0.22 * activity);
      st.pace += (targetPace - st.pace) * (1 - Math.exp(-2.0 * safeDt));

      st.u += m.speed * st.pace * safeDt;
      st.cleanAngle += (0.36 + i * 0.04) * st.pace * safeDt;
      if (st.barrelWeight > 0.05) {
        st.barrelRoll += 0.62 * st.barrelWeight * safeDt;
      }

      const leadU = mantaBehaviors[0].u;
      const computeMantaPos = (du: number, dca: number, out: THREE.Vector3) => {
        const t = st.u + du;
        // Reef figure-8 patrol path
        const glideX = Math.sin(t) * m.orbitRadiusX;
        const glideZ = Math.sin(t * 2.0) * 0.5 * m.orbitRadiusZ - 5.5;
        const glideY = m.centerY + Math.sin(t * 1.6) * 1.1;

        // Cleaning Station tight circular hover right above the Hanifaru Coral Bommie
        const ca = st.cleanAngle + dca;
        const cleanR = 4.35 + i * 1.15;
        const cleanX = dynamics.cleaningStationX + Math.cos(ca) * cleanR;
        const cleanZ = dynamics.cleaningStationZ + Math.sin(ca) * cleanR;
        const cleanY = -4.15 - i * 0.65 + Math.sin(ca * 2.0) * 0.35;

        // Mating Train: followers align tightly behind lead manta's sinuous figure-8 track!
        const trainT = leadU - i * 0.24 + du;
        const trainX = Math.sin(trainT) * mantas[0].orbitRadiusX;
        const trainZ = Math.sin(trainT * 2.0) * 0.5 * mantas[0].orbitRadiusZ - 5.5;
        const trainY = -3.4 + Math.sin(trainT * 2.4) * 1.35 - i * 0.25;

        // Surface barrel-roll filter feeding swoop
        const feedY = -2.25 - i * 0.4 + Math.sin(st.barrelRoll + du * 6.0) * 0.95;

        const cw = st.cleanWeight;
        const bw = st.barrelWeight;
        const tw = st.courtshipWeight;
        let px = THREE.MathUtils.lerp(glideX, cleanX, cw);
        let pz = THREE.MathUtils.lerp(glideZ, cleanZ, cw);
        let baseY = THREE.MathUtils.lerp(glideY, cleanY, cw);

        px = THREE.MathUtils.lerp(px, trainX, tw);
        pz = THREE.MathUtils.lerp(pz, trainZ, tw);
        baseY = THREE.MathUtils.lerp(baseY, trainY, tw);

        const py = THREE.MathUtils.lerp(baseY, feedY, bw * (1 - cw * 0.6) * (1 - tw * 0.8));
        out.set(px, py, pz);
      };

      computeMantaPos(0, 0, _pos);
      computeMantaPos(0.045, 0.065, _vecA);

      m.group.position.copy(_pos);
      m.group.lookAt(_vecA);
      const bankAngle =
        -Math.cos(st.u * 2.0) * 0.22 * (1 - st.cleanWeight) +
        st.cleanWeight * 0.26 +
        Math.sin(st.barrelRoll) * 0.35 * st.barrelWeight +
        Math.sin(leadU * 3.0 - i * 0.5) * 0.28 * st.courtshipWeight;
      m.group.rotateZ(bankAngle);
      if (st.barrelWeight > 0.02) {
        m.group.rotateX(Math.sin(st.barrelRoll) * 0.42 * st.barrelWeight);
      } else if (st.cleanWeight > 0.02) {
        m.group.rotateX(-0.08 * st.cleanWeight);
      }

      const beatRate =
        (st.mode === 'cleaning_hover'
          ? 1.55
          : st.mode === 'barrel_feeding'
            ? 2.65
            : st.mode === 'courtship_train'
              ? 2.8
              : 2.15) *
        (0.82 + 0.18 * activity);
      st.wingPhase += beatRate * safeDt;
      const ampScale = st.mode === 'cleaning_hover' ? 0.72 : st.mode === 'courtship_train' ? 1.12 : 1.0;
      const innerRot = Math.sin(st.wingPhase) * 0.34 * ampScale;
      const outerRot = Math.sin(st.wingPhase - 0.85) * 0.46 * ampScale;
      m.leftInner.rotation.z = -innerRot;
      m.leftOuter.rotation.z = -outerRot;
      m.rightInner.rotation.z = innerRot;
      m.rightOuter.rotation.z = outerRot;
      m.tail.rotation.x = Math.sin(st.wingPhase - 1.2) * 0.14;
    }

    // 2. Whale Shark (Rhincodon typus): Continuous ram-filter-feeding cruise (never stops swimming!)
    whaleShark.group.visible = !isNight && (!isDry || timePhase === 'day');
    if (whaleShark.group.visible) {
      stepSharkRhythm(whaleState, safeDt, dynamics, 0.2, false);
      whaleState.u += 0.098 * whaleState.pace * safeDt;
      whaleState.tailPhase += 2.35 * whaleState.tailFreqMul * safeDt;

      const wt = whaleState.u;
      const baseWy = whaleState.mode === 'hunting' ? -2.85 : isDry ? -5.8 : -3.8;
      applyCuriousDetour(
        Math.cos(wt) * 23.0 - 2.0,
        baseWy + Math.sin(wt * 2.0) * 0.75,
        Math.sin(wt) * 18.0 - 11.0,
        diverPos,
        whaleState.curiousWeight,
        _pos
      );
      const wnt = wt + 0.03;
      applyCuriousDetour(
        Math.cos(wnt) * 23.0 - 2.0,
        baseWy + Math.sin(wnt * 2.0) * 0.75,
        Math.sin(wnt) * 18.0 - 11.0,
        diverPos,
        whaleState.curiousWeight,
        _vecA
      );
      whaleShark.group.position.copy(_pos);
      whaleShark.group.lookAt(_vecA);
      whaleShark.tailPivot.rotation.y = Math.sin(whaleState.tailPhase) * 0.28 * whaleState.tailAmpMul;
      whaleShark.group.rotateY(Math.sin(whaleState.tailPhase - 0.5) * 0.04 * whaleState.tailAmpMul);
    }

    // 3. Grey Reef Sharks (Carcharhinus amblyrhynchos): Obligate ram ventilators — 24/7 continuous Kandu patrol + courtship pair-following!
    const activeGreys = isDry ? 3 : 1;
    for (let i = 0; i < greySharks.length; i++) {
      const g = greySharks[i];
      const st = greyStates[i];
      g.group.visible = i < activeGreys;
      if (!g.group.visible) continue;

      stepSharkRhythm(st, safeDt, dynamics, 0.22, i === 0 && activeGreys >= 2);
      st.u += 0.28 * st.pace * safeDt;
      st.tailPhase += 5.2 * st.tailFreqMul * safeDt;

      const leadCourtW = greyStates[0].courtshipWeight;
      const isCourtingFollower = i === 1 && activeGreys >= 2 && leadCourtW > 0.02;

      const gt = st.u;
      const offsetR = (i - 1) * 2.6;
      const ownX = Math.cos(gt) * (17.5 + offsetR) + 1.5;
      const ownZ = Math.sin(gt) * (11.5 + offsetR * 0.6) - 21.5;
      const ownY = -9.6 - i * 1.1 + Math.sin(gt * 1.7 + i) * 1.1;

      const gnt = gt + 0.04;
      const ownNX = Math.cos(gnt) * (17.5 + offsetR) + 1.5;
      const ownNZ = Math.sin(gnt) * (11.5 + offsetR * 0.6) - 21.5;
      const ownNY = -9.6 - i * 1.1 + Math.sin(gnt * 1.7 + i) * 1.1;

      if (isCourtingFollower) {
        // Male follows closely behind female's caudal fin in synchronized courtship swim!
        const followT = greyStates[0].u - 0.14;
        const fX = Math.cos(followT) * (17.5 - 2.6 + 0.45) + 1.5;
        const fZ = Math.sin(followT) * (11.5 - 1.56 + 0.35) - 21.5;
        const fY = -9.6 + Math.sin(followT * 1.7) * 1.1 - 0.25;

        const followNT = followT + 0.04;
        const fNX = Math.cos(followNT) * (17.5 - 2.6 + 0.45) + 1.5;
        const fNZ = Math.sin(followNT) * (11.5 - 1.56 + 0.35) - 21.5;
        const fNY = -9.6 + Math.sin(followNT * 1.7) * 1.1 - 0.25;

        _pos.set(
          THREE.MathUtils.lerp(ownX, fX, leadCourtW),
          THREE.MathUtils.lerp(ownY, fY, leadCourtW),
          THREE.MathUtils.lerp(ownZ, fZ, leadCourtW)
        );
        _vecA.set(
          THREE.MathUtils.lerp(ownNX, fNX, leadCourtW),
          THREE.MathUtils.lerp(ownNY, fNY, leadCourtW),
          THREE.MathUtils.lerp(ownNZ, fNZ, leadCourtW)
        );
      } else {
        applyCuriousDetour(ownX, ownY, ownZ, diverPos, st.curiousWeight, _pos);
        applyCuriousDetour(ownNX, ownNY, ownNZ, diverPos, st.curiousWeight, _vecA);
      }

      g.group.position.copy(_pos);
      g.group.lookAt(_vecA);
      g.tailPivot.rotation.y = Math.sin(st.tailPhase) * 0.34 * st.tailAmpMul;
      g.group.rotateY(Math.sin(st.tailPhase - 0.4) * 0.045 * st.tailAmpMul);
    }

    // 4. Whitetip Reef Sharks (Triaenodon obesus): Continuous reef-margin cruising 24/7 (calm slow glide by day, fast reef-top hunting at dusk/night!)
    for (let i = 0; i < whitetipSharks.length; i++) {
      const wt = whitetipSharks[i];
      const st = whitetipStates[i];
      wt.group.visible = true;

      stepSharkRhythm(st, safeDt, dynamics, isDuskOrNight ? 0.2 : 0.16, i === 0);
      const baseSpeed = isDuskOrNight ? 0.42 : 0.23;
      st.u += baseSpeed * st.pace * safeDt;
      st.tailPhase += (isDuskOrNight ? 6.0 : 3.9) * st.tailFreqMul * safeDt;

      const leadCourtW = whitetipStates[0].courtshipWeight;
      const isCourtingFollower = i === 1 && leadCourtW > 0.02;

      const t = st.u;
      const rx = isDuskOrNight ? 12.2 : 9.4;
      const rz = isDuskOrNight ? 10.6 : 8.2;
      const cx = -2.2 + i * 1.4;
      const cz = -2.5 + i * 1.6;
      const swimX = Math.sin(t * 1.15) * rx + cx;
      const swimZ = Math.cos(t * 0.9) * rz + cz;
      const hoverAlt = isDuskOrNight ? 1.65 : 1.05;
      const swimY = getSeabedHeight(swimX, swimZ) + hoverAlt + Math.sin(t * 2.1) * 0.35;

      const nt = t + 0.04;
      const nx = Math.sin(nt * 1.15) * rx + cx;
      const nz = Math.cos(nt * 0.9) * rz + cz;
      const ny = getSeabedHeight(nx, nz) + hoverAlt + Math.sin(nt * 2.1) * 0.35;

      if (isCourtingFollower) {
        const ft = whitetipStates[0].u - 0.16;
        const fx = Math.sin(ft * 1.15) * rx - 2.2 + 0.4;
        const fz = Math.cos(ft * 0.9) * rz - 2.5 + 0.4;
        const fy = getSeabedHeight(fx, fz) + hoverAlt + Math.sin(ft * 2.1) * 0.35;
        const fnt = ft + 0.04;
        const fnx = Math.sin(fnt * 1.15) * rx - 2.2 + 0.4;
        const fnz = Math.cos(fnt * 0.9) * rz - 2.5 + 0.4;
        const fny = getSeabedHeight(fnx, fnz) + hoverAlt + Math.sin(fnt * 2.1) * 0.35;

        _pos.set(
          THREE.MathUtils.lerp(swimX, fx, leadCourtW),
          THREE.MathUtils.lerp(swimY, fy, leadCourtW),
          THREE.MathUtils.lerp(swimZ, fz, leadCourtW)
        );
        _vecA.set(
          THREE.MathUtils.lerp(nx, fnx, leadCourtW),
          THREE.MathUtils.lerp(ny, fny, leadCourtW),
          THREE.MathUtils.lerp(nz, fnz, leadCourtW)
        );
      } else {
        _pos.set(swimX, swimY, swimZ);
        _vecA.set(nx, ny, nz);
      }

      wt.group.position.copy(_pos);
      wt.group.lookAt(_vecA);
      wt.tailPivot.rotation.y = Math.sin(st.tailPhase) * 0.35 * st.tailAmpMul;
      wt.group.rotateY(Math.sin(st.tailPhase - 0.4) * 0.04 * st.tailAmpMul);
    }

    // 5. Blacktip Reef Shark (Carcharhinus melanopterus): Obligate ram ventilator — 24/7 continuous shallow lagoon & reef-edge patrol!
    blacktipShark.group.visible = true;
    {
      stepSharkRhythm(blacktipState, safeDt, dynamics, 0.24, false);
      blacktipState.u += (isNight ? 0.28 : 0.34) * blacktipState.pace * safeDt;
      blacktipState.tailPhase += (isNight ? 5.0 : 5.8) * blacktipState.tailFreqMul * safeDt;

      const bt = blacktipState.u;
      const baseY = isNight ? -3.4 : -2.1;
      applyCuriousDetour(
        Math.cos(bt) * 12.2 + 7.2,
        baseY + Math.sin(bt * 2.3) * 0.38,
        Math.sin(bt) * 8.4 + 11.2,
        diverPos,
        blacktipState.curiousWeight,
        _pos
      );
      const bnt = bt + 0.04;
      applyCuriousDetour(
        Math.cos(bnt) * 12.2 + 7.2,
        baseY + Math.sin(bnt * 2.3) * 0.38,
        Math.sin(bnt) * 8.4 + 11.2,
        diverPos,
        blacktipState.curiousWeight,
        _vecA
      );
      blacktipShark.group.position.copy(_pos);
      blacktipShark.group.lookAt(_vecA);
      blacktipShark.tailPivot.rotation.y = Math.sin(blacktipState.tailPhase) * 0.35 * blacktipState.tailAmpMul;
    }

    // 6. Spotted Eagle Rays (Aetobatus narinari): Soaring formation, sand-skimming feeding & synchronized courtship!
    const activeEagles = isNight ? 0 : isDry ? 3 : 1;
    if (activeEagles > 0) {
      eagleState.timer -= safeDt * (0.8 + activity * 0.3);
      if (eagleState.timer <= 0) {
        const r = Math.random();
        if (r < 0.24) {
          eagleState.mode = 'feeding';
          eagleState.timer = 9.0 + Math.random() * 6.0;
        } else if (r < 0.24 + (activeEagles >= 2 ? 0.22 : 0)) {
          eagleState.mode = 'courtship';
          eagleState.timer = 10.0 + Math.random() * 7.0;
        } else if (r < 0.72) {
          eagleState.mode = 'soar_glide';
          eagleState.timer = 8.0 + Math.random() * 7.0;
        } else {
          eagleState.mode = 'formation_beat';
          eagleState.timer = 8.5 + Math.random() * 7.0;
        }
      }
      const eagleDamp = 1 - Math.exp(-1.7 * safeDt);
      eagleState.soarWeight += ((eagleState.mode === 'soar_glide' ? 1 : 0) - eagleState.soarWeight) * eagleDamp;
      eagleState.feedWeight += ((eagleState.mode === 'feeding' ? 1 : 0) - eagleState.feedWeight) * eagleDamp;
      eagleState.courtshipWeight +=
        ((eagleState.mode === 'courtship' && activeEagles >= 2 ? 1 : 0) - eagleState.courtshipWeight) * eagleDamp;

      const targetEaglePace =
        (eagleState.mode === 'feeding'
          ? 0.72
          : eagleState.mode === 'courtship'
            ? 1.18
            : eagleState.mode === 'soar_glide'
              ? 0.88
              : 1.06) *
        (0.8 + 0.2 * surge) *
        (0.78 + 0.22 * activity);
      eagleState.pace += (targetEaglePace - eagleState.pace) * eagleDamp;
      eagleState.u += 0.24 * eagleState.pace * safeDt;
      eagleState.flapPhase += (eagleState.mode === 'soar_glide' ? 0.95 : 2.75) * safeDt;
    }
    for (let i = 0; i < eagleRays.length; i++) {
      const er = eagleRays[i];
      er.group.visible = i < activeEagles;
      if (!er.group.visible) continue;

      const cw = eagleState.courtshipWeight;
      const lag = i === 0 ? 0 : THREE.MathUtils.lerp(i === 1 ? -0.16 : -0.18, -0.13 * i, cw);
      const lat = i === 0 ? 0 : THREE.MathUtils.lerp(i === 1 ? -2.6 : 2.6, 0.5 * (i === 1 ? -1 : 1), cw);
      const vertOff = i === 0 ? 0 : -0.45 * i * (1 - cw * 0.65);

      const et = eagleState.u + lag;
      const ex = Math.cos(et) * (15.5 + lat) - 2.5;
      const ez = Math.sin(et) * (12.5 + lat * 0.7) - 9.0;
      const cruiseY = -5.6 + vertOff + Math.sin(et * 1.8) * 0.85;
      const sandFeedY = getSeabedHeight(ex, ez) + 1.05 + i * 0.25;
      const ey = THREE.MathUtils.lerp(cruiseY, sandFeedY, eagleState.feedWeight);

      const ent = et + 0.04;
      const nex = Math.cos(ent) * (15.5 + lat) - 2.5;
      const nez = Math.sin(ent) * (12.5 + lat * 0.7) - 9.0;
      const ney = THREE.MathUtils.lerp(
        -5.6 + vertOff + Math.sin(ent * 1.8) * 0.85,
        getSeabedHeight(nex, nez) + 1.05 + i * 0.25,
        eagleState.feedWeight
      );

      er.group.position.set(ex, ey, ez);
      _vecA.set(nex, ney, nez);
      er.group.lookAt(_vecA);

      const flapAmp = 1 - eagleState.soarWeight * 0.72;
      const flap = eagleState.flapPhase + er.phase * (1 - cw * 0.8);
      const innerR = Math.sin(flap) * 0.38 * flapAmp + eagleState.soarWeight * 0.08;
      const outerR = Math.sin(flap - 0.75) * 0.48 * flapAmp + eagleState.soarWeight * 0.14;
      er.leftInner.rotation.z = -innerR;
      er.leftOuter.rotation.z = -outerR;
      er.rightInner.rotation.z = innerR;
      er.rightOuter.rotation.z = outerR;
      er.tail.rotation.x = Math.sin(flap - 1.1) * 0.12;
    }

    // 7 & 8. Hawksbill & Green Sea Turtles: Stochastic Cruising, Coral/Seagrass Feeding & Surfacing to Breathe!
    const turtleList = [hawksbillTurtle, greenTurtle];
    const turtleDamp = 1 - Math.exp(-1.4 * safeDt);
    for (let i = 0; i < turtleList.length; i++) {
      const tr = turtleList[i];
      const st = turtleStates[i];
      if (isNight) {
        tr.group.position.copy(tr.restPos);
        tr.group.rotation.set(0.05, 1.1 + i * 1.5, 0);
        tr.frontLeft.rotation.set(0.08, 0.2, -0.05);
        tr.frontRight.rotation.set(0.08, -0.2, 0.05);
        tr.head.rotation.set(0, Math.sin(elapsed * 0.5 + tr.phase) * 0.05, 0);
      } else {
        st.timer -= safeDt * (0.75 + activity * 0.35);
        if (st.timer <= 0) {
          const r = Math.random();
          if (r < 0.22) {
            st.mode = 'surfacing';
            st.timer = 9.0 + Math.random() * 4.5;
          } else if (r < 0.64) {
            st.mode = 'grazing';
            st.timer = 11.0 + Math.random() * 7.0;
          } else {
            st.mode = 'cruising';
            st.timer = 10.0 + Math.random() * 8.0;
          }
        }

        st.surfaceWeight += ((st.mode === 'surfacing' ? 1 : 0) - st.surfaceWeight) * turtleDamp;
        st.grazeWeight += ((st.mode === 'grazing' ? 1 : 0) - st.grazeWeight) * turtleDamp;
        const targetPace =
          (st.mode === 'grazing' ? 0.42 : st.mode === 'surfacing' ? 0.78 : 1.0) * (0.8 + 0.2 * activity);
        st.pace += (targetPace - st.pace) * turtleDamp;

        st.u += tr.speed * st.pace * safeDt;
        st.strokePhase += (st.mode === 'grazing' ? 1.45 : st.mode === 'surfacing' ? 3.2 : 2.55) * safeDt;

        const t = st.u;
        const x = tr.centerX + Math.cos(t) * tr.radius;
        const z = tr.centerZ + Math.sin(t) * tr.radius * 0.78;
        const reefFloorY = getSeabedHeight(x, z) + 0.85;
        const baseCruiseY = tr.baseY + Math.sin(t * 2.1) * 0.7;
        const grazedY = THREE.MathUtils.lerp(baseCruiseY, reefFloorY, st.grazeWeight * 0.75);
        const y = THREE.MathUtils.lerp(grazedY, -0.72, st.surfaceWeight);

        const nt = t + 0.05;
        const nx = tr.centerX + Math.cos(nt) * tr.radius;
        const nz = tr.centerZ + Math.sin(nt) * tr.radius * 0.78;
        const ny = THREE.MathUtils.lerp(
          THREE.MathUtils.lerp(tr.baseY + Math.sin(nt * 2.1) * 0.7, getSeabedHeight(nx, nz) + 0.85, st.grazeWeight * 0.75),
          -0.72,
          st.surfaceWeight
        );

        tr.group.position.set(x, y, z);
        _vecA.set(nx, ny, nz);
        tr.group.lookAt(_vecA);

        const stroke = st.strokePhase;
        const flapZ = Math.sin(stroke) * (0.45 - st.grazeWeight * 0.14);
        const sweepY = Math.cos(stroke) * (0.28 - st.grazeWeight * 0.1);
        tr.frontLeft.rotation.set(0.12, sweepY, -flapZ);
        tr.frontRight.rotation.set(0.12, -sweepY, flapZ);
        tr.rearLeft.rotation.z = Math.sin(stroke + 1.5) * 0.16;
        tr.rearRight.rotation.z = -Math.sin(stroke + 1.5) * 0.16;
        tr.head.rotation.y = Math.sin(elapsed * 0.9 + tr.phase) * 0.16;
        tr.head.rotation.x =
          st.grazeWeight * (0.28 + Math.sin(elapsed * 2.4 + i) * 0.09) - st.surfaceWeight * 0.24;
      }
    }

    // 9. Napoleon Wrasse (Cheilinus undulatus): Patrol, Reef Feeding & Cleaning Station Hover!
    napoleonWrasse.group.visible = !isNight;
    if (napoleonWrasse.group.visible) {
      wrasseState.timer -= safeDt * (0.8 + activity * 0.3);
      if (wrasseState.timer <= 0) {
        const r = Math.random();
        if (r < 0.32) {
          wrasseState.mode = 'cleaning';
          wrasseState.timer = 7.0 + Math.random() * 5.0;
        } else if (r < 0.64) {
          wrasseState.mode = 'feeding';
          wrasseState.timer = 8.0 + Math.random() * 6.0;
        } else {
          wrasseState.mode = 'patrol';
          wrasseState.timer = 10.0 + Math.random() * 7.5;
        }
      }
      const targetPace =
        (wrasseState.mode === 'cleaning' ? 0.18 : wrasseState.mode === 'feeding' ? 0.68 : 1.0) *
        (0.8 + 0.2 * activity);
      wrasseState.pace += (targetPace - wrasseState.pace) * (1 - Math.exp(-2.0 * safeDt));
      wrasseState.u += 0.21 * wrasseState.pace * safeDt;
      wrasseState.finPhase += (wrasseState.mode === 'cleaning' ? 2.4 : 3.8) * safeDt;

      const nt = wrasseState.u;
      const nx = Math.sin(nt) * 8.5 + 3.2;
      const nz = Math.cos(nt * 0.8) * 6.5 - 11.5;
      const ny = (wrasseState.mode === 'feeding' ? -8.2 : -7.0) + Math.sin(nt * 1.9) * 0.85;
      const nNext = nt + 0.04;
      napoleonWrasse.group.position.set(nx, ny, nz);
      _vecA.set(
        Math.sin(nNext) * 8.5 + 3.2,
        (wrasseState.mode === 'feeding' ? -8.2 : -7.0) + Math.sin(nNext * 1.9) * 0.85,
        Math.cos(nNext * 0.8) * 6.5 - 11.5
      );
      napoleonWrasse.group.lookAt(_vecA);
      napoleonWrasse.tailPivot.rotation.y =
        Math.sin(wrasseState.finPhase) * (wrasseState.mode === 'cleaning' ? 0.12 : 0.24);
      napoleonWrasse.pecLeft.rotation.y = Math.sin(wrasseState.finPhase * 0.9) * 0.44;
      napoleonWrasse.pecRight.rotation.y = -Math.sin(wrasseState.finPhase * 0.9) * 0.44;
    }

    // 10. Tawny Nurse Sharks (Nebrius ferrugineus): Continuous slow benthic cruise by day, active suction feeding & courtship at dusk/night!
    for (let i = 0; i < nurseSharks.length; i++) {
      const ns = nurseSharks[i];
      const st = nurseStates[i];
      ns.group.visible = true;

      stepSharkRhythm(st, safeDt, dynamics, 0.15, i === 0);
      const baseSpeed = isDuskOrNight ? 0.31 : 0.18;
      st.u += baseSpeed * st.pace * safeDt;
      st.tailPhase += (isDuskOrNight ? 4.5 : 2.9) * st.tailFreqMul * safeDt;

      const leadCourtW = nurseStates[0].courtshipWeight;
      const isCourtingFollower = i === 1 && leadCourtW > 0.02;

      const t = st.u;
      const rx = 11.2 + i * 1.4;
      const rz = 9.2 + i * 1.2;
      const swimX = Math.cos(t) * rx + 4.2;
      const swimZ = Math.sin(t) * rz - 17.0;
      const alt = isDuskOrNight ? 2.0 : 1.15;
      const swimY = getSeabedHeight(swimX, swimZ) + alt + Math.sin(t * 1.7) * 0.45;
      const nt = t + 0.04;
      const nx = Math.cos(nt) * rx + 4.2;
      const nz = Math.sin(nt) * rz - 17.0;
      const ny = getSeabedHeight(nx, nz) + alt + Math.sin(nt * 1.7) * 0.45;

      if (isCourtingFollower) {
        const ft = nurseStates[0].u - 0.17;
        const fx = Math.cos(ft) * 11.2 + 4.8;
        const fz = Math.sin(ft) * 9.2 - 16.6;
        const fy = getSeabedHeight(fx, fz) + alt + Math.sin(ft * 1.7) * 0.45;
        const fnt = ft + 0.04;
        const fnx = Math.cos(fnt) * 11.2 + 4.8;
        const fnz = Math.sin(fnt) * 9.2 - 16.6;
        const fny = getSeabedHeight(fnx, fnz) + alt + Math.sin(fnt * 1.7) * 0.45;

        _pos.set(
          THREE.MathUtils.lerp(swimX, fx, leadCourtW),
          THREE.MathUtils.lerp(swimY, fy, leadCourtW),
          THREE.MathUtils.lerp(swimZ, fz, leadCourtW)
        );
        _vecA.set(
          THREE.MathUtils.lerp(nx, fnx, leadCourtW),
          THREE.MathUtils.lerp(ny, fny, leadCourtW),
          THREE.MathUtils.lerp(nz, fnz, leadCourtW)
        );
      } else {
        _pos.set(swimX, swimY, swimZ);
        _vecA.set(nx, ny, nz);
      }

      ns.group.position.copy(_pos);
      ns.group.lookAt(_vecA);
      ns.tailPivot.rotation.y = Math.sin(st.tailPhase) * 0.34 * st.tailAmpMul;
    }

    // 11. Scalloped Hammerhead Sharks (Sphyrna lewini): Obligate ram ventilators — rolled energy-saving dawn swim along Rasdhoo Drop-Off Wall!
    const hammerVisible = isDry && isDawn;
    for (let i = 0; i < hammerheads.length; i++) {
      const hh = hammerheads[i];
      const st = hammerStates[i];
      hh.group.visible = hammerVisible;
      if (!hammerVisible) continue;

      stepSharkRhythm(st, safeDt, dynamics, 0.18, i === 0);
      st.u += 0.24 * st.pace * safeDt;
      st.tailPhase += 4.9 * st.tailFreqMul * safeDt;

      const ht = st.u;
      const hx = Math.sin(ht) * 14.5 - 10.5 + i * 3.8;
      const hz = -25.5 + Math.cos(ht) * 8.5 - i * 2.2;
      const hy = -9.8 - i * 1.4 + Math.sin(ht * 1.5) * 1.2;
      const hnt = ht + 0.04;
      hh.group.position.set(hx, hy, hz);
      _vecA.set(
        Math.sin(hnt) * 14.5 - 10.5 + i * 3.8,
        -9.8 - i * 1.4 + Math.sin(hnt * 1.5) * 1.2,
        -25.5 + Math.cos(hnt) * 8.5 - i * 2.2
      );
      hh.group.lookAt(_vecA);
      // Real scalloped hammerhead rolled-swimming posture (~10 deg bank reduces hydrodynamic drag by ~10%!)
      hh.group.rotateZ(0.16 * (i % 2 === 0 ? 1 : -1));
      hh.tailPivot.rotation.y = Math.sin(st.tailPhase) * 0.35 * st.tailAmpMul;
      hh.group.rotateY(Math.sin(st.tailPhase * 0.5) * (st.mode === 'hunting' ? 0.13 : 0.08));
    }

    // 12. Bluespotted Ribbontail Ray (Taeniura lymma): Sand-skimming glide & benthic feeding!
    bluespottedRay.group.visible = !isNight;
    if (bluespottedRay.group.visible) {
      blueRayState.timer -= safeDt * (0.8 + activity * 0.3);
      if (blueRayState.timer <= 0) {
        blueRayState.mode = blueRayState.mode === 'glide' ? 'feeding' : 'glide';
        blueRayState.timer = blueRayState.mode === 'feeding' ? 7.0 + Math.random() * 5.5 : 10.0 + Math.random() * 8.5;
      }
      const rayDamp = 1 - Math.exp(-1.9 * safeDt);
      blueRayState.feedWeight += ((blueRayState.mode === 'feeding' ? 1 : 0) - blueRayState.feedWeight) * rayDamp;
      const targetPace = (blueRayState.mode === 'feeding' ? 0.28 : 1.0) * (0.8 + 0.2 * activity);
      blueRayState.pace += (targetPace - blueRayState.pace) * rayDamp;
      blueRayState.u += 0.25 * blueRayState.pace * safeDt;
      blueRayState.discPhase += (blueRayState.mode === 'feeding' ? 6.8 : 5.2) * safeDt;

      const rt = blueRayState.u;
      const rx = Math.cos(rt) * 6.2 + 2.5;
      const rz = Math.sin(rt * 1.3) * 5.4 + 2.8;
      const hoverH = THREE.MathUtils.lerp(0.44, 0.2, blueRayState.feedWeight);
      const ry = getSeabedHeight(rx, rz) + hoverH + Math.sin(blueRayState.discPhase * 0.5) * 0.05;
      const rnt = rt + 0.05;
      const nrx = Math.cos(rnt) * 6.2 + 2.5;
      const nrz = Math.sin(rnt * 1.3) * 5.4 + 2.8;
      bluespottedRay.group.position.set(rx, ry, rz);
      _vecA.set(nrx, getSeabedHeight(nrx, nrz) + hoverH, nrz);
      bluespottedRay.group.lookAt(_vecA);
      bluespottedRay.discMesh.scale.y = 1.0 + Math.sin(blueRayState.discPhase) * (0.14 + blueRayState.feedWeight * 0.08);
      bluespottedRay.tailPivot.rotation.y = Math.sin(blueRayState.discPhase * 0.75) * 0.18;
    }

    // Bioluminescent Jellyfish (brighter at dusk/night)
    for (let i = 0; i < jellyfish.length; i++) {
      const jf = jellyfish[i];
      const pulse = Math.sin(elapsed * 2.1 + jf.phase);
      jf.bell.scale.set(1.0 + pulse * 0.15, 1.0 - pulse * 0.18, 1.0 + pulse * 0.15);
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

    // Swaying Seagrass & Kelp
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

    // Boids Tropical Reef Fish Schools
    for (let i = 0; i < fishCount; i++) {
      const b = boids[i];
      const home = schoolCenters[b.schoolIdx];
      const orbitA = elapsed * 0.32 + b.schoolIdx * 2.1;
      _vecA.set(
        home.x + Math.cos(orbitA) * 5.2,
        home.y + Math.sin(orbitA * 1.3) * 1.2,
        home.z + Math.sin(orbitA) * 4.8
      );
      _vecB.subVectors(_vecA, b.pos);
      const distHome = _vecB.length();
      if (distHome > 0.01) {
        b.vel.addScaledVector(_vecB.normalize(), Math.min(2.6, distHome * 0.38) * safeDt);
      }
      b.vel.x += -Math.sin(elapsed * 0.8 + b.phase) * 0.45 * safeDt;
      b.vel.z += Math.cos(elapsed * 0.8 + b.phase) * 0.45 * safeDt;

      _vecC.subVectors(b.pos, diverPos);
      const distDiver = _vecC.length();
      if (distDiver < 4.5 && distDiver > 0.05) {
        b.vel.addScaledVector(_vecC.normalize(), (4.5 - distDiver) * 4.2 * safeDt);
      }

      const speed = b.vel.length();
      const targetSpeed = distDiver < 4.5 ? 4.4 : isNight ? 1.3 : 2.3;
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

    // Volumetric God Rays tilted with solar refraction
    const tiltX = -sunDir.z * 0.35;
    const tiltZ = sunDir.x * 0.35;
    for (let i = 0; i < rayShafts.length; i++) {
      rayShafts[i].rotation.x = tiltX;
      rayShafts[i].rotation.z = tiltZ;
    }

    // Plankton Drift
    const sAttr = snowGeo.attributes.position as THREE.BufferAttribute;
    const sArr = sAttr.array as Float32Array;
    for (let i = 0; i < snowCount; i++) {
      const idx = i * 3;
      sArr[idx] += Math.sin(elapsed * 0.4 + i) * 0.06 * safeDt;
      sArr[idx + 1] += 0.08 * safeDt;
      if (sArr[idx + 1] > -0.4) sArr[idx + 1] = -22.5;
    }
    sAttr.needsUpdate = true;

    // Rising Bubbles (Boyle's law expansion)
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

    // Nearest active Maldives species callout
    let nearestLabel: string | null = null;
    let nearestDist = 12.5;
    for (let i = 0; i < catalog.length; i++) {
      const c = catalog[i];
      const st = c.getState(season, timePhase);
      if (!st.activeNow) continue;
      c.getPos(_vecA);
      const d = diverPos.distanceTo(_vecA);
      if (d < nearestDist) {
        nearestDist = d;
        nearestLabel = `${c.commonName} ${c.scientificName}`;
      }
    }
    return nearestLabel;
  };

  const getSpeciesLog = (diverPos: THREE.Vector3): MarineSpeciesEntry[] => {
    const entries: MarineSpeciesEntry[] = [];
    for (let i = 0; i < catalog.length; i++) {
      const c = catalog[i];
      const profile = MALDIVES_SPECIES_BY_ID.get(c.id);
      const st = c.getState(currentSeason, currentPhase);
      c.getPos(_vecA);
      const dist = diverPos.distanceTo(_vecA);
      const depth = Math.max(0, -_vecA.y);
      entries.push({
        id: c.id,
        commonName: profile?.commonName ?? c.commonName,
        scientificName: profile?.scientificName ?? c.scientificName,
        category: profile?.category ?? c.category,
        zone: profile?.zone ?? c.zone,
        behavior: st.behavior,
        behaviorStateLabel: st.behaviorStateLabel,
        behaviorCategory: st.behaviorCategory,
        respirationNote: profile?.respirationNote ?? '',
        maldivesEcologyFact: profile?.maldivesEcologyFact ?? '',
        conservationStatus: profile?.conservationStatus ?? '',
        scheduleHint: profile?.scheduleHint ?? c.scheduleHint,
        bioSummary: profile?.bioSummary ?? c.bioSummary,
        sizeInfo: profile?.sizeInfo ?? '',
        depthRange: profile?.depthRange ?? '',
        distanceMeters: Number(dist.toFixed(1)),
        depthMeters: Number(depth.toFixed(1)),
        inCloseRange: st.activeNow && dist < 17.0,
        activeNow: st.activeNow,
        abundanceCount: st.abundanceCount,
      });
    }
    // Sort active species first (by proximity), then dormant/off-season species so the user sees what's live right away!
    entries.sort((a, b) => {
      if (a.activeNow !== b.activeNow) return a.activeNow ? -1 : 1;
      return a.distanceMeters - b.distanceMeters;
    });
    return entries;
  };

  const getTargetPose = (
    id: string,
    outPos: THREE.Vector3,
    outDir: THREE.Vector3
  ): { radius: number; label: string; activeNow: boolean } | null => {
    for (let i = 0; i < catalog.length; i++) {
      const c = catalog[i];
      if (c.id === id) {
        const st = c.getState(currentSeason, currentPhase);
        c.getPos(outPos);
        c.getDir(outDir);
        return {
          radius: c.radius,
          label: `${c.commonName} ${c.scientificName}`,
          activeNow: st.activeNow,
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
