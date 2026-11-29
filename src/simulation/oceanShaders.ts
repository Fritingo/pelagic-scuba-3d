import * as THREE from 'three';
import * as THREE_WEBGPU from 'three/webgpu';
import {
  Fn,
  uniform,
  float,
  vec2,
  vec3,
  vec4,
  color,
  sin,
  cos,
  pow,
  exp,
  mix,
  clamp,
  smoothstep,
  dot,
  normalize,
  reflect,
  max,
  abs,
  positionLocal,
  positionWorld,
  normalWorld,
  cameraPosition,
  texture,
  uv,
  length,
} from 'three/tsl';
import { GERSTNER_WAVES } from './cpuWaterEngine';
import type { ComputeMode, OceanParams } from '../types/simulation';

export interface OceanMaterialSet {
  oceanMaterial: THREE.Material;
  seabedMaterial: THREE.Material;
  skyMaterial: THREE.Material;
  godRayMaterial: THREE.Material;
  updateUniforms: (
    time: number,
    params: OceanParams,
    sunDir: THREE.Vector3,
    isUnderwater: boolean,
    depthMeters: number
  ) => void;
  dispose: () => void;
}

const TWO_PI = Math.PI * 2;

/**
 * Builds the WebGPU / TSL GPU shader suite:
 * - GPU 6-cascade Gerstner + interactive heightfield ripple ocean surface
 * - Above-water Fresnel reflections, wave-crest turquoise subsurface scattering & whitecaps
 * - Underwater Snell's Window refraction & Total Internal Reflection
 * - GPU dual-layer chromatic caustics projected onto the PBR seabed
 * - Atmospheric sky dome + shimmering underwater volumetric sunbeams
 */
export function createWebGpuMaterials(
  sandMap: THREE.Texture,
  sandBump: THREE.Texture,
  rippleTex: THREE.DataTexture,
  interactiveSpan: number
): OceanMaterialSet {
  const uTime = uniform(0);
  const uWaveStrength = uniform(0.72);
  const uSunDir = uniform(new THREE.Vector3(0.4, 0.82, -0.4));
  const uClarity = uniform(0.78);
  const uCausticsIntensity = uniform(1.05);
  const uUnderwater = uniform(1.0);
  const uCamDepth = uniform(4.2);

  // --- 1. WebGPU TSL Ocean Surface ---
  const oceanMaterial = new THREE_WEBGPU.MeshBasicNodeMaterial();
  oceanMaterial.side = THREE.DoubleSide;
  oceanMaterial.transparent = true;
  oceanMaterial.depthWrite = true;

  // Vertex displacement: 6 Gerstner waves + interactive ripple DataTexture
  oceanMaterial.positionNode = Fn(() => {
    const pos = positionLocal.toVar();
    const wx = pos.x;
    const wz = pos.z;

    const dx = float(0).toVar();
    const dy = float(0).toVar();
    const dz = float(0).toVar();

    for (let i = 0; i < GERSTNER_WAVES.length; i++) {
      const w = GERSTNER_WAVES[i];
      const k = float(TWO_PI / w.wavelength);
      const amp = float(w.ampScale).mul(uWaveStrength);
      const phase = k.mul(wx.mul(w.dirX).add(wz.mul(w.dirZ))).add(uTime.mul(w.speed));
      const q = amp.mul(w.steepness);
      dx.addAssign(cos(phase).mul(q).mul(w.dirX));
      dz.addAssign(cos(phase).mul(q).mul(w.dirZ));
      dy.addAssign(sin(phase).mul(amp));
    }

    // Sample interactive heightfield ripple texture (jeantimex/threejs-water ripples)
    const rUv = vec2(
      wx.div(interactiveSpan).add(0.5),
      wz.div(interactiveSpan).add(0.5)
    );
    const inBounds = smoothstep(0.0, 0.06, rUv.x)
      .mul(smoothstep(1.0, 0.94, rUv.x))
      .mul(smoothstep(0.0, 0.06, rUv.y))
      .mul(smoothstep(1.0, 0.94, rUv.y));
    const ripSample = texture(rippleTex, clamp(rUv, vec2(0.01), vec2(0.99)));
    const ripH = ripSample.r.sub(0.5).mul(2.0).mul(0.75).mul(inBounds);

    return vec3(pos.x.add(dx), pos.y.add(dy).add(ripH), pos.z.add(dz));
  })();

  // Fragment optics: Analytical wave normal + Above-water Fresnel/SSS/Foam + Underwater Snell's Window
  const computeWaterFragment = Fn(() => {
    const wx = positionWorld.x;
    const wz = positionWorld.z;

    const slopeX = float(0).toVar();
    const slopeZ = float(0).toVar();
    const crestY = float(0).toVar();

    for (let i = 0; i < GERSTNER_WAVES.length; i++) {
      const w = GERSTNER_WAVES[i];
      const k = float(TWO_PI / w.wavelength);
      const amp = float(w.ampScale).mul(uWaveStrength);
      const phase = k.mul(wx.mul(w.dirX).add(wz.mul(w.dirZ))).add(uTime.mul(w.speed));
      const ka = k.mul(amp).mul(cos(phase));
      slopeX.addAssign(ka.mul(w.dirX));
      slopeZ.addAssign(ka.mul(w.dirZ));
      crestY.addAssign(sin(phase).mul(amp));
    }

    // Fine capillary normal shimmer on GPU
    const cap1 = cos(wx.mul(3.1).add(wz.mul(2.4)).add(uTime.mul(3.4))).mul(0.055);
    const cap2 = sin(wx.mul(-2.7).add(wz.mul(3.6)).sub(uTime.mul(2.8))).mul(0.045);
    slopeX.addAssign(cap1);
    slopeZ.addAssign(cap2);

    // Interactive ripple normals
    const rUv = vec2(
      wx.div(interactiveSpan).add(0.5),
      wz.div(interactiveSpan).add(0.5)
    );
    const inBounds = smoothstep(0.0, 0.05, rUv.x)
      .mul(smoothstep(1.0, 0.95, rUv.x))
      .mul(smoothstep(0.0, 0.05, rUv.y))
      .mul(smoothstep(1.0, 0.95, rUv.y));
    const ripSample = texture(rippleTex, clamp(rUv, vec2(0.01), vec2(0.99)));
    slopeX.addAssign(ripSample.g.sub(0.5).mul(2.6).mul(inBounds));
    slopeZ.addAssign(ripSample.b.sub(0.5).mul(2.6).mul(inBounds));

    const N = normalize(vec3(slopeX.negate(), float(1.0), slopeZ.negate()));
    const viewDir = normalize(cameraPosition.sub(positionWorld));
    const dist = length(cameraPosition.sub(positionWorld));
    const sunD = normalize(uSunDir);

    // --- ABOVE-WATER OPTICS ---
    const nDotV = clamp(dot(N, viewDir), 0.0, 1.0);
    const fresnel = float(0.03).add(float(0.97).mul(pow(float(1.0).sub(nDotV), 4.5)));

    const reflDir = reflect(viewDir.negate(), N);
    const skyT = clamp(reflDir.y.mul(1.6), 0.0, 1.0);
    const skyHorizon = mix(color(0x88c7de), color(0xf3b888), smoothstep(0.45, 0.14, sunD.y));
    const skyZenith = mix(color(0x0c4a7a), color(0x162b4d), smoothstep(0.45, 0.12, sunD.y));
    const skyRefl = mix(skyHorizon, skyZenith, skyT);

    // Deep pelagic vs shallow turquoise water body
    const deepWater = mix(color(0x021d33), color(0x053a54), uClarity);
    const shallowTurquoise = mix(color(0x0b6b6e), color(0x14b8a6), uClarity);
    const baseBody = mix(shallowTurquoise, deepWater, smoothstep(0.0, 0.72, float(1.0).sub(nDotV)));

    // Subsurface scattering through sunlit crests (ultra-water inspired)
    const sssAlign = pow(clamp(dot(viewDir, sunD.negate().add(N.mul(0.55))), 0.0, 1.0), 3.0);
    const sssHeight = smoothstep(-0.15, 0.85, crestY);
    const sssColor = color(0x22e3cc).mul(sssAlign.mul(0.75).add(0.25)).mul(sssHeight).mul(0.55);

    // Crisp sun specular sparkle
    const spec = pow(max(dot(reflDir, sunD), 0.0), 180.0).mul(2.4);
    const sunSpecCol = mix(color(0xfff4d6), color(0xffc078), smoothstep(0.45, 0.15, sunD.y));

    // Wave-crest whitecap & boat wake foam
    const slopeMag = length(vec2(slopeX, slopeZ));
    const ripSlopeMag = length(vec2(ripSample.g.sub(0.5), ripSample.b.sub(0.5))).mul(2.0).mul(inBounds);
    const ripHeightMag = abs(ripSample.r.sub(0.5)).mul(2.0).mul(inBounds);
    const swellFoam = smoothstep(0.54, 0.95, crestY.mul(0.62).add(slopeMag.mul(0.85)));
    const wakeFoam = smoothstep(0.14, 0.55, ripSlopeMag.mul(1.85).add(ripHeightMag.mul(0.65)));
    const foamMask = max(swellFoam, wakeFoam);
    const aboveColRaw = mix(baseBody.add(sssColor), skyRefl, fresnel)
      .add(sunSpecCol.mul(spec))
      .add(color(0xeaf8ff).mul(foamMask.mul(0.62)));

    // Distance atmospheric horizon blend above water
    const aboveFog = float(1.0).sub(exp(dist.mul(-0.0085)));
    const aboveColor = mix(aboveColRaw, skyHorizon, clamp(aboveFog, 0.0, 0.92));

    // --- UNDERWATER OPTICS: SNELL'S WINDOW & TOTAL INTERNAL REFLECTION ---
    const Ndown = N.negate();
    const cosUnder = clamp(dot(Ndown, viewDir), 0.0, 1.0);
    // Critical angle in water (IOR 1.333) -> ~48.6 degrees -> cos ~ 0.66
    const snellWindow = smoothstep(0.56, 0.78, cosUnder);

    // Refracted sky & dancing sunlit halo inside Snell's window
    const sunAlignUnder = pow(max(dot(viewDir.negate(), sunD), 0.0), 22.0);
    const windowSky = mix(color(0x47c5d9), color(0xdff9ff), smoothstep(0.64, 0.96, cosUnder));
    const windowColor = windowSky.add(sunSpecCol.mul(sunAlignUnder.mul(1.8)));

    // Total Internal Reflection (silvery-cobalt mirror outside critical angle)
    const tirRim = smoothstep(0.48, 0.65, cosUnder).mul(float(1.0).sub(snellWindow));
    const tirDark = mix(color(0x04243b), color(0x0c4f6b), uClarity);
    const tirColor = tirDark
      .add(color(0x3ecae0).mul(tirRim.mul(0.65)))
      .add(color(0x88f0ff).mul(pow(slopeMag, 1.8).mul(0.28)));

    const underColRaw = mix(tirColor, windowColor, snellWindow);
    const underFogCol = mix(color(0x041e33), color(0x0a4a63), exp(uCamDepth.mul(-0.075)));
    const underFog = float(1.0).sub(exp(dist.mul(mix(-0.055, -0.02, uClarity))));
    const underColor = mix(underColRaw, underFogCol, clamp(underFog, 0.0, 0.94));

    const finalRgb = mix(aboveColor, underColor, uUnderwater);
    const aboveAlpha = clamp(float(0.74).add(fresnel.mul(0.24)).add(foamMask.mul(0.2)), 0.72, 0.98);
    const underAlpha = clamp(mix(0.88, 0.94, snellWindow), 0.85, 0.96);
    const finalAlpha = mix(aboveAlpha, underAlpha, uUnderwater);

    return vec4(finalRgb, finalAlpha);
  })();

  oceanMaterial.colorNode = computeWaterFragment.rgb;
  oceanMaterial.opacityNode = computeWaterFragment.a;

  // --- 2. WebGPU TSL Seabed with Projected GPU Chromatic Caustics ---
  const seabedMaterial = new THREE_WEBGPU.MeshStandardNodeMaterial({
    map: sandMap,
    bumpMap: sandBump,
    bumpScale: 0.24,
    roughness: 0.9,
    metalness: 0.02,
  });

  seabedMaterial.emissiveNode = Fn(() => {
    const sunD = normalize(uSunDir);
    const proj = positionWorld.xz.sub(sunD.xz.mul(positionWorld.y.div(max(sunD.y, 0.28)).mul(0.45)));
    const baseX = proj.x.mul(0.42);
    const baseY = proj.y.mul(0.42);
    const t = uTime.mul(0.75);

    const sampleCaustic = (ox: number, oy: number) => {
      const px = baseX.add(ox);
      const py = baseY.add(oy);
      const w1 = sin(px.mul(1.35).add(sin(py.mul(1.15).add(t))).add(t.mul(0.9)));
      const w2 = cos(py.mul(1.45).sub(cos(px.mul(1.25).sub(t.mul(1.1)))).add(t.mul(0.7)));
      const w3 = sin(px.add(py).mul(0.95).sub(t.mul(1.25)));
      const ridge = float(1.0).sub(abs(w1.add(w2).add(w3.mul(0.6)).mul(0.38)));
      return pow(clamp(ridge, 0.0, 1.0), 5.5);
    };

    // Chromatic dispersion offsets for R, G, B
    const cR = sampleCaustic(0.06, 0.02);
    const cG = sampleCaustic(0.0, 0.0);
    const cB = sampleCaustic(-0.06, -0.03);

    // Modulate by interactive heightfield ripple map
    const rUv = vec2(
      positionWorld.x.div(interactiveSpan).add(0.5),
      positionWorld.z.div(interactiveSpan).add(0.5)
    );
    const rip = texture(rippleTex, clamp(rUv, vec2(0.01), vec2(0.99)));
    const ripBoost = float(1.0).add(abs(rip.r.sub(0.5)).mul(2.8));

    // Beer-Lambert depth falloff & upward normal mask
    const depthFade = exp(positionWorld.y.mul(mix(0.11, 0.055, uClarity)));
    const upMask = smoothstep(0.15, 0.85, normalWorld.y);
    const sunFade = smoothstep(0.05, 0.45, sunD.y);

    const causticCol = vec3(cR.mul(0.72), cG.mul(0.96), cB.mul(1.08));
    return causticCol.mul(depthFade).mul(upMask).mul(sunFade).mul(ripBoost).mul(uCausticsIntensity).mul(0.85);
  })();

  // --- 3. WebGPU TSL Atmospheric Sky Dome ---
  const skyMaterial = new THREE_WEBGPU.MeshBasicNodeMaterial();
  skyMaterial.side = THREE.BackSide;
  skyMaterial.depthWrite = false;
  skyMaterial.colorNode = Fn(() => {
    const dir = normalize(positionLocal);
    const sunD = normalize(uSunDir);
    const elev = clamp(dir.y, 0.0, 1.0);

    const horizonCol = mix(color(0x9bd6eb), color(0xf5b37c), smoothstep(0.48, 0.14, sunD.y));
    const zenithCol = mix(color(0x1360a1), color(0x162b52), smoothstep(0.48, 0.12, sunD.y));
    const skyCol = mix(horizonCol, zenithCol, pow(elev, 0.55));

    const sunCos = max(dot(dir, sunD), 0.0);
    const sunHalo = pow(sunCos, 16.0).mul(0.45);
    const sunDisc = smoothstep(0.9965, 0.9992, sunCos).mul(2.2);
    const sunTint = mix(color(0xfff7e0), color(0xffad66), smoothstep(0.45, 0.14, sunD.y));

    const aboveSky = skyCol.add(sunTint.mul(sunHalo.add(sunDisc)));
    const underDeep = mix(color(0x041d33), color(0x0b4b66), exp(uCamDepth.mul(-0.075)));
    return mix(aboveSky, underDeep, uUnderwater);
  })();

  // --- 4. WebGPU TSL Volumetric Sunbeams (God Rays) ---
  const godRayMaterial = new THREE_WEBGPU.MeshBasicNodeMaterial();
  godRayMaterial.transparent = true;
  godRayMaterial.depthWrite = false;
  godRayMaterial.side = THREE.DoubleSide;
  godRayMaterial.blending = THREE.AdditiveBlending;

  const rayNode = Fn(() => {
    const u = uv();
    const edgeFade = sin(u.x.mul(Math.PI)).pow(1.6);
    const vertFade = smoothstep(0.0, 0.45, u.y).mul(smoothstep(1.0, 0.78, u.y));
    const shimmer = sin(u.x.mul(14.0).add(uTime.mul(1.25))).mul(0.32).add(0.68);
    const shimmer2 = cos(u.x.mul(8.5).sub(uTime.mul(0.85))).mul(0.25).add(0.75);
    const sunPower = smoothstep(0.12, 0.5, uSunDir.y);
    const alpha = edgeFade
      .mul(vertFade)
      .mul(shimmer)
      .mul(shimmer2)
      .mul(sunPower)
      .mul(uUnderwater)
      .mul(uCausticsIntensity)
      .mul(0.15);
    return vec4(color(0x7be6f7), clamp(alpha, 0.0, 0.35));
  })();
  godRayMaterial.colorNode = rayNode.rgb;
  godRayMaterial.opacityNode = rayNode.a;

  return {
    oceanMaterial,
    seabedMaterial,
    skyMaterial,
    godRayMaterial,
    updateUniforms: (time, params, sunDir, isUnderwater, depthMeters) => {
      uTime.value = time;
      uWaveStrength.value = params.waveStrength;
      uSunDir.value.copy(sunDir);
      uClarity.value = params.waterClarity;
      uCausticsIntensity.value = params.causticsIntensity;
      uUnderwater.value = isUnderwater ? 1.0 : 0.0;
      uCamDepth.value = depthMeters;
    },
    dispose: () => {
      oceanMaterial.dispose();
      seabedMaterial.dispose();
      skyMaterial.dispose();
      godRayMaterial.dispose();
    },
  };
}

/**
 * Builds the CPU-Physics + WebGL2 Material Suite:
 * - Ocean mesh vertices, analytical normals, and foam attribute are computed every frame on CPU!
 * - Seabed projects the live CPU-computed ray-refracted chromatic caustics DataTexture!
 */
export function createCpuWebGlMaterials(
  sandMap: THREE.Texture,
  sandBump: THREE.Texture,
  cpuCausticsTex: THREE.DataTexture
): OceanMaterialSet {
  const sharedUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.82, -0.4) },
    uClarity: { value: 0.78 },
    uCausticsIntensity: { value: 1.05 },
    uUnderwater: { value: 1.0 },
    uCamDepth: { value: 4.2 },
    uCausticsTex: { value: cpuCausticsTex },
  };

  // --- 1. CPU-Displaced Ocean Optical Surface (GLSL reads CPU vertices/normals/foam) ---
  const oceanMaterial = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: true,
    uniforms: {
      uTime: sharedUniforms.uTime,
      uSunDir: sharedUniforms.uSunDir,
      uClarity: sharedUniforms.uClarity,
      uUnderwater: sharedUniforms.uUnderwater,
      uCamDepth: sharedUniforms.uCamDepth,
    },
    vertexShader: /* glsl */ `
      attribute float aFoam;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vFoam;

      void main() {
        vFoam = aFoam;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform float uClarity;
      uniform float uUnderwater;
      uniform float uCamDepth;

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vFoam;

      void main() {
        // Subtle micro-ripple detail layered atop CPU analytical normal
        vec3 N = normalize(vWorldNormal + vec3(
          cos(vWorldPos.x * 2.6 + vWorldPos.z * 2.1 + uTime * 2.9) * 0.045,
          0.0,
          sin(vWorldPos.x * -2.3 + vWorldPos.z * 3.1 - uTime * 2.5) * 0.045
        ));
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float dist = length(cameraPosition - vWorldPos);
        vec3 sunD = normalize(uSunDir);

        // Above-water optics
        float nDotV = clamp(dot(N, viewDir), 0.0, 1.0);
        float fresnel = 0.03 + 0.97 * pow(1.0 - nDotV, 4.5);
        vec3 reflDir = reflect(-viewDir, N);

        float sunset = smoothstep(0.45, 0.14, sunD.y);
        vec3 skyHorizon = mix(vec3(0.53, 0.78, 0.87), vec3(0.95, 0.72, 0.53), sunset);
        vec3 skyZenith = mix(vec3(0.05, 0.29, 0.48), vec3(0.09, 0.17, 0.30), sunset);
        vec3 skyRefl = mix(skyHorizon, skyZenith, clamp(reflDir.y * 1.6, 0.0, 1.0));

        vec3 deepWater = mix(vec3(0.01, 0.11, 0.20), vec3(0.02, 0.23, 0.33), uClarity);
        vec3 shallowTurquoise = mix(vec3(0.04, 0.42, 0.43), vec3(0.08, 0.72, 0.65), uClarity);
        vec3 baseBody = mix(shallowTurquoise, deepWater, smoothstep(0.0, 0.72, 1.0 - nDotV));

        float sssAlign = pow(clamp(dot(viewDir, -sunD + N * 0.55), 0.0, 1.0), 3.0);
        vec3 sssCol = vec3(0.13, 0.89, 0.80) * (sssAlign * 0.75 + 0.25) * smoothstep(-0.15, 0.8, vWorldPos.y) * 0.52;

        float spec = pow(max(dot(reflDir, sunD), 0.0), 180.0) * 2.4;
        vec3 sunSpecCol = mix(vec3(1.0, 0.96, 0.84), vec3(1.0, 0.75, 0.47), sunset);

        vec3 aboveRaw = mix(baseBody + sssCol, skyRefl, fresnel) + sunSpecCol * spec + vec3(0.92, 0.97, 1.0) * vFoam * 0.55;
        float aboveFog = clamp(1.0 - exp(-dist * 0.0085), 0.0, 0.92);
        vec3 aboveColor = mix(aboveRaw, skyHorizon, aboveFog);

        // Underwater optics: Snell's window + Total Internal Reflection
        float cosUnder = clamp(dot(-N, viewDir), 0.0, 1.0);
        float snell = smoothstep(0.56, 0.78, cosUnder);
        float sunUnder = pow(max(dot(-viewDir, sunD), 0.0), 22.0);
        vec3 windowSky = mix(vec3(0.28, 0.77, 0.85), vec3(0.87, 0.98, 1.0), smoothstep(0.64, 0.96, cosUnder));
        vec3 windowCol = windowSky + sunSpecCol * sunUnder * 1.75;

        float tirRim = smoothstep(0.48, 0.65, cosUnder) * (1.0 - snell);
        vec3 tirDark = mix(vec3(0.015, 0.14, 0.23), vec3(0.047, 0.31, 0.42), uClarity);
        vec3 tirCol = tirDark + vec3(0.24, 0.79, 0.88) * tirRim * 0.65 + vec3(0.53, 0.94, 1.0) * vFoam * 0.28;

        vec3 underRaw = mix(tirCol, windowCol, snell);
        vec3 underFogCol = mix(vec3(0.015, 0.12, 0.20), vec3(0.04, 0.29, 0.39), exp(-uCamDepth * 0.075));
        float underFog = clamp(1.0 - exp(-dist * mix(0.055, 0.02, uClarity)), 0.0, 0.94);
        vec3 underColor = mix(underRaw, underFogCol, underFog);

        vec3 finalRgb = mix(aboveColor, underColor, uUnderwater);
        float aboveAlpha = clamp(0.74 + fresnel * 0.24 + vFoam * 0.2, 0.72, 0.98);
        float underAlpha = mix(0.88, 0.94, snell);
        gl_FragColor = vec4(finalRgb, mix(aboveAlpha, underAlpha, uUnderwater));
      }
    `,
  });

  // --- 2. Seabed PBR Material extended with CPU-computed Refracted Caustics DataTexture ---
  const seabedMaterial = new THREE.MeshStandardMaterial({
    map: sandMap,
    bumpMap: sandBump,
    bumpScale: 0.24,
    roughness: 0.9,
    metalness: 0.02,
  });

  seabedMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.uCausticsTex = sharedUniforms.uCausticsTex;
    shader.uniforms.uSunDir = sharedUniforms.uSunDir;
    shader.uniforms.uClarity = sharedUniforms.uClarity;
    shader.uniforms.uCausticsIntensity = sharedUniforms.uCausticsIntensity;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vCausticWorldPos;
        varying vec3 vCausticWorldNorm;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vCausticWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vCausticWorldNorm = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uCausticsTex;
        uniform vec3 uSunDir;
        uniform float uClarity;
        uniform float uCausticsIntensity;
        varying vec3 vCausticWorldPos;
        varying vec3 vCausticWorldNorm;`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        vec3 cSunD = normalize(uSunDir);
        vec2 cProj = vCausticWorldPos.xz - cSunD.xz * (vCausticWorldPos.y / max(cSunD.y, 0.28) * 0.45);
        vec3 cSample1 = texture2D(uCausticsTex, cProj * 0.068).rgb;
        vec3 cSample2 = texture2D(uCausticsTex, cProj * 0.041 + vec2(0.37, 0.61)).rgb;
        vec3 cLight = (cSample1 * 0.68 + cSample2 * 0.52);
        float cDepthFade = exp(vCausticWorldPos.y * mix(0.11, 0.055, uClarity));
        float cUpMask = smoothstep(0.15, 0.85, vCausticWorldNorm.y);
        float cSunFade = smoothstep(0.05, 0.45, cSunD.y);
        totalEmissiveRadiance += cLight * vec3(0.65, 0.95, 1.05) * cDepthFade * cUpMask * cSunFade * uCausticsIntensity * 0.92;`
      );
  };

  // --- 3. Sky Dome GLSL ---
  const skyMaterial = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSunDir: sharedUniforms.uSunDir,
      uUnderwater: sharedUniforms.uUnderwater,
      uCamDepth: sharedUniforms.uCamDepth,
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform float uUnderwater;
      uniform float uCamDepth;
      varying vec3 vDir;
      void main() {
        vec3 dir = normalize(vDir);
        vec3 sunD = normalize(uSunDir);
        float elev = clamp(dir.y, 0.0, 1.0);
        float sunset = smoothstep(0.48, 0.14, sunD.y);

        vec3 horizon = mix(vec3(0.61, 0.84, 0.92), vec3(0.96, 0.70, 0.49), sunset);
        vec3 zenith = mix(vec3(0.075, 0.375, 0.63), vec3(0.085, 0.17, 0.32), sunset);
        vec3 sky = mix(horizon, zenith, pow(elev, 0.55));

        float sunCos = max(dot(dir, sunD), 0.0);
        float halo = pow(sunCos, 16.0) * 0.45;
        float disc = smoothstep(0.9965, 0.9992, sunCos) * 2.2;
        vec3 sunCol = mix(vec3(1.0, 0.97, 0.88), vec3(1.0, 0.68, 0.40), sunset);

        vec3 aboveSky = sky + sunCol * (halo + disc);
        vec3 underDeep = mix(vec3(0.015, 0.11, 0.20), vec3(0.043, 0.295, 0.40), exp(-uCamDepth * 0.075));
        gl_FragColor = vec4(mix(aboveSky, underDeep, uUnderwater), 1.0);
      }
    `,
  });

  // --- 4. Volumetric Underwater God Rays GLSL ---
  const godRayMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: sharedUniforms.uTime,
      uSunDir: sharedUniforms.uSunDir,
      uUnderwater: sharedUniforms.uUnderwater,
      uCausticsIntensity: sharedUniforms.uCausticsIntensity,
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform float uUnderwater;
      uniform float uCausticsIntensity;
      varying vec2 vUv;
      void main() {
        float edge = pow(sin(vUv.x * 3.14159265), 1.6);
        float vert = smoothstep(0.0, 0.45, vUv.y) * smoothstep(1.0, 0.78, vUv.y);
        float sh1 = sin(vUv.x * 14.0 + uTime * 1.25) * 0.32 + 0.68;
        float sh2 = cos(vUv.x * 8.5 - uTime * 0.85) * 0.25 + 0.75;
        float sunP = smoothstep(0.12, 0.5, normalize(uSunDir).y);
        float a = clamp(edge * vert * sh1 * sh2 * sunP * uUnderwater * uCausticsIntensity * 0.15, 0.0, 0.35);
        gl_FragColor = vec4(vec3(0.48, 0.90, 0.97), a);
      }
    `,
  });

  return {
    oceanMaterial,
    seabedMaterial,
    skyMaterial,
    godRayMaterial,
    updateUniforms: (time, params, sunDir, isUnderwater, depthMeters) => {
      sharedUniforms.uTime.value = time;
      sharedUniforms.uSunDir.value.copy(sunDir);
      sharedUniforms.uClarity.value = params.waterClarity;
      sharedUniforms.uCausticsIntensity.value = params.causticsIntensity;
      sharedUniforms.uUnderwater.value = isUnderwater ? 1.0 : 0.0;
      sharedUniforms.uCamDepth.value = depthMeters;
    },
    dispose: () => {
      oceanMaterial.dispose();
      seabedMaterial.dispose();
      skyMaterial.dispose();
      godRayMaterial.dispose();
    },
  };
}

export function createOceanMaterialSet(
  mode: ComputeMode,
  sandMap: THREE.Texture,
  sandBump: THREE.Texture,
  rippleTex: THREE.DataTexture,
  cpuCausticsTex: THREE.DataTexture,
  interactiveSpan: number
): OceanMaterialSet {
  if (mode === 'webgpu') {
    return createWebGpuMaterials(sandMap, sandBump, rippleTex, interactiveSpan);
  }
  return createCpuWebGlMaterials(sandMap, sandBump, cpuCausticsTex);
}
