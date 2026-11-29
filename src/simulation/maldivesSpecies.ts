import * as THREE from 'three';

export interface SwimmingTailRig {
  group: THREE.Group;
  tailPivot: THREE.Object3D;
  phase: number;
}

export interface WingedRayRig {
  group: THREE.Group;
  leftInner: THREE.Object3D;
  leftOuter: THREE.Object3D;
  rightInner: THREE.Object3D;
  rightOuter: THREE.Object3D;
  tail: THREE.Object3D;
  phase: number;
}

export interface WrasseRig {
  group: THREE.Group;
  tailPivot: THREE.Object3D;
  pecLeft: THREE.Object3D;
  pecRight: THREE.Object3D;
  phase: number;
}

export interface BenthicRayRig {
  group: THREE.Group;
  discMesh: THREE.Object3D;
  tailPivot: THREE.Object3D;
  phase: number;
}

function makeFin(pts: [number, number][], depth: number, mat: THREE.Material): THREE.Mesh {
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelThickness: depth * 0.4,
    bevelSize: 0.018,
    bevelSegments: 2,
  });
  g.center();
  return new THREE.Mesh(g, mat);
}

/**
 * 1. Whale Shark (Rhincodon typus) — Composite 10-part gentle filter-feeding giant (~6.2m length).
 */
export function createWhaleShark(whaleTex: THREE.Texture): SwimmingTailRig {
  const group = new THREE.Group();

  const skinMat = new THREE.MeshStandardMaterial({
    map: whaleTex,
    roughness: 0.42,
    metalness: 0.08,
  });
  const bellyMat = new THREE.MeshStandardMaterial({
    color: 0xdde8ef,
    roughness: 0.62,
  });
  const darkMouthMat = new THREE.MeshStandardMaterial({
    color: 0x0b1724,
    roughness: 0.85,
  });

  // 1. Massive blunt-snouted hydrodynamic torso via LatheGeometry
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.02, 2.55),
    new THREE.Vector2(0.56, 2.42), // broad flattened filter-feeding snout
    new THREE.Vector2(0.72, 1.75),
    new THREE.Vector2(0.76, 0.65),
    new THREE.Vector2(0.58, -0.65),
    new THREE.Vector2(0.3, -1.75),
    new THREE.Vector2(0.11, -2.55),
  ];
  const bodyGeo = new THREE.LatheGeometry(profile, 20);
  bodyGeo.rotateX(Math.PI / 2);
  bodyGeo.scale(1.18, 0.78, 1.0);
  const body = new THREE.Mesh(bodyGeo, skinMat);
  group.add(body);

  // 2. Wide frontal filter-feeding mouth recess
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.28, 0.24), darkMouthMat);
  mouth.position.set(0, -0.05, 2.46);
  group.add(mouth);

  // 3. Pale ventral belly
  const bellyGeo = new THREE.SphereGeometry(0.68, 14, 10);
  bellyGeo.scale(1.1, 0.42, 3.1);
  const belly = new THREE.Mesh(bellyGeo, bellyMat);
  belly.position.set(0, -0.32, 0.25);
  group.add(belly);

  // 4 & 5. Longitudinal lateral body ridges
  for (const side of [-1, 1]) {
    const ridgeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.62, 0.14, 1.4),
      new THREE.Vector3(side * 0.78, 0.12, 0.2),
      new THREE.Vector3(side * 0.36, 0.08, -1.5),
    ]);
    const ridge = new THREE.Mesh(new THREE.TubeGeometry(ridgeCurve, 10, 0.048, 5, false), skinMat);
    group.add(ridge);
  }

  // 6. Tall triangular first dorsal fin + small second dorsal fin
  const dorsal1 = makeFin(
    [
      [0.45, 0],
      [-0.25, 0.85],
      [-0.4, 0],
    ],
    0.07,
    skinMat
  );
  dorsal1.rotation.y = -Math.PI / 2;
  dorsal1.position.set(0, 0.78, -0.25);
  group.add(dorsal1);

  const dorsal2 = makeFin(
    [
      [0.2, 0],
      [-0.1, 0.32],
      [-0.16, 0],
    ],
    0.045,
    skinMat
  );
  dorsal2.rotation.y = -Math.PI / 2;
  dorsal2.position.set(0, 0.38, -1.55);
  group.add(dorsal2);

  // 7 & 8. Broad sweeping pectoral fins
  const pecL = makeFin(
    [
      [0, 0.35],
      [-1.55, -0.22],
      [-0.65, -0.58],
      [0, -0.28],
    ],
    0.06,
    skinMat
  );
  pecL.rotation.x = Math.PI / 2;
  pecL.position.set(-0.92, -0.24, 0.85);
  group.add(pecL);

  const pecR = makeFin(
    [
      [0, 0.35],
      [1.55, -0.22],
      [0.65, -0.58],
      [0, -0.28],
    ],
    0.06,
    skinMat
  );
  pecR.rotation.x = Math.PI / 2;
  pecR.position.set(0.92, -0.24, 0.85);
  group.add(pecR);

  // 9. Lateral eyes near snout corners
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), darkMouthMat);
  eyeL.position.set(-0.62, 0.04, 2.08);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.62;
  group.add(eyeL, eyeR);

  // 10. Articulated giant crescent caudal tail
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0, -2.35);
  const caudal = makeFin(
    [
      [0.22, 0.14],
      [-0.95, 1.18],
      [-0.45, 0.0],
      [-0.78, -0.82],
      [0.2, -0.12],
    ],
    0.065,
    skinMat
  );
  caudal.rotation.y = -Math.PI / 2;
  caudal.position.set(0, 0.12, -0.55);
  tailPivot.add(caudal);
  group.add(tailPivot);

  group.scale.setScalar(1.22);
  return { group, tailPivot, phase: 0 };
}

/**
 * 2. Spotted Eagle Ray (Aetobatus narinari) — Composite 9-part soaring spotted ray with duck-bill snout.
 */
export function createSpottedEagleRay(eagleTex: THREE.Texture, phase: number): WingedRayRig {
  const group = new THREE.Group();

  const dorsalMat = new THREE.MeshStandardMaterial({
    map: eagleTex,
    roughness: 0.26,
    metalness: 0.1,
  });
  const ventralMat = new THREE.MeshStandardMaterial({
    color: 0xeaf2f7,
    roughness: 0.6,
  });

  // 1. Sculpted central body
  const bodyGeo = new THREE.SphereGeometry(0.42, 14, 10);
  bodyGeo.scale(0.9, 0.36, 1.6);
  const body = new THREE.Mesh(bodyGeo, dorsalMat);
  group.add(body);

  // 2. White ventral belly
  const bellyGeo = new THREE.SphereGeometry(0.38, 12, 8);
  bellyGeo.scale(0.85, 0.25, 1.48);
  const belly = new THREE.Mesh(bellyGeo, ventralMat);
  belly.position.y = -0.06;
  group.add(belly);

  // 3. Distinctive protruding duck-bill snout
  const snoutGeo = new THREE.ConeGeometry(0.22, 0.65, 10);
  snoutGeo.rotateX(Math.PI / 2);
  snoutGeo.scale(1.0, 0.48, 1.0);
  const snout = new THREE.Mesh(snoutGeo, dorsalMat);
  snout.position.set(0, -0.01, 0.82);
  group.add(snout);

  const buildWing = (w: number, zF: number, zB: number, thick: number, mirror: number) => {
    const s = new THREE.Shape();
    s.moveTo(0, zF);
    s.quadraticCurveTo(mirror * w * 0.55, zF * 0.35, mirror * w, zB * 0.15);
    s.lineTo(mirror * w * 0.9, zB * 0.72);
    s.quadraticCurveTo(mirror * w * 0.4, zB, 0, zB);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, {
      depth: thick,
      bevelEnabled: true,
      bevelThickness: thick * 0.45,
      bevelSize: 0.03,
      bevelSegments: 2,
    });
    g.rotateX(Math.PI / 2);
    return g;
  };

  // 4..7. Articulated inner + outer spotted soaring wings
  const leftInner = new THREE.Group();
  leftInner.position.set(-0.26, 0.01, 0.08);
  leftInner.add(new THREE.Mesh(buildWing(0.95, 0.48, -0.62, 0.07, -1), dorsalMat));
  const leftOuter = new THREE.Group();
  leftOuter.position.set(-0.9, 0, -0.14);
  leftOuter.add(new THREE.Mesh(buildWing(0.85, 0.32, -0.4, 0.04, -1), dorsalMat));
  leftInner.add(leftOuter);
  group.add(leftInner);

  const rightInner = new THREE.Group();
  rightInner.position.set(0.26, 0.01, 0.08);
  rightInner.add(new THREE.Mesh(buildWing(0.95, 0.48, -0.62, 0.07, 1), dorsalMat));
  const rightOuter = new THREE.Group();
  rightOuter.position.set(0.9, 0, -0.14);
  rightOuter.add(new THREE.Mesh(buildWing(0.85, 0.32, -0.4, 0.04, 1), dorsalMat));
  rightInner.add(rightOuter);
  group.add(rightInner);

  // 8. Small dorsal finlet at tail base
  const dFin = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.18, 4), dorsalMat);
  dFin.position.set(0, 0.11, -0.68);
  dFin.rotation.x = -0.45;
  group.add(dFin);

  // 9. Ultra-long graceful whip tail
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0, -0.72);
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -0.05, -1.2),
    new THREE.Vector3(0, -0.12, -2.55),
  ]);
  tailPivot.add(new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 10, 0.022, 5, false), dorsalMat));
  group.add(tailPivot);

  return { group, leftInner, leftOuter, rightInner, rightOuter, tail: tailPivot, phase };
}

/**
 * 3. Typed Reef Shark Builder:
 * - 'grey'     : Grey Reef Shark (Carcharhinus amblyrhynchos) with dark trailing tail band
 * - 'whitetip' : Whitetip Reef Shark (Triaenodon obesus) with crisp white dorsal & caudal tips
 * - 'blacktip' : Blacktip Reef Shark (Carcharhinus melanopterus) with black fin margins
 */
export function createTypedReefShark(
  variant: 'grey' | 'whitetip' | 'blacktip',
  phase = 0
): SwimmingTailRig {
  const group = new THREE.Group();

  const bodyHex =
    variant === 'grey' ? 0x677c8c : variant === 'whitetip' ? 0x6c6e68 : 0x7c867c;
  const tipHex =
    variant === 'whitetip' ? 0xf5fbff : variant === 'blacktip' ? 0x0d1218 : 0x26323d;

  const bodyMat = new THREE.MeshStandardMaterial({
    color: bodyHex,
    roughness: 0.28,
    metalness: 0.15,
  });
  const bellyMat = new THREE.MeshStandardMaterial({
    color: 0xdce7ee,
    roughness: 0.56,
  });
  const tipMat = new THREE.MeshStandardMaterial({
    color: tipHex,
    roughness: 0.34,
  });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x090e14, roughness: 0.12 });

  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.005, 1.5),
    new THREE.Vector2(0.15, 1.18),
    new THREE.Vector2(0.27, 0.62),
    new THREE.Vector2(0.3, 0.08),
    new THREE.Vector2(0.22, -0.62),
    new THREE.Vector2(0.1, -1.24),
    new THREE.Vector2(0.038, -1.62),
  ];
  const bodyGeo = new THREE.LatheGeometry(profile, 16);
  bodyGeo.rotateX(Math.PI / 2);
  if (variant === 'whitetip') bodyGeo.scale(0.84, 0.88, 1.05);
  group.add(new THREE.Mesh(bodyGeo, bodyMat));

  const bellyGeo = new THREE.SphereGeometry(0.26, 12, 8);
  bellyGeo.scale(0.82, 0.42, 3.2);
  const belly = new THREE.Mesh(bellyGeo, bellyMat);
  belly.position.set(0, -0.13, 0.1);
  group.add(belly);

  const dorsal = makeFin(
    [
      [0.3, 0],
      [-0.16, 0.54],
      [-0.26, 0],
    ],
    0.04,
    bodyMat
  );
  dorsal.rotation.y = -Math.PI / 2;
  dorsal.position.set(0, 0.4, 0.14);
  group.add(dorsal);

  // Species-specific dorsal tip highlight (white for Whitetip, black for Blacktip)
  if (variant === 'whitetip' || variant === 'blacktip') {
    const dorsalTip = new THREE.Mesh(new THREE.ConeGeometry(0.072, 0.19, 5), tipMat);
    dorsalTip.position.set(0, 0.62, -0.02);
    dorsalTip.rotation.x = -0.35;
    group.add(dorsalTip);
  }

  const dorsal2 = makeFin(
    [
      [0.14, 0],
      [-0.08, 0.2],
      [-0.12, 0],
    ],
    0.024,
    bodyMat
  );
  dorsal2.rotation.y = -Math.PI / 2;
  dorsal2.position.set(0, 0.18, -0.92);
  group.add(dorsal2);

  const pecL = makeFin(
    [
      [0, 0.18],
      [-0.78, -0.18],
      [-0.26, -0.32],
      [0, -0.14],
    ],
    0.028,
    bodyMat
  );
  pecL.rotation.x = Math.PI / 2;
  pecL.position.set(-0.44, -0.15, 0.34);
  const pecR = makeFin(
    [
      [0, 0.18],
      [0.78, -0.18],
      [0.26, -0.32],
      [0, -0.14],
    ],
    0.028,
    bodyMat
  );
  pecR.rotation.x = Math.PI / 2;
  pecR.position.set(0.44, -0.15, 0.34);
  group.add(pecL, pecR);

  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 8), eyeMat);
  eyeL.position.set(-0.17, 0.04, 1.05);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.17;
  group.add(eyeL, eyeR);

  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0, -1.4);
  const tailFin = makeFin(
    [
      [0.14, 0.06],
      [-0.56, 0.6],
      [-0.3, 0.0],
      [-0.4, -0.34],
      [0.12, -0.06],
    ],
    0.028,
    bodyMat
  );
  tailFin.rotation.y = -Math.PI / 2;
  tailFin.position.set(0, 0.08, -0.3);
  tailPivot.add(tailFin);

  // Characteristic tail-tip accent (white tip / dark trailing margin)
  const tailTip = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.22, 4), tipMat);
  tailTip.position.set(0, 0.56, -0.58);
  tailTip.rotation.x = -0.55;
  tailPivot.add(tailTip);

  group.add(tailPivot);

  const scale = variant === 'grey' ? 1.18 : variant === 'whitetip' ? 1.0 : 0.88;
  group.scale.setScalar(scale);

  return { group, tailPivot, phase };
}

/**
 * 4. Tawny Nurse Shark (Nebrius ferrugineus) — Composite 10-part warm bronze shark with nasal barbels.
 */
export function createTawnyNurseShark(phase = 0): SwimmingTailRig {
  const group = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x9c7b53,
    roughness: 0.54,
    metalness: 0.05,
  });
  const bellyMat = new THREE.MeshStandardMaterial({
    color: 0xd8c9aa,
    roughness: 0.72,
  });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x16120c, roughness: 0.2 });

  // 1. Broad, stout flattened nurse-shark torso
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.02, 1.52),
    new THREE.Vector2(0.28, 1.32),
    new THREE.Vector2(0.38, 0.65),
    new THREE.Vector2(0.36, -0.1),
    new THREE.Vector2(0.24, -0.9),
    new THREE.Vector2(0.11, -1.65),
  ];
  const bodyGeo = new THREE.LatheGeometry(profile, 16);
  bodyGeo.rotateX(Math.PI / 2);
  bodyGeo.scale(1.16, 0.76, 1.0);
  group.add(new THREE.Mesh(bodyGeo, bodyMat));

  // 2. Pale sandy belly
  const bellyGeo = new THREE.SphereGeometry(0.32, 12, 8);
  bellyGeo.scale(1.05, 0.36, 3.0);
  const belly = new THREE.Mesh(bellyGeo, bellyMat);
  belly.position.set(0, -0.14, 0.05);
  group.add(belly);

  // 3 & 4. Iconic curved nasal barbels (吻部觸鬚)
  for (const side of [-1, 1]) {
    const barbelCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.14, -0.08, 1.42),
      new THREE.Vector3(side * 0.18, -0.22, 1.56),
      new THREE.Vector3(side * 0.12, -0.34, 1.52),
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(barbelCurve, 6, 0.018, 5, false), bellyMat));
  }

  // 5 & 6. Twin closely-spaced rounded dorsal fins set further back
  const d1 = makeFin(
    [
      [0.24, 0],
      [-0.14, 0.38],
      [-0.24, 0],
    ],
    0.04,
    bodyMat
  );
  d1.rotation.y = -Math.PI / 2;
  d1.position.set(0, 0.34, -0.35);
  const d2 = d1.clone();
  d2.scale.setScalar(0.78);
  d2.position.set(0, 0.25, -0.92);
  group.add(d1, d2);

  // 7 & 8. Broad paddle-like pectoral fins
  const pecL = makeFin(
    [
      [0, 0.24],
      [-0.78, -0.12],
      [-0.36, -0.36],
      [0, -0.18],
    ],
    0.04,
    bodyMat
  );
  pecL.rotation.x = Math.PI / 2;
  pecL.position.set(-0.5, -0.15, 0.42);
  const pecR = makeFin(
    [
      [0, 0.24],
      [0.78, -0.12],
      [0.36, -0.36],
      [0, -0.18],
    ],
    0.04,
    bodyMat
  );
  pecR.rotation.x = Math.PI / 2;
  pecR.position.set(0.5, -0.15, 0.42);
  group.add(pecL, pecR);

  // 9. Small dark eyes
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), eyeMat);
  eyeL.position.set(-0.26, 0.05, 1.12);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.26;
  group.add(eyeL, eyeR);

  // 10. Long sweeping upper caudal tail lobe (signature of nurse sharks!)
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0, -1.52);
  const tailFin = makeFin(
    [
      [0.16, 0.08],
      [-1.08, 0.56],
      [-0.82, 0.08],
      [0.14, -0.12],
    ],
    0.035,
    bodyMat
  );
  tailFin.rotation.y = -Math.PI / 2;
  tailFin.position.set(0, 0.1, -0.48);
  tailPivot.add(tailFin);
  group.add(tailPivot);

  group.scale.setScalar(1.16);
  return { group, tailPivot, phase };
}

/**
 * 5. Scalloped Hammerhead Shark (Sphyrna lewini) — Composite 10-part pelagic shark with T-shaped cephalofoil.
 */
export function createHammerheadShark(phase = 0): SwimmingTailRig {
  const group = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x6b7c82,
    roughness: 0.24,
    metalness: 0.22,
  });
  const bellyMat = new THREE.MeshStandardMaterial({
    color: 0xe3ecf2,
    roughness: 0.52,
  });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x090f14, roughness: 0.1 });

  // 1. Sleek pelagic fuselage
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.06, 1.48),
    new THREE.Vector2(0.18, 1.15),
    new THREE.Vector2(0.3, 0.52),
    new THREE.Vector2(0.32, 0.0),
    new THREE.Vector2(0.22, -0.75),
    new THREE.Vector2(0.1, -1.42),
    new THREE.Vector2(0.04, -1.78),
  ];
  const bodyGeo = new THREE.LatheGeometry(profile, 16);
  bodyGeo.rotateX(Math.PI / 2);
  group.add(new THREE.Mesh(bodyGeo, bodyMat));

  // 2. Iconic wide scalloped T-shaped cephalofoil hammer head
  const hammerShape = new THREE.Shape();
  hammerShape.moveTo(-0.76, 0.14);
  hammerShape.quadraticCurveTo(-0.35, 0.28, 0, 0.22);
  hammerShape.quadraticCurveTo(0.35, 0.28, 0.76, 0.14);
  hammerShape.lineTo(0.72, -0.14);
  hammerShape.quadraticCurveTo(0.32, -0.18, 0.18, -0.24);
  hammerShape.lineTo(-0.18, -0.24);
  hammerShape.quadraticCurveTo(-0.32, -0.18, -0.72, -0.14);
  hammerShape.closePath();
  const hammerGeo = new THREE.ExtrudeGeometry(hammerShape, {
    depth: 0.12,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  hammerGeo.center();
  hammerGeo.rotateX(Math.PI / 2);
  const hammer = new THREE.Mesh(hammerGeo, bodyMat);
  hammer.position.set(0, 0.02, 1.45);
  group.add(hammer);

  // 3 & 4. Wide-set eyes mounted on outer hammer tips!
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), eyeMat);
  eyeL.position.set(-0.75, 0.02, 1.48);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.75;
  group.add(eyeL, eyeR);

  // 5. Silver-white belly
  const bellyGeo = new THREE.SphereGeometry(0.28, 12, 8);
  bellyGeo.scale(0.84, 0.42, 3.2);
  const belly = new THREE.Mesh(bellyGeo, bellyMat);
  belly.position.set(0, -0.14, 0.05);
  group.add(belly);

  // 6. Signature tall, curved falcate dorsal fin
  const dorsal = makeFin(
    [
      [0.34, 0],
      [-0.24, 0.78],
      [-0.3, 0],
    ],
    0.04,
    bodyMat
  );
  dorsal.rotation.y = -Math.PI / 2;
  dorsal.position.set(0, 0.52, 0.12);
  group.add(dorsal);

  // 7. Second dorsal fin
  const dorsal2 = makeFin(
    [
      [0.14, 0],
      [-0.08, 0.2],
      [-0.12, 0],
    ],
    0.025,
    bodyMat
  );
  dorsal2.rotation.y = -Math.PI / 2;
  dorsal2.position.set(0, 0.2, -1.05);
  group.add(dorsal2);

  // 8 & 9. Sweeping pectoral fins
  const pecL = makeFin(
    [
      [0, 0.22],
      [-0.92, -0.22],
      [-0.32, -0.38],
      [0, -0.16],
    ],
    0.032,
    bodyMat
  );
  pecL.rotation.x = Math.PI / 2;
  pecL.position.set(-0.5, -0.16, 0.35);
  const pecR = makeFin(
    [
      [0, 0.22],
      [0.92, -0.22],
      [0.32, -0.38],
      [0, -0.16],
    ],
    0.032,
    bodyMat
  );
  pecR.rotation.x = Math.PI / 2;
  pecR.position.set(0.5, -0.16, 0.35);
  group.add(pecL, pecR);

  // 10. Tall asymmetric pelagic caudal fin
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0, -1.58);
  const tailFin = makeFin(
    [
      [0.16, 0.08],
      [-0.74, 0.82],
      [-0.34, 0.0],
      [-0.48, -0.44],
      [0.14, -0.06],
    ],
    0.032,
    bodyMat
  );
  tailFin.rotation.y = -Math.PI / 2;
  tailFin.position.set(0, 0.14, -0.36);
  tailPivot.add(tailFin);
  group.add(tailPivot);

  group.scale.setScalar(1.3);
  return { group, tailPivot, phase };
}

/**
 * 6. Napoleon Wrasse (Cheilinus undulatus) — Composite 8-part iconic reef giant with forehead hump.
 */
export function createNapoleonWrasse(wrasseTex: THREE.Texture, phase = 0): WrasseRig {
  const group = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({
    map: wrasseTex,
    roughness: 0.36,
    metalness: 0.12,
  });
  const finMat = new THREE.MeshStandardMaterial({
    color: 0x1e8f8b,
    roughness: 0.44,
    metalness: 0.08,
  });
  const lipMat = new THREE.MeshStandardMaterial({
    color: 0x76d6c6,
    roughness: 0.5,
  });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0b1116, roughness: 0.12 });

  // 1. Deep laterally-compressed reef fish torso
  const bodyGeo = new THREE.SphereGeometry(0.55, 18, 14);
  bodyGeo.scale(0.46, 0.92, 1.75);
  group.add(new THREE.Mesh(bodyGeo, bodyMat));

  // 2. Signature prominent bulging forehead hump (額頭隆起)
  const hump = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 12), bodyMat);
  hump.scale.set(0.84, 1.08, 1.25);
  hump.position.set(0, 0.26, 0.72);
  group.add(hump);

  // 3. Thick fleshy lips
  const lips = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.055, 8, 14), lipMat);
  lips.position.set(0, -0.06, 0.96);
  group.add(lips);

  // 4. Long continuous dorsal fin crest
  const dorsal = makeFin(
    [
      [0.52, 0],
      [0.42, 0.24],
      [-0.52, 0.28],
      [-0.62, 0],
    ],
    0.04,
    finMat
  );
  dorsal.rotation.y = -Math.PI / 2;
  dorsal.position.set(0, 0.46, -0.05);
  group.add(dorsal);

  // 5. Eyes
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), eyeMat);
  eyeL.position.set(-0.21, 0.14, 0.68);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.21;
  group.add(eyeL, eyeR);

  // 6 & 7. Rowing pectoral fins
  const pecLeft = new THREE.Group();
  pecLeft.position.set(-0.24, -0.08, 0.26);
  const pMeshL = makeFin(
    [
      [0, 0.16],
      [-0.36, 0.08],
      [-0.32, -0.18],
      [0, -0.12],
    ],
    0.025,
    finMat
  );
  pMeshL.rotation.x = Math.PI / 2;
  pecLeft.add(pMeshL);
  group.add(pecLeft);

  const pecRight = new THREE.Group();
  pecRight.position.set(0.24, -0.08, 0.26);
  const pMeshR = makeFin(
    [
      [0, 0.16],
      [0.36, 0.08],
      [0.32, -0.18],
      [0, -0.12],
    ],
    0.025,
    finMat
  );
  pMeshR.rotation.x = Math.PI / 2;
  pecRight.add(pMeshR);
  group.add(pecRight);

  // 8. Broad rounded broom caudal tail
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0, -0.88);
  const tailFin = makeFin(
    [
      [0.14, 0.22],
      [-0.42, 0.44],
      [-0.5, 0.0],
      [-0.42, -0.44],
      [0.14, -0.22],
    ],
    0.035,
    finMat
  );
  tailFin.rotation.y = -Math.PI / 2;
  tailFin.position.set(0, 0, -0.24);
  tailPivot.add(tailFin);
  group.add(tailPivot);

  group.scale.setScalar(1.24);
  return { group, tailPivot, pecLeft, pecRight, phase };
}

/**
 * 7. Bluespotted Ribbontail Ray (Taeniura lymma) — Composite 8-part bright yellow-olive benthic ray with blue spots.
 */
export function createBluespottedRay(blueRayTex: THREE.Texture, phase = 0): BenthicRayRig {
  const group = new THREE.Group();

  const discMat = new THREE.MeshStandardMaterial({
    map: blueRayTex,
    roughness: 0.34,
    metalness: 0.08,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xc2ca6c,
    roughness: 0.48,
  });
  const blueStripeMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    emissive: 0x0369a1,
    emissiveIntensity: 0.25,
    roughness: 0.3,
  });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.2 });
  const pupilMat = new THREE.MeshStandardMaterial({ color: 0x0a0f14, roughness: 0.1 });

  // 1. Oval flattened benthic disc
  const discGeo = new THREE.SphereGeometry(0.62, 20, 12);
  discGeo.scale(0.92, 0.16, 1.12);
  const discMesh = new THREE.Mesh(discGeo, discMat);
  group.add(discMesh);

  // 2. Soft undulating disc skirt rim
  const skirtGeo = new THREE.TorusGeometry(0.56, 0.055, 8, 24);
  skirtGeo.rotateX(Math.PI / 2);
  skirtGeo.scale(0.92, 0.45, 1.12);
  const skirt = new THREE.Mesh(skirtGeo, rimMat);
  skirt.position.y = -0.02;
  discMesh.add(skirt);

  // 3..6. Prominent raised golden periscope eyes + dark pupils
  for (const side of [-1, 1]) {
    const mound = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), eyeMat);
    mound.position.set(side * 0.14, 0.1, 0.26);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), pupilMat);
    pupil.position.set(side * 0.15, 0.13, 0.29);
    discMesh.add(mound, pupil);
  }

  // 7 & 8. Ribbon tail with bright twin electric-blue lateral stripes!
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.0, -0.62);
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.02, -0.58),
    new THREE.Vector3(0, 0.01, -1.18),
  ]);
  tailPivot.add(new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 10, 0.042, 6, false), rimMat));

  for (const side of [-1, 1]) {
    const stripeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.038, 0.01, -0.04),
      new THREE.Vector3(side * 0.032, 0.03, -0.58),
      new THREE.Vector3(side * 0.018, 0.01, -1.12),
    ]);
    tailPivot.add(
      new THREE.Mesh(new THREE.TubeGeometry(stripeCurve, 8, 0.014, 5, false), blueStripeMat)
    );
  }
  group.add(tailPivot);

  group.scale.setScalar(1.05);
  return { group, discMesh, tailPivot, phase };
}
