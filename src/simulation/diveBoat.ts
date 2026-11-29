import * as THREE from 'three';
import type { CpuWaterEngine } from './cpuWaterEngine';
import type { TimePhase } from '../types/simulation';

export interface BoatControlInput {
  throttle: number; // -1 (reverse) to +1 (forward)
  steer: number; // -1 (right/starboard) to +1 (left/port)
}

export interface DiveBoatHandle {
  group: THREE.Group;
  update: (
    dt: number,
    elapsed: number,
    waveStrength: number,
    waterEngine: CpuWaterEngine,
    controls: BoatControlInput,
    timePhase: TimePhase
  ) => void;
  triggerBowSplash: (waterEngine: CpuWaterEngine) => void;
  getPosition: (out: THREE.Vector3) => THREE.Vector3;
  getForward: (out: THREE.Vector3) => THREE.Vector3;
  getDiveDropPose: (outPos: THREE.Vector3, outDir: THREE.Vector3) => void;
  getSpeedKnots: () => number;
  getHeadingDeg: () => number;
  dispose: () => void;
}

interface WakeParticle {
  x: number;
  z: number;
  vx: number;
  vz: number;
  age: number;
  maxAge: number;
  baseScale: number;
}

const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();

function createTeakDeckTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#9c6b3f';
  ctx.fillRect(0, 0, size, size);

  const plankCount = 12;
  const plankW = size / plankCount;
  for (let i = 0; i < plankCount; i++) {
    const shade = (i % 3 === 0 ? 10 : i % 3 === 1 ? -8 : 3);
    ctx.fillStyle = `rgb(${158 + shade}, ${108 + Math.round(shade * 0.7)}, ${62 + Math.round(shade * 0.5)})`;
    ctx.fillRect(i * plankW + 1, 0, plankW - 2, size);

    // Subtle teak wood grain
    ctx.strokeStyle = 'rgba(72, 42, 18, 0.22)';
    ctx.lineWidth = 1;
    for (let g = 0; g < 4; g++) {
      const gx = i * plankW + 3 + (g / 4) * (plankW - 5);
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx + Math.sin(i + g) * 2, size);
      ctx.stroke();
    }

    // Dark caulk seam
    ctx.fillStyle = '#2d1c10';
    ctx.fillRect(i * plankW, 0, 1.5, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 4);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

/**
 * Lofted sculpted Maldives Dhoni hull geometry (pointed bow at +Z, transom stern at -Z).
 */
function createDhoniHullGeometry(
  length: number,
  maxHalfBeam: number,
  draft: number,
  freeboard: number
): THREE.BufferGeometry {
  const stations = 16;
  const profilePts = 9; // keel -> port bilge -> port gunwale -> stbd gunwale -> stbd bilge -> keel
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let s = 0; s <= stations; s++) {
    const u = s / stations; // 0 = stern (-Z), 1 = bow (+Z)
    const z = (u - 0.5) * length;

    // Graceful Maldivian Dhoni beam curve: wide amidships, slight taper aft, pointed curved bow
    let beamFactor: number;
    if (u < 0.45) {
      beamFactor = 0.78 + 0.22 * Math.sin((u / 0.45) * Math.PI * 0.5);
    } else {
      const t = (u - 0.45) / 0.55;
      beamFactor = Math.pow(Math.max(0.001, 1 - t * t), 0.72);
    }
    const halfBeam = maxHalfBeam * beamFactor;

    // Signature Dhoni sheerline (higher graceful sweep at bow!)
    const sheerY = freeboard + Math.pow(u, 2.6) * 0.65 + (1 - u) * 0.1;
    // Keel rises smoothly at bow and slightly at stern
    const keelY = -draft + Math.pow(Math.max(0, u - 0.55) / 0.45, 2.0) * (draft + 0.35) + (1 - u) * 0.08;
    const chineY = keelY + (sheerY - keelY) * 0.42;

    // Cross-section points from port gunwale -> port bilge -> keel -> stbd bilge -> stbd gunwale
    const xs = [
      -halfBeam * 0.96,
      -halfBeam,
      -halfBeam * 0.72,
      -halfBeam * 0.28,
      0,
      halfBeam * 0.28,
      halfBeam * 0.72,
      halfBeam,
      halfBeam * 0.96,
    ];
    const ys = [
      sheerY,
      sheerY * 0.55 + chineY * 0.45,
      chineY,
      keelY * 0.8 + chineY * 0.2,
      keelY,
      keelY * 0.8 + chineY * 0.2,
      chineY,
      sheerY * 0.55 + chineY * 0.45,
      sheerY,
    ];

    for (let p = 0; p < profilePts; p++) {
      positions.push(xs[p], ys[p], z);
      uvs.push(u * 3, p / (profilePts - 1));
    }
  }

  for (let s = 0; s < stations; s++) {
    for (let p = 0; p < profilePts - 1; p++) {
      const a = s * profilePts + p;
      const b = (s + 1) * profilePts + p;
      const c = (s + 1) * profilePts + (p + 1);
      const d = s * profilePts + (p + 1);
      indices.push(a, c, b);
      indices.push(a, d, c);
    }
  }

  // Close flat stern transom at station 0
  const sternCenterIdx = positions.length / 3;
  positions.push(0, freeboard * 0.25, -length * 0.5);
  uvs.push(0, 0.5);
  for (let p = 0; p < profilePts - 1; p++) {
    indices.push(sternCenterIdx, p, p + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a controllable, buoyant Maldives Dive Dhoni (馬爾地夫傳統多尼潛水船)
 * that physically displaces the 2D wave PDE heightfield (jeantimex/threejs-water style)
 * to generate real bow waves, V-shaped Kelvin wakes, and frothy trailing wake particles.
 */
export function buildMaldivesDiveBoat(maxAnisotropy: number): DiveBoatHandle {
  const root = new THREE.Group();
  const boatBody = new THREE.Group();
  root.add(boatBody);

  const disposables: { dispose: () => void }[] = [];
  const teakTex = createTeakDeckTexture(maxAnisotropy);
  disposables.push(teakTex);

  const hullLength = 7.4;
  const hullHalfBeam = 1.48;

  // Materials
  const hullWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xf4f7fa,
    roughness: 0.34,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  const hullBottomMat = new THREE.MeshStandardMaterial({
    color: 0x9b2c2c, // Maritime red antifouling paint visible from underwater!
    roughness: 0.55,
    metalness: 0.06,
    side: THREE.DoubleSide,
  });
  const tealTrimMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5a4,
    roughness: 0.32,
    metalness: 0.12,
  });
  const teakMat = new THREE.MeshStandardMaterial({
    map: teakTex,
    roughness: 0.68,
    metalness: 0.04,
  });
  const darkWoodMat = new THREE.MeshStandardMaterial({
    color: 0x5c361a,
    roughness: 0.58,
    metalness: 0.05,
  });
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0xfefcf6,
    roughness: 0.78,
    side: THREE.DoubleSide,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xdbeafe,
    roughness: 0.22,
    metalness: 0.85,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0c344d,
    roughness: 0.12,
    metalness: 0.45,
    transparent: true,
    opacity: 0.82,
  });
  const tankYellowMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    roughness: 0.34,
    metalness: 0.35,
  });
  const tankValveMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.45,
    metalness: 0.6,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd99b26,
    roughness: 0.26,
    metalness: 0.86,
  });
  const lanternMat = new THREE.MeshStandardMaterial({
    color: 0xfff3c4,
    emissive: 0xffb703,
    emissiveIntensity: 0.25,
    roughness: 0.2,
  });

  disposables.push(
    hullWhiteMat,
    hullBottomMat,
    tealTrimMat,
    teakMat,
    darkWoodMat,
    canopyMat,
    chromeMat,
    glassMat,
    tankYellowMat,
    tankValveMat,
    brassMat,
    lanternMat
  );

  // 1. Main Sculpted White Dhoni Hull
  const mainHullGeo = createDhoniHullGeometry(hullLength, hullHalfBeam, 0.72, 0.78);
  disposables.push(mainHullGeo);
  const mainHull = new THREE.Mesh(mainHullGeo, hullWhiteMat);
  mainHull.castShadow = true;
  mainHull.receiveShadow = true;
  boatBody.add(mainHull);

  // 2. Submerged Red Antifouling Lower Hull (slightly offset downward so visible below waterline)
  const lowerHullGeo = createDhoniHullGeometry(hullLength * 0.96, hullHalfBeam * 0.94, 0.76, 0.06);
  disposables.push(lowerHullGeo);
  const lowerHull = new THREE.Mesh(lowerHullGeo, hullBottomMat);
  lowerHull.position.y = -0.02;
  boatBody.add(lowerHull);

  // 3. Turquoise Ocean Accent Stripe along hull sides
  const stripeGeo = new THREE.BoxGeometry(hullHalfBeam * 1.96, 0.13, hullLength * 0.62);
  disposables.push(stripeGeo);
  const stripe = new THREE.Mesh(stripeGeo, tealTrimMat);
  stripe.position.set(0, 0.44, -0.45);
  boatBody.add(stripe);

  // 4. Teak Plank Main Deck (tapered shape fitting inside hull)
  const deckShape = new THREE.Shape();
  deckShape.moveTo(-1.12, -3.55);
  deckShape.lineTo(1.12, -3.55);
  deckShape.quadraticCurveTo(1.42, -0.4, 1.15, 1.5);
  deckShape.quadraticCurveTo(0.65, 2.9, 0, 3.45);
  deckShape.quadraticCurveTo(-0.65, 2.9, -1.15, 1.5);
  deckShape.quadraticCurveTo(-1.42, -0.4, -1.12, -3.55);
  const deckGeo = new THREE.ExtrudeGeometry(deckShape, { depth: 0.08, bevelEnabled: false });
  deckGeo.rotateX(Math.PI / 2);
  disposables.push(deckGeo);
  const deckMesh = new THREE.Mesh(deckGeo, teakMat);
  deckMesh.position.y = 0.42;
  deckMesh.receiveShadow = true;
  boatBody.add(deckMesh);

  // 5. Signature Maldivian Dhoni Curved Upward Bowsprit / Prow
  const prowCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.62, 3.1),
    new THREE.Vector3(0, 1.12, 3.72),
    new THREE.Vector3(0, 1.72, 4.18),
    new THREE.Vector3(0, 2.02, 4.35),
  ]);
  const prowGeo = new THREE.TubeGeometry(prowCurve, 12, 0.095, 8, false);
  disposables.push(prowGeo);
  const prowMesh = new THREE.Mesh(prowGeo, darkWoodMat);
  boatBody.add(prowMesh);

  // 6. Wheelhouse Cabin & Helm Console
  const cabinGroup = new THREE.Group();
  cabinGroup.position.set(0, 0.45, 0.65);

  const cabinBaseGeo = new THREE.BoxGeometry(1.75, 0.72, 1.65);
  const cabinRoofGeo = new THREE.BoxGeometry(1.92, 0.1, 1.85);
  const windshieldGeo = new THREE.BoxGeometry(1.62, 0.48, 0.12);
  const sideWinGeo = new THREE.BoxGeometry(0.1, 0.42, 1.15);
  disposables.push(cabinBaseGeo, cabinRoofGeo, windshieldGeo, sideWinGeo);

  const cabinBase = new THREE.Mesh(cabinBaseGeo, hullWhiteMat);
  cabinBase.position.y = 0.36;
  cabinGroup.add(cabinBase);

  const windshield = new THREE.Mesh(windshieldGeo, glassMat);
  windshield.position.set(0, 0.92, 0.66);
  windshield.rotation.x = -0.26;
  cabinGroup.add(windshield);

  for (const side of [-1, 1]) {
    const sw = new THREE.Mesh(sideWinGeo, glassMat);
    sw.position.set(side * 0.82, 0.9, 0.04);
    cabinGroup.add(sw);
  }

  const cabinRoof = new THREE.Mesh(cabinRoofGeo, hullWhiteMat);
  cabinRoof.position.set(0, 1.18, 0.02);
  cabinGroup.add(cabinRoof);

  const roofStripeGeo = new THREE.BoxGeometry(1.94, 0.045, 1.87);
  disposables.push(roofStripeGeo);
  const roofStripe = new THREE.Mesh(roofStripeGeo, tealTrimMat);
  roofStripe.position.set(0, 1.14, 0.02);
  cabinGroup.add(roofStripe);

  // Interactive Wooden Ship's Helm Wheel (rotates when steering!)
  const helmWheel = new THREE.Group();
  helmWheel.position.set(0, 0.84, -0.25);
  helmWheel.rotation.x = -0.35;
  const wheelRimGeo = new THREE.TorusGeometry(0.24, 0.028, 8, 16);
  const spokeGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.46, 6);
  disposables.push(wheelRimGeo, spokeGeo);
  helmWheel.add(new THREE.Mesh(wheelRimGeo, darkWoodMat));
  for (let i = 0; i < 3; i++) {
    const sp = new THREE.Mesh(spokeGeo, darkWoodMat);
    sp.rotation.z = (i * Math.PI) / 3;
    helmWheel.add(sp);
  }
  cabinGroup.add(helmWheel);
  boatBody.add(cabinGroup);

  // 7. Aft Sun-Deck Shade Canopy (supported by 4 stainless stanchions)
  const poleGeo = new THREE.CylinderGeometry(0.032, 0.032, 1.38, 8);
  const canopyGeo = new THREE.BoxGeometry(2.38, 0.06, 2.85);
  disposables.push(poleGeo, canopyGeo);
  const poleCoords = [
    [-1.06, -0.5],
    [1.06, -0.5],
    [-1.04, -3.05],
    [1.04, -3.05],
  ];
  for (const [px, pz] of poleCoords) {
    const pole = new THREE.Mesh(poleGeo, chromeMat);
    pole.position.set(px, 1.1, pz);
    boatBody.add(pole);
  }
  const canopy = new THREE.Mesh(canopyGeo, canopyMat);
  canopy.position.set(0, 1.8, -1.78);
  boatBody.add(canopy);

  // 8. Scuba Dive Tank Racks (6 yellow scuba tanks along port & starboard dive benches!)
  const benchGeo = new THREE.BoxGeometry(0.46, 0.32, 2.25);
  const cylGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.56, 10);
  const capGeo = new THREE.SphereGeometry(0.085, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.5);
  const valveGeo = new THREE.CylinderGeometry(0.028, 0.032, 0.1, 8);
  disposables.push(benchGeo, cylGeo, capGeo, valveGeo);

  for (const side of [-1, 1]) {
    const bench = new THREE.Mesh(benchGeo, teakMat);
    bench.position.set(side * 0.92, 0.58, -1.65);
    boatBody.add(bench);

    for (let k = 0; k < 3; k++) {
      const tank = new THREE.Group();
      tank.position.set(side * 0.95, 0.96, -0.95 - k * 0.68);
      tank.add(new THREE.Mesh(cylGeo, tankYellowMat));
      const dome = new THREE.Mesh(capGeo, tankYellowMat);
      dome.position.y = 0.28;
      tank.add(dome);
      const valve = new THREE.Mesh(valveGeo, tankValveMat);
      valve.position.y = 0.37;
      tank.add(valve);
      boatBody.add(tank);
    }
  }

  // 9. Stern Dive Platform & Stainless Boarding Ladder
  const platGeo = new THREE.BoxGeometry(2.15, 0.11, 0.72);
  const railGeo = new THREE.CylinderGeometry(0.022, 0.022, 1.15, 6);
  const rungGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.42, 6);
  rungGeo.rotateZ(Math.PI / 2);
  disposables.push(platGeo, railGeo, rungGeo);

  const platform = new THREE.Mesh(platGeo, teakMat);
  platform.position.set(0, 0.22, -3.95);
  boatBody.add(platform);

  const ladder = new THREE.Group();
  ladder.position.set(0.45, -0.25, -4.32);
  ladder.rotation.x = 0.16;
  for (const side of [-0.21, 0.21]) {
    const rail = new THREE.Mesh(railGeo, chromeMat);
    rail.position.x = side;
    ladder.add(rail);
  }
  for (let r = 0; r < 3; r++) {
    const rung = new THREE.Mesh(rungGeo, chromeMat);
    rung.position.y = -0.35 + r * 0.32;
    ladder.add(rung);
  }
  boatBody.add(ladder);

  // 10. Mast & Navigation Lantern (warms up automatically at dusk/night!)
  const mastGeo = new THREE.CylinderGeometry(0.032, 0.045, 1.55, 8);
  const lampGeo = new THREE.SphereGeometry(0.11, 10, 8);
  disposables.push(mastGeo, lampGeo);

  const mast = new THREE.Mesh(mastGeo, chromeMat);
  mast.position.set(0, 2.38, 0.65);
  boatBody.add(mast);

  const lanternMesh = new THREE.Mesh(lampGeo, lanternMat);
  lanternMesh.position.set(0, 3.18, 0.65);
  boatBody.add(lanternMesh);

  const lanternLight = new THREE.PointLight(0xffcf77, 0, 18, 1.6);
  lanternLight.position.set(0, 3.15, 0.65);
  boatBody.add(lanternLight);

  // 11. Underwater Spinning Brass Propeller & Rudder (visible when diving beneath the Dhoni!)
  const propeller = new THREE.Group();
  propeller.position.set(0, -0.58, -3.55);
  const hubGeo = new THREE.ConeGeometry(0.08, 0.22, 10);
  hubGeo.rotateX(-Math.PI / 2);
  const bladeGeo = new THREE.BoxGeometry(0.06, 0.32, 0.025);
  disposables.push(hubGeo, bladeGeo);
  propeller.add(new THREE.Mesh(hubGeo, brassMat));
  for (let b = 0; b < 3; b++) {
    const blade = new THREE.Mesh(bladeGeo, brassMat);
    const a = (b * Math.PI * 2) / 3;
    blade.position.set(Math.cos(a) * 0.16, Math.sin(a) * 0.16, 0);
    blade.rotation.z = a + Math.PI * 0.5;
    blade.rotation.y = 0.42;
    propeller.add(blade);
  }
  boatBody.add(propeller);

  const rudder = new THREE.Group();
  rudder.position.set(0, -0.52, -3.88);
  const rudderBladeGeo = new THREE.BoxGeometry(0.07, 0.62, 0.44);
  rudderBladeGeo.translate(0, 0, -0.18);
  disposables.push(rudderBladeGeo);
  rudder.add(new THREE.Mesh(rudderBladeGeo, hullBottomMat));
  boatBody.add(rudder);

  // 12. Dynamic Trailing Wake Foam Particles (InstancedMesh riding ocean surface!)
  const wakeCount = 96;
  const wakeGeo = new THREE.CircleGeometry(0.45, 10);
  wakeGeo.rotateX(-Math.PI / 2);
  const wakeMat = new THREE.MeshBasicMaterial({
    color: 0xeafaff,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  disposables.push(wakeGeo, wakeMat);
  const wakeMesh = new THREE.InstancedMesh(wakeGeo, wakeMat, wakeCount);
  wakeMesh.frustumCulled = false;
  wakeMesh.renderOrder = 3;
  root.add(wakeMesh);

  const wakeParticles: WakeParticle[] = [];
  for (let i = 0; i < wakeCount; i++) {
    wakeParticles.push({
      x: 0,
      z: 0,
      vx: 0,
      vz: 0,
      age: 99,
      maxAge: 2.2,
      baseScale: 0.5,
    });
  }
  let wakeCursor = 0;

  const spawnWakeFoam = (
    x: number,
    z: number,
    vx: number,
    vz: number,
    baseScale: number,
    maxAge: number
  ) => {
    const p = wakeParticles[wakeCursor];
    p.x = x;
    p.z = z;
    p.vx = vx;
    p.vz = vz;
    p.age = 0;
    p.maxAge = maxAge;
    p.baseScale = baseScale;
    wakeCursor = (wakeCursor + 1) % wakeCount;
  };

  // Boat physical navigation state (starts parked over shallow Maldives reef lagoon)
  let boatX = -4.5;
  let boatZ = 8.5;
  let boatY = 0.0;
  let boatVelY = 0.0;
  let heading = 2.68; // Facing roughly toward reef arch / north-west
  let speed = 0.0; // m/s
  let visualRudder = 0.0;
  let smoothedPitch = 0.0;
  let smoothedRoll = 0.0;
  let wakeRippleAccum = 0.0;
  let wakeFoamAccum = 0.0;
  let idleRippleAccum = 0.0;

  const update = (
    dt: number,
    elapsed: number,
    waveStrength: number,
    waterEngine: CpuWaterEngine,
    controls: BoatControlInput,
    timePhase: TimePhase
  ) => {
    const safeDt = Math.min(dt, 0.05);

    // 1. Longitudinal thrust & realistic hydrodynamic water drag
    const thrustAccel = controls.throttle >= 0 ? 7.6 : 4.8;
    speed += controls.throttle * thrustAccel * safeDt;
    const dragFactor = Math.exp(-1.25 * safeDt);
    speed *= dragFactor;
    speed = THREE.MathUtils.clamp(speed, -3.2, 8.2);
    if (Math.abs(speed) < 0.015 && controls.throttle === 0) speed = 0;

    // 2. Rudder steering (with gentle bow-thruster turn rate at low speed)
    visualRudder = THREE.MathUtils.lerp(visualRudder, controls.steer, 1 - Math.exp(-8 * safeDt));
    const turnAuthority = 0.55 + Math.min(1.0, Math.abs(speed) / 3.2) * 0.85;
    const reverseFlip = speed < -0.25 ? -1 : 1;
    heading += visualRudder * turnAuthority * reverseFlip * safeDt;

    const fwdX = Math.sin(heading);
    const fwdZ = Math.cos(heading);
    const rightX = Math.cos(heading);
    const rightZ = -Math.sin(heading);

    boatX += fwdX * speed * safeDt;
    boatZ += fwdZ * speed * safeDt;

    // Soft containment inside interactive 100m x 100m water heightfield (-40..+40)
    const bound = 39.5;
    if (boatX > bound) {
      boatX = bound;
      speed *= 0.85;
    } else if (boatX < -bound) {
      boatX = -bound;
      speed *= 0.85;
    }
    if (boatZ > bound) {
      boatZ = bound;
      speed *= 0.85;
    } else if (boatZ < -bound) {
      boatZ = -bound;
      speed *= 0.85;
    }

    // 3. 4-Point Buoyancy Sampling on live Gerstner + PDE Wave Surface
    const bowX = boatX + fwdX * 3.1;
    const bowZ = boatZ + fwdZ * 3.1;
    const sternX = boatX - fwdX * 3.1;
    const sternZ = boatZ - fwdZ * 3.1;
    const portX = boatX - rightX * 1.35;
    const portZ = boatZ - rightZ * 1.35;
    const stbdX = boatX + rightX * 1.35;
    const stbdZ = boatZ + rightZ * 1.35;

    const hBow = waterEngine.sampleOceanHeight(bowX, bowZ, elapsed, waveStrength);
    const hStern = waterEngine.sampleOceanHeight(sternX, sternZ, elapsed, waveStrength);
    const hPort = waterEngine.sampleOceanHeight(portX, portZ, elapsed, waveStrength);
    const hStbd = waterEngine.sampleOceanHeight(stbdX, stbdZ, elapsed, waveStrength);
    const targetY = (hBow + hStern + hPort + hStbd) * 0.25 + 0.06;

    // Spring-damped vertical buoyancy heave
    const prevY = boatY;
    const springK = 22.0;
    const springDamp = 6.2;
    boatVelY += ((targetY - boatY) * springK - boatVelY * springDamp) * safeDt;
    boatY += boatVelY * safeDt;
    const heaveVel = (boatY - prevY) / Math.max(0.001, safeDt);

    // Wave pitch + planing bow rise under forward thrust
    const wavePitch = Math.atan2(hStern - hBow, 6.2);
    const planingPitch = -Math.max(0, speed) * 0.016;
    smoothedPitch = THREE.MathUtils.lerp(
      smoothedPitch,
      THREE.MathUtils.clamp(wavePitch + planingPitch, -0.28, 0.28),
      1 - Math.exp(-6.5 * safeDt)
    );

    // Wave roll + realistic heel tilt into rudder turns
    const waveRoll = Math.atan2(hPort - hStbd, 2.7);
    const turnHeel = -visualRudder * Math.min(1, Math.abs(speed) / 4.5) * 0.14;
    smoothedRoll = THREE.MathUtils.lerp(
      smoothedRoll,
      THREE.MathUtils.clamp(waveRoll + turnHeel, -0.32, 0.32),
      1 - Math.exp(-6.5 * safeDt)
    );

    boatBody.position.set(boatX, boatY, boatZ);
    boatBody.rotation.order = 'YXZ';
    boatBody.rotation.y = heading;
    boatBody.rotation.x = smoothedPitch;
    boatBody.rotation.z = smoothedRoll;

    // Animate spinning propeller, swinging rudder, and turning helm wheel
    propeller.rotation.z += (1.2 + speed * 4.2) * safeDt;
    rudder.rotation.y = -visualRudder * 0.52;
    helmWheel.rotation.z = visualRudder * 1.45;

    // Dusk/night warm navigation lantern
    const nightGlow = timePhase === 'night' ? 1.0 : timePhase === 'dusk' || timePhase === 'dawn' ? 0.55 : 0.0;
    lanternMat.emissiveIntensity = 0.2 + nightGlow * 2.2;
    lanternLight.intensity = nightGlow * 14.0;

    // 4. Physical Two-Way Water PDE Interaction (jeantimex/threejs-water style!)
    const absSpeed = Math.abs(speed);
    if (absSpeed > 0.25) {
      wakeRippleAccum += safeDt;
      if (wakeRippleAccum >= 0.045) {
        wakeRippleAccum = 0;
        const speedNorm = Math.min(1.25, absSpeed / 5.2);
        const dirSign = speed >= 0 ? 1 : -1;

        // Bow wave crest pushed ahead of prow
        waterEngine.injectDisplacement(
          boatX + fwdX * (3.55 * dirSign),
          boatZ + fwdZ * (3.55 * dirSign),
          2.1,
          0.32 * speedNorm
        );

        // Hull cavity trough directly beneath mid-hull
        waterEngine.injectDisplacement(
          boatX + fwdX * (0.4 * dirSign),
          boatZ + fwdZ * (0.4 * dirSign),
          2.35,
          -0.44 * speedNorm
        );

        // Twin V-shaped Kelvin wake wave arms peeling off port & starboard stern quarters
        waterEngine.injectDisplacement(
          sternX - rightX * 1.35,
          sternZ - rightZ * 1.35,
          1.95,
          0.26 * speedNorm
        );
        waterEngine.injectDisplacement(
          sternX + rightX * 1.35,
          sternZ + rightZ * 1.35,
          1.95,
          0.26 * speedNorm
        );
      }

      // Emit frothy wake foam trail behind stern + bow spray
      wakeFoamAccum += safeDt;
      if (wakeFoamAccum >= 0.05) {
        wakeFoamAccum = 0;
        const spread = 0.6 + absSpeed * 0.14;
        // Port & starboard V-wake bubbles
        for (const side of [-1, 1]) {
          spawnWakeFoam(
            sternX + rightX * side * 0.9 + (Math.random() - 0.5) * 0.3,
            sternZ + rightZ * side * 0.9 + (Math.random() - 0.5) * 0.3,
            rightX * side * spread - fwdX * 0.35,
            rightZ * side * spread - fwdZ * 0.35,
            0.48 + Math.random() * 0.32,
            1.7 + Math.random() * 0.8
          );
        }
        // Central propeller churn
        spawnWakeFoam(
          sternX - fwdX * 0.65,
          sternZ - fwdZ * 0.65,
          (Math.random() - 0.5) * 0.5,
          (Math.random() - 0.5) * 0.5,
          0.62 + Math.random() * 0.35,
          2.1 + Math.random() * 0.7
        );
      }
    } else {
      // Even while floating at anchor, vertical wave heave gently ripples the surrounding water!
      idleRippleAccum += safeDt;
      if (idleRippleAccum >= 0.22 && Math.abs(heaveVel) > 0.08) {
        idleRippleAccum = 0;
        waterEngine.injectDisplacement(
          boatX,
          boatZ,
          2.6,
          THREE.MathUtils.clamp(-heaveVel * 0.22, -0.22, 0.22)
        );
      }
    }

    // 5. Update Trailing Wake Foam InstancedMesh
    for (let i = 0; i < wakeCount; i++) {
      const p = wakeParticles[i];
      p.age += safeDt;
      if (p.age >= p.maxAge) {
        _scale.setScalar(0.0001);
        _pos.set(0, -50, 0);
        _quat.identity();
        _mat4.compose(_pos, _quat, _scale);
        wakeMesh.setMatrixAt(i, _mat4);
        continue;
      }

      p.x += p.vx * safeDt;
      p.z += p.vz * safeDt;
      p.vx *= Math.exp(-1.5 * safeDt);
      p.vz *= Math.exp(-1.5 * safeDt);

      const lifeT = p.age / p.maxAge;
      const expand = p.baseScale * (0.65 + lifeT * 2.15) * (1 - lifeT * 0.65);
      const wy = waterEngine.sampleOceanHeight(p.x, p.z, elapsed, waveStrength) + 0.05;
      _pos.set(p.x, wy, p.z);
      _euler.set(0, i * 0.7 + p.age, 0);
      _quat.setFromEuler(_euler);
      _scale.set(expand, 1, expand);
      _mat4.compose(_pos, _quat, _scale);
      wakeMesh.setMatrixAt(i, _mat4);
    }
    wakeMesh.instanceMatrix.needsUpdate = true;
  };

  const triggerBowSplash = (waterEngine: CpuWaterEngine) => {
    const fwdX = Math.sin(heading);
    const fwdZ = Math.cos(heading);
    const rightX = Math.cos(heading);
    const rightZ = -Math.sin(heading);

    // Physical heave bounce + bold radiating wave ring around the Dhoni
    boatVelY -= 2.2;
    waterEngine.injectDisplacement(boatX + fwdX * 2.8, boatZ + fwdZ * 2.8, 3.6, -1.25);
    waterEngine.injectDisplacement(boatX - fwdX * 2.2, boatZ - fwdZ * 2.2, 3.2, -0.95);

    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      spawnWakeFoam(
        boatX + fwdX * 1.4 + Math.cos(a) * 1.4,
        boatZ + fwdZ * 1.4 + Math.sin(a) * 1.4,
        Math.cos(a) * 2.4 + rightX * 0.2,
        Math.sin(a) * 2.4 + rightZ * 0.2,
        0.75 + Math.random() * 0.4,
        1.8 + Math.random() * 0.7
      );
    }
  };

  const getPosition = (out: THREE.Vector3) => out.set(boatX, boatY, boatZ);
  const getForward = (out: THREE.Vector3) => out.set(Math.sin(heading), 0, Math.cos(heading));

  const getDiveDropPose = (outPos: THREE.Vector3, outDir: THREE.Vector3) => {
    const fwdX = Math.sin(heading);
    const fwdZ = Math.cos(heading);
    // Drop right behind the stern teak dive platform at -3.2m looking gently toward the reef below
    outPos.set(boatX - fwdX * 5.2, -3.2, boatZ - fwdZ * 5.2);
    outDir.set(fwdX, -0.18, fwdZ).normalize();
  };

  const getSpeedKnots = () => Number((Math.abs(speed) * 1.94384).toFixed(1));
  const getHeadingDeg = () => Math.round(((Math.atan2(Math.sin(heading), -Math.cos(heading)) * 180) / Math.PI + 360) % 360);

  const dispose = () => {
    disposables.forEach((d) => d.dispose());
  };

  return {
    group: root,
    update,
    triggerBowSplash,
    getPosition,
    getForward,
    getDiveDropPose,
    getSpeedKnots,
    getHeadingDeg,
    dispose,
  };
}
