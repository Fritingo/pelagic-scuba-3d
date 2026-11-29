import * as THREE from 'three';

/**
 * Deterministic bathymetry height function for the ocean floor.
 * Water surface rests at Y = 0. Negative values indicate depth in meters.
 * Features:
 * - Sunlit shallow sandy lagoon & coral garden around (0, 0) at -7.5m to -9.5m
 * - Elevated coral reef ridges flanking the central swim corridor (-4.8m to -7.2m)
 * - Natural drop-off canyon toward Z = -28..-55 (-15m to -24m) for the sunken wreck
 * - Smooth natural outer basin extending to horizon fog (never a flat floating box)
 */
export function getSeabedHeight(x: number, z: number): number {
  // Base gentle lagoon slope dipping deeper toward negative Z (the open reef drop-off)
  const dropOff = 1 / (1 + Math.exp((z + 20) * 0.14)); // 0 in shallow lagoon, 1 in deep canyon
  let y = -8.4 - dropOff * 10.8;

  // Two natural coral reef ridges framing the sunny central lagoon
  const leftRidge =
    Math.exp(-((x + 15) * (x + 15) * 0.008 + (z - 4) * (z - 4) * 0.006)) * 3.4;
  const rightRidge =
    Math.exp(-((x - 16) * (x - 16) * 0.007 + (z + 2) * (z + 2) * 0.006)) * 3.6;
  const centralPatch =
    Math.exp(-((x - 1.5) * (x - 1.5) * 0.015 + (z - 5) * (z - 5) * 0.014)) * 1.4;

  // Shallow sandbank ridge behind the diver so behind-view feels natural & enclosed
  const backShoal =
    Math.exp(-((z - 32) * (z - 32) * 0.004)) * 2.8;

  // Deep sandy cradle where the sunken boat rests around (6, -30)
  const wreckBasin =
    Math.exp(-((x - 6) * (x - 6) * 0.012 + (z + 30) * (z + 30) * 0.012)) * -1.4;

  // Multi-octave organic seabed dunes & ripples
  const dunes =
    Math.sin(x * 0.11 + z * 0.08) * 0.65 +
    Math.cos(x * 0.06 - z * 0.13) * 0.55 +
    Math.sin(x * 0.27 - z * 0.19) * 0.22 +
    Math.cos(x * 0.45 + z * 0.37) * 0.09;

  // Distant seafloor shelf tapering down gracefully into the horizon fog
  const radialDist = Math.sqrt(x * x + z * z);
  const outerShelf = Math.max(0, radialDist - 52) * 0.14;

  y += leftRidge + rightRidge + centralPatch + backShoal + wreckBasin + dunes - outerShelf;

  // Guarantee water clearance everywhere (at least 2.2m below surface)
  return Math.min(-2.2, y);
}

/**
 * Computes approximate seabed normal via finite differences.
 */
export function getSeabedNormal(x: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
  const eps = 0.5;
  const hL = getSeabedHeight(x - eps, z);
  const hR = getSeabedHeight(x + eps, z);
  const hD = getSeabedHeight(x, z - eps);
  const hU = getSeabedHeight(x, z + eps);
  return out.set(hL - hR, 2 * eps, hD - hU).normalize();
}

/**
 * Procedural rippled coral sand albedo + bump textures (zero external files).
 */
export function createSandTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 512;

  // Albedo canvas
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  // Bump canvas
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const cImg = cCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      const v = (y / size) * Math.PI * 2;

      // Tileable wind/current sand ripples
      const warp = Math.sin(u * 2 + v * 1) * 0.6 + Math.cos(u * 3 - v * 2) * 0.35;
      const ripple =
        Math.sin(v * 14 + warp * 2.2) * 0.55 +
        Math.sin(v * 28 - u * 4 + warp) * 0.2 +
        Math.cos(u * 6 + v * 6) * 0.15;

      // Fine coral grain speckle (deterministic pseudo-random)
      const hash = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
      const grain = (hash - Math.floor(hash) - 0.5) * 0.14;

      const h = Math.max(0, Math.min(1, 0.5 + ripple * 0.35 + grain));

      // Warm tropical carbonate sand tone
      const idx = (y * size + x) * 4;
      cImg.data[idx] = Math.round(196 + h * 36); // R
      cImg.data[idx + 1] = Math.round(184 + h * 34); // G
      cImg.data[idx + 2] = Math.round(150 + h * 28); // B
      cImg.data[idx + 3] = 255;

      const bVal = Math.round(h * 255);
      bImg.data[idx] = bVal;
      bImg.data[idx + 1] = bVal;
      bImg.data[idx + 2] = bVal;
      bImg.data[idx + 3] = 255;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(22, 22);
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(22, 22);
  bumpMap.anisotropy = maxAnisotropy;

  return { map, bumpMap };
}

/**
 * Procedural brain coral labyrinthine ridge texture + bump.
 */
export function createBrainCoralTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = size;
  cCanvas.height = size;
  const cCtx = cCanvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d')!;

  const cImg = cCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      const v = (y / size) * Math.PI * 2;
      const f =
        Math.sin(u * 8 + Math.sin(v * 6) * 2.2) *
        Math.cos(v * 8 + Math.cos(u * 5) * 2.2);
      const ridge = Math.pow(Math.abs(f), 0.55);
      const idx = (y * size + x) * 4;

      // Olive-gold & jade coral crevices
      cImg.data[idx] = Math.round(98 + ridge * 118);
      cImg.data[idx + 1] = Math.round(126 + ridge * 82);
      cImg.data[idx + 2] = Math.round(74 + ridge * 44);
      cImg.data[idx + 3] = 255;

      const bv = Math.round(ridge * 255);
      bImg.data[idx] = bv;
      bImg.data[idx + 1] = bv;
      bImg.data[idx + 2] = bv;
      bImg.data[idx + 3] = 255;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  const map = new THREE.CanvasTexture(cCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = maxAnisotropy;

  return { map, bumpMap };
}

/**
 * Procedural Green Sea Turtle carapace scute texture.
 */
export function createTurtleShellTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#3b4d36';
  ctx.fillRect(0, 0, size, size);

  // Draw hexagonal scute plates with warm olive/amber radial markings
  const rows = 5;
  const cols = 4;
  const cw = size / cols;
  const ch = size / rows;

  for (let r = -1; r <= rows; r++) {
    for (let c = -1; c <= cols; c++) {
      const cx = (c + (r % 2 === 0 ? 0.5 : 0)) * cw;
      const cy = r * ch + ch * 0.5;
      const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, cw * 0.56);
      grad.addColorStop(0, '#7c6a3b');
      grad.addColorStop(0.55, '#465437');
      grad.addColorStop(0.88, '#283322');
      grad.addColorStop(1, '#1c2418');

      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
        const px = cx + Math.cos(a) * cw * 0.52;
        const py = cy + Math.sin(a) * ch * 0.55;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = '#9aa173';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Procedural weathered marine wreck timber/steel hull texture.
 */
export function createWreckHullTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#3c332d';
  ctx.fillRect(0, 0, size, size);

  // Horizontal weathered planks & corroded rivets
  const plankCount = 10;
  const plankH = size / plankCount;
  for (let i = 0; i < plankCount; i++) {
    const y = i * plankH;
    const tone = 46 + ((i * 19) % 24);
    ctx.fillStyle = `rgb(${tone + 14}, ${tone + 6}, ${tone - 4})`;
    ctx.fillRect(0, y + 1, size, plankH - 2);

    // Algae & barnacle stains
    ctx.fillStyle = 'rgba(42, 78, 62, 0.34)';
    ctx.fillRect((i * 47) % size, y, 64, plankH);

    // Plank seam
    ctx.fillStyle = '#1b1816';
    ctx.fillRect(0, y, size, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Soft radial sprite texture for marine snow, glow & bubbles.
 */
export function createSoftCircleTexture(ring = false): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const cx = size / 2;
  const grad = ctx.createRadialGradient(cx, cx, 0, cx, cx, cx);
  if (ring) {
    grad.addColorStop(0, 'rgba(210, 245, 255, 0.15)');
    grad.addColorStop(0.65, 'rgba(180, 238, 255, 0.35)');
    grad.addColorStop(0.86, 'rgba(240, 252, 255, 0.92)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
  } else {
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    grad.addColorStop(0.45, 'rgba(210, 242, 255, 0.45)');
    grad.addColorStop(1, 'rgba(160, 220, 255, 0.0)');
  }

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
