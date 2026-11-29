import * as THREE from 'three';

interface GerstnerWave {
  dirX: number;
  dirZ: number;
  wavelength: number;
  steepness: number;
  speed: number;
  ampScale: number;
}

/**
 * 6-cascade directional ocean spectrum inspired by humpalumps/ultra-water.
 * Combines long deep pelagic swells, cross-swells, and short wind chop.
 */
export const GERSTNER_WAVES: readonly GerstnerWave[] = [
  { dirX: 0.88, dirZ: 0.47, wavelength: 34.0, steepness: 0.24, speed: 1.05, ampScale: 0.44 },
  { dirX: -0.42, dirZ: 0.91, wavelength: 21.0, steepness: 0.21, speed: 1.24, ampScale: 0.28 },
  { dirX: 0.56, dirZ: -0.83, wavelength: 12.5, steepness: 0.18, speed: 1.48, ampScale: 0.17 },
  { dirX: -0.92, dirZ: -0.39, wavelength: 7.4, steepness: 0.16, speed: 1.75, ampScale: 0.11 },
  { dirX: 0.24, dirZ: 0.97, wavelength: 4.1, steepness: 0.14, speed: 2.05, ampScale: 0.065 },
  { dirX: -0.78, dirZ: 0.62, wavelength: 2.3, steepness: 0.12, speed: 2.35, ampScale: 0.038 },
];

const TWO_PI = Math.PI * 2;

/**
 * CPU Water Physics & Caustics Engine:
 * 1. 2D Heightfield Wave PDE solver (inspired by jeantimex/threejs-water) for interactive ripples.
 * 2. Multi-cascade Gerstner swell solver (inspired by humpalumps/ultra-water) for ocean surface & buoyancy.
 * 3. Analytical CPU Refracted Caustics Lightmap generator (projects refracted sunlight convergence into a DataTexture).
 */
export class CpuWaterEngine {
  readonly gridSize = 128;
  readonly interactiveSpan = 100; // meters covered by interactive ripple grid (-50..+50)

  private curr: Float32Array;
  private prev: Float32Array;
  private next: Float32Array;

  // GPU-ready ripple DataTexture (R = height, G = dH/dx, B = dH/dz, A = 255)
  private ripplePixels: Uint8Array;
  readonly rippleTexture: THREE.DataTexture;

  // CPU-computed refracted caustics DataTexture (RGB chromatic dispersion)
  readonly causticsSize = 64;
  private causticsAccumR: Float32Array;
  private causticsAccumG: Float32Array;
  private causticsAccumB: Float32Array;
  private causticsPixels: Uint8Array;
  readonly causticsTexture: THREE.DataTexture;

  private stepAccumulator = 0;

  constructor() {
    const count = this.gridSize * this.gridSize;
    this.curr = new Float32Array(count);
    this.prev = new Float32Array(count);
    this.next = new Float32Array(count);

    this.ripplePixels = new Uint8Array(count * 4);
    for (let i = 0; i < count; i++) {
      this.ripplePixels[i * 4] = 128;
      this.ripplePixels[i * 4 + 1] = 128;
      this.ripplePixels[i * 4 + 2] = 128;
      this.ripplePixels[i * 4 + 3] = 255;
    }

    this.rippleTexture = new THREE.DataTexture(
      this.ripplePixels,
      this.gridSize,
      this.gridSize,
      THREE.RGBAFormat,
      THREE.UnsignedByteType
    );
    this.rippleTexture.magFilter = THREE.LinearFilter;
    this.rippleTexture.minFilter = THREE.LinearFilter;
    this.rippleTexture.wrapS = THREE.ClampToEdgeWrapping;
    this.rippleTexture.wrapT = THREE.ClampToEdgeWrapping;
    this.rippleTexture.needsUpdate = true;

    const cCount = this.causticsSize * this.causticsSize;
    this.causticsAccumR = new Float32Array(cCount);
    this.causticsAccumG = new Float32Array(cCount);
    this.causticsAccumB = new Float32Array(cCount);
    this.causticsPixels = new Uint8Array(cCount * 4);

    this.causticsTexture = new THREE.DataTexture(
      this.causticsPixels,
      this.causticsSize,
      this.causticsSize,
      THREE.RGBAFormat,
      THREE.UnsignedByteType
    );
    this.causticsTexture.magFilter = THREE.LinearFilter;
    this.causticsTexture.minFilter = THREE.LinearFilter;
    this.causticsTexture.wrapS = THREE.RepeatWrapping;
    this.causticsTexture.wrapT = THREE.RepeatWrapping;
    this.causticsTexture.colorSpace = THREE.SRGBColorSpace;
    this.causticsTexture.needsUpdate = true;
  }

  /**
   * Injects a signed smooth displacement impulse (jeantimex/threejs-water style) at world (x, z).
   * Positive deltaHeight raises a crest (bow wave); negative deltaHeight carves a trough (hull/splash).
   */
  injectDisplacement(
    worldX: number,
    worldZ: number,
    radiusMeters = 2.6,
    deltaHeight = -0.65
  ): void {
    const N = this.gridSize;
    const half = this.interactiveSpan * 0.5;
    const gx = ((worldX + half) / this.interactiveSpan) * (N - 1);
    const gz = ((worldZ + half) / this.interactiveSpan) * (N - 1);
    const rCells = Math.max(1.5, (radiusMeters / this.interactiveSpan) * N);

    const minX = Math.max(2, Math.floor(gx - rCells));
    const maxX = Math.min(N - 3, Math.ceil(gx + rCells));
    const minZ = Math.max(2, Math.floor(gz - rCells));
    const maxZ = Math.min(N - 3, Math.ceil(gz + rCells));

    for (let z = minZ; z <= maxZ; z++) {
      for (let x = minX; x <= maxX; x++) {
        const dx = x - gx;
        const dz = z - gz;
        const dist = Math.sqrt(dx * dx + dz * dz);
        if (dist < rCells) {
          const drop = Math.cos((dist / rCells) * Math.PI * 0.5);
          const idx = z * N + x;
          this.curr[idx] = Math.max(
            -1.75,
            Math.min(1.75, this.curr[idx] + drop * drop * deltaHeight)
          );
        }
      }
    }
  }

  /**
   * Injects a smooth circular ripple impulse (jeantimex/threejs-water style) at world (x, z).
   */
  injectRipple(worldX: number, worldZ: number, radiusMeters = 3.2, strength = 0.65): void {
    this.injectDisplacement(worldX, worldZ, radiusMeters, -strength);
  }

  /**
   * Steps the 2D wave PDE equation at fixed 60Hz substeps for numerical stability.
   */
  stepHeightfield(dt: number): void {
    this.stepAccumulator = Math.min(this.stepAccumulator + dt, 0.08);
    const fixedStep = 1 / 60;
    let stepped = false;

    const N = this.gridSize;
    const damping = 0.986;

    while (this.stepAccumulator >= fixedStep) {
      this.stepAccumulator -= fixedStep;
      stepped = true;

      for (let z = 1; z < N - 1; z++) {
        const row = z * N;
        for (let x = 1; x < N - 1; x++) {
          const i = row + x;
          const avg =
            (this.curr[i - 1] +
              this.curr[i + 1] +
              this.curr[i - N] +
              this.curr[i + N]) *
            0.25;
          let h = (avg * 2.0 - this.prev[i]) * damping;
          // Soft edge absorption near boundary
          if (x < 4 || x > N - 5 || z < 4 || z > N - 5) {
            h *= 0.9;
          }
          this.next[i] = Math.max(-1.8, Math.min(1.8, h));
        }
      }

      // Rotate buffers without allocation
      const tmp = this.prev;
      this.prev = this.curr;
      this.curr = this.next;
      this.next = tmp;
    }

    if (stepped) {
      const px = this.ripplePixels;
      for (let z = 0; z < N; z++) {
        const zM = Math.max(0, z - 1);
        const zP = Math.min(N - 1, z + 1);
        for (let x = 0; x < N; x++) {
          const xM = Math.max(0, x - 1);
          const xP = Math.min(N - 1, x + 1);
          const i = z * N + x;
          const h = this.curr[i];
          const dHx = (this.curr[z * N + xP] - this.curr[z * N + xM]) * 0.5;
          const dHz = (this.curr[zP * N + x] - this.curr[zM * N + x]) * 0.5;

          const p = i * 4;
          px[p] = Math.max(0, Math.min(255, Math.round(128 + h * 110)));
          px[p + 1] = Math.max(0, Math.min(255, Math.round(128 + dHx * 180)));
          px[p + 2] = Math.max(0, Math.min(255, Math.round(128 + dHz * 180)));
          px[p + 3] = 255;
        }
      }
      this.rippleTexture.needsUpdate = true;
    }
  }

  /**
   * Samples interactive ripple height & slope at world (x, z).
   */
  sampleRipple(worldX: number, worldZ: number): { h: number; dHx: number; dHz: number } {
    const N = this.gridSize;
    const half = this.interactiveSpan * 0.5;
    const fx = ((worldX + half) / this.interactiveSpan) * (N - 1);
    const fz = ((worldZ + half) / this.interactiveSpan) * (N - 1);
    if (fx < 1 || fx >= N - 2 || fz < 1 || fz >= N - 2) {
      return { h: 0, dHx: 0, dHz: 0 };
    }
    const ix = Math.floor(fx);
    const iz = Math.floor(fz);
    const tx = fx - ix;
    const tz = fz - iz;

    const idx = iz * N + ix;
    const h00 = this.curr[idx];
    const h10 = this.curr[idx + 1];
    const h01 = this.curr[idx + N];
    const h11 = this.curr[idx + N + 1];
    const h =
      (h00 * (1 - tx) + h10 * tx) * (1 - tz) +
      (h01 * (1 - tx) + h11 * tx) * tz;

    const dHx = (this.curr[idx + 1] - this.curr[idx - 1]) * 0.5;
    const dHz = (this.curr[idx + N] - this.curr[idx - N]) * 0.5;
    return { h, dHx, dHz };
  }

  /**
   * Samples combined ocean wave elevation at world (x, z) for buoyancy & surface breach checks.
   */
  sampleOceanHeight(x: number, z: number, time: number, waveStrength: number): number {
    let y = 0;
    for (let i = 0; i < GERSTNER_WAVES.length; i++) {
      const w = GERSTNER_WAVES[i];
      const k = TWO_PI / w.wavelength;
      const phase = k * (w.dirX * x + w.dirZ * z) + time * w.speed;
      y += Math.sin(phase) * w.ampScale * waveStrength;
    }
    const ripple = this.sampleRipple(x, z);
    return y + ripple.h * 0.65;
  }

  /**
   * CPU Ocean Mesh Solver:
   * Evaluates 6-cascade Gerstner swell + interactive PDE ripples directly on CPU vertex buffers,
   * updating displaced positions, analytical surface normals, and crest foam factor attribute.
   */
  updateCpuOceanMesh(
    geometry: THREE.PlaneGeometry,
    basePositions: Float32Array,
    foamValues: Float32Array,
    time: number,
    waveStrength: number
  ): void {
    const posAttr = geometry.attributes.position as THREE.BufferAttribute;
    const normAttr = geometry.attributes.normal as THREE.BufferAttribute;
    const foamAttr = geometry.attributes.aFoam as THREE.BufferAttribute;
    const posArr = posAttr.array as Float32Array;
    const normArr = normAttr.array as Float32Array;
    const count = posAttr.count;

    for (let v = 0; v < count; v++) {
      const i3 = v * 3;
      const bx = basePositions[i3];
      const bz = basePositions[i3 + 2];

      let dx = 0;
      let dy = 0;
      let dz = 0;
      let slopeX = 0;
      let slopeZ = 0;

      for (let wIdx = 0; wIdx < GERSTNER_WAVES.length; wIdx++) {
        const w = GERSTNER_WAVES[wIdx];
        const k = TWO_PI / w.wavelength;
        const amp = w.ampScale * waveStrength;
        const phase = k * (w.dirX * bx + w.dirZ * bz) + time * w.speed;
        const s = Math.sin(phase);
        const c = Math.cos(phase);

        const q = w.steepness * amp;
        dx += w.dirX * q * c;
        dz += w.dirZ * q * c;
        dy += amp * s;

        const ka = k * amp * c;
        slopeX += w.dirX * ka;
        slopeZ += w.dirZ * ka;
      }

      const ripple = this.sampleRipple(bx, bz);
      dy += ripple.h * 0.65;
      slopeX += ripple.dHx * 1.15;
      slopeZ += ripple.dHz * 1.15;

      posArr[i3] = bx + dx;
      posArr[i3 + 1] = dy;
      posArr[i3 + 2] = bz + dz;

      // Analytical normal (-slopeX, 1, -slopeZ)
      const invLen = 1 / Math.sqrt(slopeX * slopeX + 1 + slopeZ * slopeZ);
      normArr[i3] = -slopeX * invLen;
      normArr[i3 + 1] = invLen;
      normArr[i3 + 2] = -slopeZ * invLen;

      // Crest steepness & interactive wake foam mask
      const ripSlopeMag = Math.sqrt(ripple.dHx * ripple.dHx + ripple.dHz * ripple.dHz);
      const slopeMag = Math.sqrt(slopeX * slopeX + slopeZ * slopeZ);
      const swellFoam = (dy * 0.62 + slopeMag * 0.85 - 0.5) * 1.85;
      const wakeFoam = (ripSlopeMag * 2.4 + Math.abs(ripple.h) * 0.75 - 0.16) * 1.7;
      foamValues[v] = Math.max(0, Math.min(1, Math.max(swellFoam, wakeFoam)));
    }

    posAttr.needsUpdate = true;
    normAttr.needsUpdate = true;
    foamAttr.needsUpdate = true;
  }

  /**
   * Real-Time CPU Refracted Caustics Solver (inspired by jeantimex/threejs-water):
   * Refracts sunlight rays through surface wave slopes + interactive ripples,
   * projecting ray convergence onto a tileable RGB caustics DataTexture with chromatic dispersion.
   */
  updateCpuCaustics(time: number, waveStrength: number, sunDir: THREE.Vector3): void {
    const N = this.causticsSize;
    const accR = this.causticsAccumR;
    const accG = this.causticsAccumG;
    const accB = this.causticsAccumB;
    accR.fill(0);
    accG.fill(0);
    accB.fill(0);

    const tileSpan = 16.0;
    const refrDepth = 5.4;
    const sunShiftX = (-sunDir.x / Math.max(0.25, sunDir.y)) * 1.2;
    const sunShiftZ = (-sunDir.z / Math.max(0.25, sunDir.y)) * 1.2;
    const ampBoost = 0.45 + waveStrength * 0.72;

    for (let z = 0; z < N; z++) {
      const wz = (z / N) * tileSpan;
      for (let x = 0; x < N; x++) {
        const wx = (x / N) * tileSpan;

        // Combine periodic multi-wave surface slopes for tileable caustic web
        const a1 = (wx * TWO_PI) / tileSpan;
        const b1 = (wz * TWO_PI) / tileSpan;

        const sx =
          (Math.cos(a1 * 2 + b1 + time * 1.25) * 0.36 +
            Math.cos(a1 * 3 - b1 * 2 - time * 1.65) * 0.28 +
            Math.sin(a1 * 5 + b1 * 3 + time * 2.15) * 0.16) *
          ampBoost;
        const sz =
          (Math.sin(b1 * 2 - a1 + time * 1.35) * 0.36 +
            Math.sin(b1 * 3 + a1 * 2 - time * 1.55) * 0.28 +
            Math.cos(b1 * 4 - a1 * 4 + time * 2.05) * 0.16) *
          ampBoost;

        // Also blend live interactive PDE ripple slope (128x128 grid mapped into 64x64 caustics)
        const gN = this.gridSize;
        const gMask = gN - 1;
        const gx = (x << 1) & gMask;
        const gz = (z << 1) & gMask;
        const ripX =
          (this.curr[gz * gN + ((gx + 1) & gMask)] -
            this.curr[gz * gN + ((gx - 1) & gMask)]) *
          1.15;
        const ripZ =
          (this.curr[((gz + 1) & gMask) * gN + gx] -
            this.curr[((gz - 1) & gMask) * gN + gx]) *
          1.15;

        const nx = sx + ripX + sunShiftX * 0.12;
        const nz = sz + ripZ + sunShiftZ * 0.12;

        // Project refracted ray onto seabed for R / G / B slightly dispersed IORs
        const txR = ((x + nx * refrDepth * 0.96) % N + N) % N;
        const tzR = ((z + nz * refrDepth * 0.96) % N + N) % N;
        const txG = ((x + nx * refrDepth * 1.0) % N + N) % N;
        const tzG = ((z + nz * refrDepth * 1.0) % N + N) % N;
        const txB = ((x + nx * refrDepth * 1.05) % N + N) % N;
        const tzB = ((z + nz * refrDepth * 1.05) % N + N) % N;

        // Bilinear splat for smooth glowing caustic filaments
        this.splat(accR, N, txR, tzR, 0.32);
        this.splat(accG, N, txG, tzG, 0.34);
        this.splat(accB, N, txB, tzB, 0.36);
      }
    }

    const px = this.causticsPixels;
    for (let i = 0; i < N * N; i++) {
      // Nonlinear contrast curve for crisp sunlit caustic ribbons
      const r = Math.min(1, Math.pow(Math.max(0, accR[i] - 0.12), 1.55) * 1.35);
      const g = Math.min(1, Math.pow(Math.max(0, accG[i] - 0.11), 1.5) * 1.48);
      const b = Math.min(1, Math.pow(Math.max(0, accB[i] - 0.1), 1.45) * 1.55);
      const p = i * 4;
      px[p] = Math.round(r * 255);
      px[p + 1] = Math.round(g * 255);
      px[p + 2] = Math.round(b * 255);
      px[p + 3] = 255;
    }

    this.causticsTexture.needsUpdate = true;
  }

  private splat(buf: Float32Array, N: number, fx: number, fz: number, energy: number): void {
    const x0 = Math.floor(fx);
    const z0 = Math.floor(fz);
    const x1 = (x0 + 1) & (N - 1);
    const z1 = (z0 + 1) & (N - 1);
    const tx = fx - x0;
    const tz = fz - z0;

    buf[z0 * N + x0] += energy * (1 - tx) * (1 - tz);
    buf[z0 * N + x1] += energy * tx * (1 - tz);
    buf[z1 * N + x0] += energy * (1 - tx) * tz;
    buf[z1 * N + x1] += energy * tx * tz;
  }

  dispose(): void {
    this.rippleTexture.dispose();
    this.causticsTexture.dispose();
  }
}
