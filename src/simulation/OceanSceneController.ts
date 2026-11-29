import * as THREE from 'three';
import * as THREE_WEBGPU from 'three/webgpu';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { getSeabedHeight, createSandTextures } from './terrain';
import { CpuWaterEngine } from './cpuWaterEngine';
import { createOceanMaterialSet, type OceanMaterialSet } from './oceanShaders';
import { buildMarineEcosystem, type EcosystemHandle } from './ecosystem';
import { buildMaldivesDiveBoat, type BoatControlInput, type DiveBoatHandle } from './diveBoat';
import {
  buildMaldivesLandmarks,
  CLEANING_STATION_POS,
  type MaldivesLandmarksHandle,
} from './maldivesLandmarks';
import { UnderwaterAudioEngine } from './audio';
import {
  formatHoursToClock,
  getSunElevationFromHour,
  getTimePhase,
  type CameraPreset,
  type ComputeMode,
  type DiveTelemetry,
  type EngineCapabilities,
  type OceanParams,
  type QualityPreset,
  type WildlifeDynamics,
} from '../types/simulation';

// Scratch vectors for zero-GC per-frame updates
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();
const _sunDir = new THREE.Vector3();
const _fogColor = new THREE.Color();
const _aboveHorizonCol = new THREE.Color();
const _underDryShallowCol = new THREE.Color(0x0b637f);
const _underMonsoonShallowCol = new THREE.Color(0x0c5b69);
const _underMidCol = new THREE.Color(0x06344f);
const _underDeepCol = new THREE.Color(0x03182b);
const _underNightShallowCol = new THREE.Color(0x031426);
const _underNightDeepCol = new THREE.Color(0x010812);
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _ndc = new THREE.Vector2();
const _waterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _hitPoint = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _upVec = new THREE.Vector3(0, 1, 0);
const _mantaOffset = new THREE.Vector3(1.8, 1.35, 0);

interface RendererAdapter {
  domElement: HTMLCanvasElement;
  render: (scene: THREE.Scene, camera: THREE.Camera) => void;
  setSize: (w: number, h: number) => void;
  setPixelRatio: (r: number) => void;
  getMaxAnisotropy: () => number;
  getWebGLContext: () => WebGL2RenderingContext | null;
  getWebGLRenderer: () => THREE.WebGLRenderer | null;
  dispose: () => void;
  isWebGPUActive: boolean;
}

export async function probeCapabilities(): Promise<{
  webgpuSupported: boolean;
  webgl2Supported: boolean;
  isSoftwareGl: boolean;
}> {
  let webgpuSupported = false;
  try {
    const nav = navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown | null> } };
    if (nav.gpu) {
      const adapter = await nav.gpu.requestAdapter();
      webgpuSupported = Boolean(adapter);
    }
  } catch {
    webgpuSupported = false;
  }

  let webgl2Supported = false;
  let isSoftwareGl = false;
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (gl) {
      webgl2Supported = true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param) || '');
      isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    } else {
      isSoftwareGl = true;
    }
  } catch {
    isSoftwareGl = true;
  }

  return { webgpuSupported, webgl2Supported, isSoftwareGl };
}

export class OceanSceneController {
  private container: HTMLElement;
  private onTelemetry: (t: DiveTelemetry) => void;
  private onCapabilities: (c: EngineCapabilities) => void;
  private onContextError: (msg: string | null) => void;

  private computeMode: ComputeMode = 'cpu';
  private quality: QualityPreset = 'high';
  private params: OceanParams;
  private activePreset: CameraPreset = 'scuba';

  private isSoftwareGl = false;
  private webgpuSupported = false;
  private webgl2Supported = true;

  private renderer: RendererAdapter | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private envRT: THREE.WebGLRenderTarget | null = null;

  private sunLight: THREE.DirectionalLight | null = null;
  private hemiLight: THREE.HemisphereLight | null = null;
  private diveTorch: THREE.SpotLight | null = null;
  private diveTorchTarget: THREE.Object3D | null = null;
  private fog: THREE.FogExp2 | null = null;

  private waterEngine = new CpuWaterEngine();
  private audio = new UnderwaterAudioEngine();
  private materials: OceanMaterialSet | null = null;
  private ecosystem: EcosystemHandle | null = null;
  private landmarks: MaldivesLandmarksHandle | null = null;
  private diveBoat: DiveBoatHandle | null = null;
  private wildlifeDynamics: WildlifeDynamics = {
    currentSurge: 1.0,
    diverCalmness: 0.9,
    activityLevel: 1.0,
    cleaningStationX: CLEANING_STATION_POS.x,
    cleaningStationZ: CLEANING_STATION_POS.z,
  };
  private boatControlScratch: BoatControlInput = { throttle: 0, steer: 0 };
  private boatCamAzimuth = 0.34;
  private targetBoatCamAzimuth = 0.34;
  private boatCamElevation = 0.34;
  private targetBoatCamElevation = 0.34;
  private boatCamRadius = 14.5;
  private targetBoatCamRadius = 14.5;

  // Ocean surface geometry & CPU vertex buffers
  private oceanGeo: THREE.PlaneGeometry | null = null;
  private oceanBasePos: Float32Array | null = null;
  private oceanFoamArr: Float32Array | null = null;
  private seabedGeo: THREE.PlaneGeometry | null = null;
  private sandTextures: { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } | null = null;

  // Diver & camera kinematics
  private diverPos = new THREE.Vector3(0.8, -4.4, 10.5);
  private diverVel = new THREE.Vector3();
  private yaw = 0.04; // looking toward -Z reef & coral arch
  private pitch = 0.08; // slightly looking up at Snell's window + manta rays
  private targetYaw = 0.04;
  private targetPitch = 0.08;

  // Smooth camera preset transition state
  private transitionActive = false;
  private transitionGoalPos = new THREE.Vector3();
  private transitionGoalYaw = 0;
  private transitionGoalPitch = 0;

  // Orbit mode state for 'surface' preset
  private orbitTarget = new THREE.Vector3(0, -1.5, -2);
  private orbitRadius = 18;
  private orbitTheta = 0.42;
  private orbitPhi = 1.18;
  private targetOrbitTheta = 0.42;
  private targetOrbitPhi = 1.18;
  private targetOrbitRadius = 18;

  // Target-lock tracking state (from HUD Observation Log / 觀測日誌)
  private lockedTargetId: string | null = null;
  private lockedTargetName: string | null = null;
  private lockAzimuth = 0.58;
  private targetLockAzimuth = 0.58;
  private lockElevation = 0.22;
  private targetLockElevation = 0.22;
  private lockZoomScale = 1.0;
  private targetLockZoomScale = 1.0;

  // Input state
  private keys = new Set<string>();
  private isDragging = false;
  private isDrawingRipple = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  // Scuba simulation state
  private tankBar = 200;
  private elapsed = 0;
  private lastFrameMs = performance.now();
  private smoothedFps = 60;
  private smoothedFrameMs = 16.6;
  private telemetryAccum = 0;
  private wakeAccum = 0;
  private frameId = 0;
  private disposed = false;
  private initSerial = 0;
  private shaderParamsScratch: OceanParams;

  constructor(
    container: HTMLElement,
    initialParams: OceanParams,
    onTelemetry: (t: DiveTelemetry) => void,
    onCapabilities: (c: EngineCapabilities) => void,
    onContextError: (msg: string | null) => void
  ) {
    this.container = container;
    this.params = { ...initialParams };
    this.shaderParamsScratch = { ...initialParams };
    this.onTelemetry = onTelemetry;
    this.onCapabilities = onCapabilities;
    this.onContextError = onContextError;

    this.bindEvents();
  }

  async initialize(preferredMode?: ComputeMode): Promise<ComputeMode> {
    const caps = await probeCapabilities();
    this.webgpuSupported = caps.webgpuSupported;
    this.webgl2Supported = caps.webgl2Supported;
    this.isSoftwareGl = caps.isSoftwareGl;

    if (!caps.webgpuSupported && !caps.webgl2Supported) {
      this.onContextError('此瀏覽器未啟用 WebGPU 或 WebGL2 硬體圖形介面，請啟用硬體加速後重新載入。');
      return 'cpu';
    }

    // Default to WebGPU on native WebGPU hardware; otherwise start cleanly in CPU mode
    const chosen: ComputeMode =
      preferredMode ?? (caps.webgpuSupported && !caps.isSoftwareGl ? 'webgpu' : 'cpu');

    await this.rebuildEngine(chosen, this.quality);
    return this.computeMode;
  }

  async setComputeMode(mode: ComputeMode): Promise<void> {
    if (mode === this.computeMode && this.renderer) return;
    await this.rebuildEngine(mode, this.quality);
  }

  async setQuality(quality: QualityPreset): Promise<void> {
    if (quality === this.quality && this.renderer) return;
    this.quality = quality;
    await this.rebuildEngine(this.computeMode, quality);
  }

  updateParams(next: OceanParams): void {
    const prevAudio = this.params.audioEnabled;
    this.params = { ...next };
    if (prevAudio !== next.audioEnabled) {
      this.audio.setEnabled(next.audioEnabled);
    }
    if (this.diveTorch) {
      this.diveTorch.intensity = next.diveTorchOn ? 42 : 0;
    }
  }

  setCameraPreset(preset: CameraPreset): void {
    this.activePreset = preset;
    this.lockedTargetId = null;
    this.lockedTargetName = null;

    if (preset === 'scuba') {
      // Shallow coral garden dive view looking through corals toward arch, mantas, and Snell's window
      this.transitionGoalPos.set(0.8, -4.4, 10.5);
      this.transitionGoalYaw = 0.04;
      this.transitionGoalPitch = 0.08;
      this.transitionActive = true;
    } else if (preset === 'boat') {
      // Third-person chase-orbit helm view on the interactive Maldives Dive Dhoni!
      this.targetBoatCamAzimuth = 0.34;
      this.targetBoatCamElevation = 0.34;
      this.targetBoatCamRadius = 14.5;
      this.transitionActive = false;
    } else if (preset === 'surface') {
      // Crisp above-water panoramic view to inspect multi-cascade waves & draw interactive ripples
      this.orbitTarget.set(0, -0.5, -2);
      this.targetOrbitRadius = 23;
      this.targetOrbitTheta = 0.45;
      this.targetOrbitPhi = 1.14;
      this.transitionActive = false;
    } else if (preset === 'reef') {
      // Low scenic glide right through the colorful coral reef garden & limestone arch
      this.transitionGoalPos.set(-1.8, -6.2, -2.5);
      this.transitionGoalYaw = 0.08;
      this.transitionGoalPitch = 0.02;
      this.transitionActive = true;
    } else if (preset === 'wreck') {
      // Dramatic dive down to the deep canyon sunken research vessel (auto-suggests dive torch!)
      this.transitionGoalPos.set(-3.2, -13.6, -21.5);
      this.transitionGoalYaw = -0.68;
      this.transitionGoalPitch = -0.14;
      this.transitionActive = true;
    } else if (preset === 'overwater') {
      // Sunlit shallow turquoise lagoon gazing up through wooden stilts at the Maldives Overwater Bungalow
      this.transitionGoalPos.set(14.2, -2.1, 23.6);
      this.transitionGoalYaw = -0.72;
      this.transitionGoalPitch = 0.24;
      this.transitionActive = true;
    } else if (preset === 'cleaning') {
      // Hanifaru Manta Cleaning Station Coral Bommie with orbiting cleaner wrasse & hovering manta rays
      this.transitionGoalPos.set(7.8, -4.5, 2.2);
      this.transitionGoalYaw = -0.785;
      this.transitionGoalPitch = 0.03;
      this.transitionActive = true;
    } else if (preset === 'bluehole') {
      // Swim-through viewpoint entering the Maldives Blue Hole Cavern & vertical skylight sunbeam
      this.transitionGoalPos.set(-13.0, -8.5, -8.5);
      this.transitionGoalYaw = 0.82;
      this.transitionGoalPitch = -0.1;
      this.transitionActive = true;
    } else if (preset === 'dropoff') {
      // Dramatic Rasdhoo Deep Blue Drop-Off Wall draped in giant gorgonian sea fans
      this.transitionGoalPos.set(-6.8, -11.2, -21.8);
      this.transitionGoalYaw = 0.66;
      this.transitionGoalPitch = -0.07;
      this.transitionActive = true;
    } else if (preset === 'manta') {
      // Live dynamic chase camera gliding alongside the Maldives Reef Manta Ray
      this.lockedTargetId = 'manta';
      this.lockedTargetName = '珊瑚礁鬼蝠魟 Mobula alfredi';
      this.targetLockAzimuth = 0.58;
      this.targetLockElevation = 0.22;
      this.targetLockZoomScale = 1.0;
      this.transitionActive = false;
    }
  }

  lockTarget(targetId: string | null): void {
    if (!targetId || targetId === this.lockedTargetId) {
      this.releaseTargetLock();
      return;
    }
    this.lockedTargetId = targetId;
    this.transitionActive = false;
    if (this.activePreset === 'surface' || this.activePreset === 'boat') {
      this.activePreset = 'scuba';
    }
    this.targetLockAzimuth = 0.58;
    this.targetLockElevation = 0.22;
    this.targetLockZoomScale = 1.0;
    if (this.ecosystem) {
      const info = this.ecosystem.getTargetPose(targetId, _targetLook, _forward);
      this.lockedTargetName = info ? info.label : null;
    }
  }

  triggerBoatSplash(): void {
    if (!this.diveBoat) return;
    this.diveBoat.triggerBowSplash(this.waterEngine);
    this.audio.playSurfaceSplash();
  }

  diveFromBoat(): void {
    if (!this.diveBoat) return;
    this.lockedTargetId = null;
    this.lockedTargetName = null;
    this.activePreset = 'scuba';

    this.diveBoat.getDiveDropPose(_targetPos, _forward);
    const minFloor = getSeabedHeight(_targetPos.x, _targetPos.z) + 1.5;
    _targetPos.y = Math.max(minFloor, _targetPos.y);

    // Big splash into the heightfield right where the diver enters off the stern platform!
    this.waterEngine.injectDisplacement(_targetPos.x, _targetPos.z, 3.2, -1.25);
    this.audio.playSurfaceSplash();
    if (this.ecosystem) {
      this.ecosystem.spawnDiverBubbles(_targetPos, _forward);
    }

    this.diverPos.copy(_targetPos);
    this.diverVel.set(0, -1.2, 0);
    this.yaw = Math.atan2(-_forward.x, -_forward.z);
    this.pitch = -0.18;
    this.targetYaw = this.yaw;
    this.targetPitch = this.pitch;
    this.transitionActive = false;
  }

  private releaseTargetLock(): void {
    if (!this.lockedTargetId) return;
    this.lockedTargetId = null;
    this.lockedTargetName = null;
    // Sync free-swim yaw/pitch from current camera look direction for zero-snap release
    if (this.camera) {
      this.camera.getWorldDirection(_forward);
      this.yaw = Math.atan2(-_forward.x, -_forward.z);
      this.pitch = Math.asin(THREE.MathUtils.clamp(_forward.y, -0.95, 0.95));
      this.targetYaw = this.yaw;
      this.targetPitch = this.pitch;
      this.diverPos.copy(this.camera.position);
    }
    if (this.activePreset === 'manta') {
      this.activePreset = 'scuba';
    }
  }

  dropRipple(): void {
    let rx = 0;
    let rz = 0;
    if (this.activePreset === 'boat' && this.diveBoat) {
      this.triggerBoatSplash();
      return;
    }
    if (this.camera) {
      this.camera.getWorldDirection(_forward);
      if (this.activePreset === 'surface') {
        rx = this.orbitTarget.x + (Math.random() - 0.5) * 8;
        rz = this.orbitTarget.z + (Math.random() - 0.5) * 8;
      } else {
        rx = this.camera.position.x + _forward.x * 8;
        rz = this.camera.position.z + _forward.z * 8;
      }
    }
    this.waterEngine.injectRipple(rx, rz, 4.2, 1.1);
    this.audio.playSurfaceSplash();
  }

  private async rebuildEngine(mode: ComputeMode, quality: QualityPreset): Promise<void> {
    const serial = ++this.initSerial;
    this.stopLoop();
    this.teardownScene();

    this.computeMode = mode;
    this.quality = quality;

    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);

    const dprCap =
      this.isSoftwareGl ? 1 : quality === 'high' ? 2 : quality === 'medium' ? 1.5 : 1;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, dprCap);

    let adapter: RendererAdapter;
    let activeBackendLabel = '';
    let solverLabel = '';

    if (mode === 'webgpu') {
      try {
        const wgpu = new THREE_WEBGPU.WebGPURenderer({
          antialias: !this.isSoftwareGl,
          powerPreference: 'high-performance',
        });
        wgpu.setPixelRatio(pixelRatio);
        wgpu.setSize(width, height);
        wgpu.toneMapping = THREE.ACESFilmicToneMapping;
        wgpu.toneMappingExposure = 1.08;
        wgpu.outputColorSpace = THREE.SRGBColorSpace;
        await wgpu.init();

        if (serial !== this.initSerial || this.disposed) {
          wgpu.dispose();
          return;
        }

        const isNativeWebGPU = Boolean(
          (wgpu as unknown as { backend?: { isWebGPUBackend?: boolean } }).backend?.isWebGPUBackend
        );

        activeBackendLabel = isNativeWebGPU
          ? 'WebGPU 原生加速'
          : 'WebGPU 節點 (WebGL2 後端)';
        solverLabel = 'GPU TSL 6階波浪 + 焦散著色器';

        adapter = {
          domElement: wgpu.domElement,
          render: (sc, cam) => wgpu.render(sc, cam),
          setSize: (w, h) => wgpu.setSize(w, h),
          setPixelRatio: (r) => wgpu.setPixelRatio(r),
          getMaxAnisotropy: () => 8,
          getWebGLContext: () => null,
          getWebGLRenderer: () => null,
          dispose: () => wgpu.dispose(),
          isWebGPUActive: isNativeWebGPU,
        };
      } catch {
        // Graceful fallback to CPU + WebGL2 if WebGPURenderer fails in a constrained environment
        this.computeMode = 'cpu';
        adapter = this.createWebGlAdapter(width, height, pixelRatio);
        activeBackendLabel = this.isSoftwareGl ? 'CPU 軟體運算 (WebGL2)' : 'CPU 物理引擎 + WebGL2';
        solverLabel = 'CPU 2D 波動方程 + CPU 光線折射焦散';
      }
    } else {
      adapter = this.createWebGlAdapter(width, height, pixelRatio);
      activeBackendLabel = this.isSoftwareGl ? 'CPU 軟體運算 (WebGL2)' : 'CPU 物理引擎 + WebGL2';
      solverLabel = 'CPU 2D 波動方程 + CPU 光線折射焦散';
    }

    if (serial !== this.initSerial || this.disposed) {
      adapter.dispose();
      return;
    }

    this.renderer = adapter;
    this.container.innerHTML = '';
    adapter.domElement.style.display = 'block';
    adapter.domElement.style.width = '100%';
    adapter.domElement.style.height = '100%';
    adapter.domElement.style.cursor = 'grab';
    this.container.appendChild(adapter.domElement);

    // Attach WebGL context loss/restore listeners for resilience
    adapter.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);
    adapter.domElement.addEventListener('webglcontextrestored', this.handleContextRestored, false);

    this.buildScene(width, height, adapter);

    this.onCapabilities({
      webgpuSupported: this.webgpuSupported,
      webgl2Supported: this.webgl2Supported,
      isSoftwareGl: this.isSoftwareGl,
      activeBackendLabel,
      solverLabel,
    });
    this.onContextError(null);

    // Seed initial gentle water ripple right in the center so caustics shimmer immediately
    this.waterEngine.injectRipple(0, -4, 5.5, 0.75);

    this.lastFrameMs = performance.now();
    this.startLoop();
  }

  private createWebGlAdapter(width: number, height: number, pixelRatio: number): RendererAdapter {
    const glRenderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    glRenderer.setPixelRatio(pixelRatio);
    glRenderer.setSize(width, height);
    glRenderer.outputColorSpace = THREE.SRGBColorSpace;
    glRenderer.toneMapping = THREE.ACESFilmicToneMapping;
    glRenderer.toneMappingExposure = 1.08;
    glRenderer.shadowMap.enabled = !this.isSoftwareGl && this.quality !== 'eco';
    glRenderer.shadowMap.type = THREE.PCFSoftShadowMap;

    return {
      domElement: glRenderer.domElement,
      render: (sc, cam) => glRenderer.render(sc, cam),
      setSize: (w, h) => glRenderer.setSize(w, h),
      setPixelRatio: (r) => glRenderer.setPixelRatio(r),
      getMaxAnisotropy: () => glRenderer.capabilities.getMaxAnisotropy(),
      getWebGLContext: () => glRenderer.getContext() as WebGL2RenderingContext,
      getWebGLRenderer: () => glRenderer,
      dispose: () => glRenderer.dispose(),
      isWebGPUActive: false,
    };
  }

  private buildScene(width: number, height: number, adapter: RendererAdapter): void {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x094d66);
    const fog = new THREE.FogExp2(0x094d66, 0.028);
    scene.fog = fog;
    this.scene = scene;
    this.fog = fog;

    const camera = new THREE.PerspectiveCamera(62, width / height, 0.15, 320);
    camera.position.copy(this.diverPos);
    this.camera = camera;

    // Studio PBR environment reflections via RoomEnvironment + PMREMGenerator on every device
    const glRef = adapter.getWebGLRenderer();
    if (glRef) {
      const envScene = new RoomEnvironment();
      const pmrem = new THREE.PMREMGenerator(glRef);
      const rt = pmrem.fromScene(envScene, 0.04);
      scene.environment = rt.texture;
      scene.environmentIntensity = 0.45;
      this.envRT = rt;
      pmrem.dispose();
      envScene.dispose();
    }

    // Create dedicated studio lighting rig: warm solar key light + cool ocean hemisphere fill + diver torch
    const hemi = new THREE.HemisphereLight(0x7be0f5, 0x0c2e40, 1.25);
    scene.add(hemi);
    this.hemiLight = hemi;

    const sun = new THREE.DirectionalLight(0xfff1d6, 2.35);
    sun.position.set(28, 52, -24);
    if (!this.isSoftwareGl && this.computeMode === 'cpu' && this.quality !== 'eco') {
      sun.castShadow = true;
      sun.shadow.mapSize.set(1024, 1024);
      sun.shadow.camera.left = -35;
      sun.shadow.camera.right = 35;
      sun.shadow.camera.top = 35;
      sun.shadow.camera.bottom = -35;
      sun.shadow.camera.near = 5;
      sun.shadow.camera.far = 130;
      sun.shadow.bias = -0.0005;
      sun.shadow.normalBias = 0.02;
    }
    scene.add(sun);
    this.sunLight = sun;

    // Subtle cool reef rim backlight for 3D depth separation
    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.55);
    rimLight.position.set(-24, 12, 32);
    scene.add(rimLight);

    // Diver underwater dive torch (SpotLight attached to camera)
    const torch = new THREE.SpotLight(0xffefc9, this.params.diveTorchOn ? 42 : 0, 38, Math.PI / 4.2, 0.55, 1.35);
    const torchTarget = new THREE.Object3D();
    scene.add(torch, torchTarget);
    torch.target = torchTarget;
    this.diveTorch = torch;
    this.diveTorchTarget = torchTarget;

    // Procedural sand textures + dual-engine materials
    const maxAniso = adapter.getMaxAnisotropy();
    const sandTex = createSandTextures(maxAniso);
    this.sandTextures = sandTex;

    const mats = createOceanMaterialSet(
      this.computeMode,
      sandTex.map,
      sandTex.bumpMap,
      this.waterEngine.rippleTexture,
      this.waterEngine.causticsTexture,
      this.waterEngine.interactiveSpan
    );
    this.materials = mats;

    // 1. Sky Dome
    const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(210, 24, 16), mats.skyMaterial);
    scene.add(skyMesh);

    // 2. Bathymetric Seabed Terrain (180m x 180m continuous seafloor extending into horizon fog)
    const seabedSegs = this.quality === 'eco' ? 76 : 112;
    const seabedGeo = new THREE.PlaneGeometry(180, 180, seabedSegs, seabedSegs);
    seabedGeo.rotateX(-Math.PI / 2);
    const sbPos = seabedGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < sbPos.count; i++) {
      const x = sbPos.getX(i);
      const z = sbPos.getZ(i);
      sbPos.setY(i, getSeabedHeight(x, z));
    }
    seabedGeo.computeVertexNormals();
    this.seabedGeo = seabedGeo;

    const seabedMesh = new THREE.Mesh(seabedGeo, mats.seabedMaterial);
    seabedMesh.receiveShadow = true;
    scene.add(seabedMesh);

    // 3. Dynamic Ocean Water Surface (Y = 0)
    const oceanSegs =
      this.computeMode === 'webgpu'
        ? this.quality === 'high'
          ? 128
          : 92
        : this.quality === 'high'
          ? 76
          : this.quality === 'medium'
            ? 60
            : 46;
    const oceanGeo = new THREE.PlaneGeometry(176, 176, oceanSegs, oceanSegs);
    oceanGeo.rotateX(-Math.PI / 2);

    // Store untouched base grid & foam buffer for CPU Gerstner solver
    const baseCopy = new Float32Array((oceanGeo.attributes.position.array as Float32Array).length);
    baseCopy.set(oceanGeo.attributes.position.array as Float32Array);
    this.oceanBasePos = baseCopy;

    const foamArr = new Float32Array(oceanGeo.attributes.position.count);
    oceanGeo.setAttribute('aFoam', new THREE.BufferAttribute(foamArr, 1));
    this.oceanFoamArr = foamArr;
    this.oceanGeo = oceanGeo;

    const oceanMesh = new THREE.Mesh(oceanGeo, mats.oceanMaterial);
    oceanMesh.renderOrder = 2;
    scene.add(oceanMesh);

    // 4. Rich Procedural Marine Ecosystem
    const eco = buildMarineEcosystem(maxAniso, mats.godRayMaterial, this.quality);
    scene.add(eco.root);
    this.ecosystem = eco;

    // 5. Iconic Maldives Dive Landmarks (Overwater Villa, Cleaning Station, Blue Hole, Rasdhoo Drop-Off)
    const landmarks = buildMaldivesLandmarks(maxAniso, mats.godRayMaterial);
    scene.add(landmarks.group);
    this.landmarks = landmarks;

    // 6. Controllable Buoyant Maldives Dive Dhoni (two-way PDE water wake interaction!)
    const boat = buildMaldivesDiveBoat(maxAniso);
    scene.add(boat.group);
    this.diveBoat = boat;
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed || !this.renderer || !this.scene || !this.camera) return;

      const now = performance.now();
      const rawDt = Math.max(0.001, (now - this.lastFrameMs) / 1000);
      this.lastFrameMs = now;
      const dt = Math.min(rawDt, 0.06);
      this.elapsed += dt;

      // Exponentially smoothed FPS & frame time telemetry
      this.smoothedFrameMs = THREE.MathUtils.lerp(this.smoothedFrameMs, rawDt * 1000, 0.08);
      this.smoothedFps = THREE.MathUtils.lerp(this.smoothedFps, 1 / rawDt, 0.08);

      this.stepSimulation(dt);
      this.renderer.render(this.scene, this.camera);

      // Software WebGL fence pacing (per Three.js skill: never starve main thread!)
      if (this.isSoftwareGl && this.computeMode === 'cpu') {
        this.afterSoftwareDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    this.frameId = requestAnimationFrame(tick);
  }

  private afterSoftwareDraw(cb: () => void): void {
    const gl = this.renderer?.getWebGLContext();
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (status === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private stepSimulation(dt: number): void {
    if (!this.camera || !this.scene || !this.fog || !this.materials || !this.ecosystem) return;

    // 1. Resolve effective Maldives time of day (live user clock OR manual time override)
    let effectiveHours = this.params.timeOfDayHours;
    let effectiveSunElev = this.params.sunElevation;
    if (this.params.useLocalTime) {
      const nowDate = new Date();
      effectiveHours =
        nowDate.getHours() + nowDate.getMinutes() / 60 + nowDate.getSeconds() / 3600;
      effectiveSunElev = getSunElevationFromHour(effectiveHours);
    }
    const timePhase = getTimePhase(effectiveHours);
    const isNight = timePhase === 'night';
    const isDawnOrDusk = timePhase === 'dawn' || timePhase === 'dusk';
    const isDry = this.params.season === 'northeast_dry';

    // Equatorial sun arc: rises east (~06:00) -> zenith (~12:00) -> sets west (~18:30)
    const elevRad = THREE.MathUtils.degToRad(effectiveSunElev);
    const sunArc = THREE.MathUtils.clamp((effectiveHours - 6) / 12, 0, 1);
    const azimRad = isNight ? 0.48 : THREE.MathUtils.lerp(-1.15, 1.15, sunArc);
    _sunDir.set(
      Math.cos(elevRad) * Math.sin(azimRad),
      Math.sin(elevRad),
      -Math.cos(elevRad) * Math.cos(azimRad)
    ).normalize();

    if (this.sunLight) {
      this.sunLight.position.copy(_sunDir).multiplyScalar(70);
      if (isNight) {
        // Silvery Indian Ocean moonlight over the atoll
        this.sunLight.color.setRGB(0.46, 0.64, 0.92);
        this.sunLight.intensity = 0.42;
      } else {
        const sunsetFactor = isDawnOrDusk
          ? Math.max(0.55, THREE.MathUtils.smoothstep(0.46 - _sunDir.y, 0, 0.34))
          : THREE.MathUtils.smoothstep(0.42 - _sunDir.y, 0, 0.3);
        this.sunLight.color.setRGB(1.0, 0.94 - sunsetFactor * 0.24, 0.85 - sunsetFactor * 0.4);
        this.sunLight.intensity = 1.12 + _sunDir.y * 1.65;
      }
    }

    // 2. Step Interactive Maldives Dive Boat BEFORE PDE heightfield so bow waves & Kelvin wakes propagate immediately!
    if (this.diveBoat) {
      const pilotingBoat = this.activePreset === 'boat' && !this.lockedTargetId;
      let throttle = 0;
      let steer = 0;
      if (pilotingBoat) {
        if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) throttle += 1;
        if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) throttle -= 1;
        if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) steer += 1;
        if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) steer -= 1;
      }
      this.boatControlScratch.throttle = throttle;
      this.boatControlScratch.steer = steer;
      this.diveBoat.update(
        dt,
        this.elapsed,
        this.params.waveStrength,
        this.waterEngine,
        this.boatControlScratch,
        timePhase
      );
    }

    // 3. Step interactive 2D wave PDE heightfield (shared by both WebGPU ripple texture & CPU mesh!)
    this.waterEngine.stepHeightfield(dt);

    // 3. In CPU mode, solve 6-cascade Gerstner ocean vertices & ray-refracted caustics on CPU!
    if (
      this.computeMode === 'cpu' &&
      this.oceanGeo &&
      this.oceanBasePos &&
      this.oceanFoamArr
    ) {
      this.waterEngine.updateCpuOceanMesh(
        this.oceanGeo,
        this.oceanBasePos,
        this.oceanFoamArr,
        this.elapsed,
        this.params.waveStrength
      );
      this.waterEngine.updateCpuCaustics(this.elapsed, this.params.waveStrength, _sunDir);
    }

    // 4. Finely modulate stochastic wildlife dynamics (ocean surge pulse, diver calmness & user activity level)
    const surgeOsc =
      Math.sin(this.elapsed * 0.14) * 0.16 + Math.sin(this.elapsed * 0.37 + 1.4) * 0.08;
    const seasonSurgeBias = isDry ? 0.1 : -0.02;
    const targetSurge = THREE.MathUtils.clamp(
      0.88 + this.params.waveStrength * 0.24 + seasonSurgeBias + surgeOsc,
      0.68,
      1.45
    );
    const diverSpeed = this.diverVel.length();
    const targetCalmness = THREE.MathUtils.clamp(1.0 - diverSpeed / 5.2, 0.12, 1.0);
    const dynDamp = 1 - Math.exp(-1.8 * dt);
    this.wildlifeDynamics.currentSurge +=
      (targetSurge - this.wildlifeDynamics.currentSurge) * dynDamp;
    this.wildlifeDynamics.diverCalmness +=
      (targetCalmness - this.wildlifeDynamics.diverCalmness) * dynDamp;
    this.wildlifeDynamics.activityLevel = this.params.wildlifeActivity;
    this.wildlifeDynamics.cleaningStationX = CLEANING_STATION_POS.x;
    this.wildlifeDynamics.cleaningStationZ = CLEANING_STATION_POS.z;

    // Update Maldives Landmarks (cleaner wrasse at cleaning station + villa lanterns at dusk/night)
    this.landmarks?.update(dt, this.elapsed, timePhase);

    // 5. Update Maldives Marine Ecosystem FIRST so target tracking has zero 1-frame lag and instant season/time visibility!
    const nearbySpecies = this.ecosystem.update(
      dt,
      this.elapsed,
      this.camera.position,
      _sunDir,
      this.params.season,
      timePhase,
      this.wildlifeDynamics
    );

    // 6. Update Camera / Diver Kinematics with silky exponential damping
    this.updateCameraKinematics(dt);

    // 6. Determine underwater state against actual undulating wave surface
    const waveSurfaceY = this.waterEngine.sampleOceanHeight(
      this.camera.position.x,
      this.camera.position.z,
      this.elapsed,
      this.params.waveStrength
    );
    const isUnderwater = this.camera.position.y <= waveSurfaceY;
    const depthMeters = Math.max(0, waveSurfaceY - this.camera.position.y);

    // Kick up surface wake ripples when swimming right near the ocean surface!
    if (Math.abs(this.camera.position.y - waveSurfaceY) < 2.2 && this.diverVel.lengthSq() > 0.4) {
      this.wakeAccum += dt;
      if (this.wakeAccum > 0.14) {
        this.wakeAccum = 0;
        this.waterEngine.injectRipple(this.camera.position.x, this.camera.position.z, 2.4, 0.42);
      }
    }

    // 7. Beer-Lambert Depth Fog & Maldives Seasonal / Night-Dive Lighting Atmosphere
    if (isUnderwater) {
      const depthNorm = THREE.MathUtils.clamp(depthMeters / 22, 0, 1);
      if (isNight) {
        _fogColor.copy(_underNightShallowCol).lerp(_underNightDeepCol, depthNorm);
      } else {
        const shallowBase = isDry ? _underDryShallowCol : _underMonsoonShallowCol;
        if (depthNorm < 0.45) {
          _fogColor.copy(shallowBase).lerp(_underMidCol, depthNorm / 0.45);
        } else {
          _fogColor.copy(_underMidCol).lerp(_underDeepCol, (depthNorm - 0.45) / 0.55);
        }
        const sunBright = 0.52 + _sunDir.y * 0.58;
        _fogColor.multiplyScalar(sunBright);
        if (isDawnOrDusk) {
          _fogColor.r = Math.min(1, _fogColor.r * 1.18 + 0.02);
          _fogColor.g = Math.min(1, _fogColor.g * 0.96);
        }
      }

      this.fog.color.copy(_fogColor);
      const baseDensity = THREE.MathUtils.lerp(0.054, 0.018, this.params.waterClarity);
      this.fog.density = baseDensity * (1 + depthNorm * 0.42) * (isNight ? 1.32 : 1.0);
      this.scene.background = _fogColor;

      if (this.hemiLight) {
        if (isNight) {
          this.hemiLight.color.setHex(0x1f456e);
          this.hemiLight.groundColor.setHex(0x040d18);
          this.hemiLight.intensity = 0.28;
        } else {
          this.hemiLight.color.setHex(isDry ? 0x5cd2f0 : 0x50cbb8);
          this.hemiLight.groundColor.setHex(0x0a293a);
          const sunBright = 0.52 + _sunDir.y * 0.58;
          this.hemiLight.intensity = Math.max(0.45, 1.38 * Math.exp(-depthMeters * 0.045) * sunBright);
        }
      }
    } else {
      if (isNight) {
        _aboveHorizonCol.setRGB(0.03, 0.08, 0.16);
      } else {
        const sunsetFactor = isDawnOrDusk
          ? Math.max(0.62, THREE.MathUtils.smoothstep(0.48 - _sunDir.y, 0, 0.34))
          : THREE.MathUtils.smoothstep(0.45 - _sunDir.y, 0, 0.32);
        _aboveHorizonCol.setRGB(
          THREE.MathUtils.lerp(0.58, 0.96, sunsetFactor),
          THREE.MathUtils.lerp(0.86, 0.67, sunsetFactor),
          THREE.MathUtils.lerp(0.95, 0.48, sunsetFactor)
        );
      }
      this.fog.color.copy(_aboveHorizonCol);
      this.fog.density = isNight ? 0.009 : 0.0052;
      this.scene.background = _aboveHorizonCol;

      if (this.hemiLight) {
        this.hemiLight.color.setHex(isNight ? 0x2c4b75 : 0x9be2ff);
        this.hemiLight.groundColor.setHex(isNight ? 0x061424 : 0x164a66);
        this.hemiLight.intensity = isNight ? 0.32 : 1.18;
      }
    }

    // 8. Keep Dive Torch aligned smoothly with diver's view (boosted beam during night dives!)
    if (this.diveTorch && this.diveTorchTarget) {
      this.camera.getWorldDirection(_forward);
      this.diveTorch.position.copy(this.camera.position).addScaledVector(_forward, 0.35);
      this.diveTorchTarget.position.copy(this.camera.position).addScaledVector(_forward, 18);
      this.diveTorch.distance = isNight ? 48 : 38;
      this.diveTorch.intensity = this.params.diveTorchOn && isUnderwater ? (isNight ? 66 : 46) : 0;
    }

    // 9. Update Ocean & Seabed Shader Uniforms (with live clock sun elevation & subtle night caustics)
    this.shaderParamsScratch.waveStrength = this.params.waveStrength;
    this.shaderParamsScratch.sunElevation = effectiveSunElev;
    this.shaderParamsScratch.waterClarity = this.params.waterClarity;
    this.shaderParamsScratch.causticsIntensity = isNight
      ? this.params.causticsIntensity * 0.22
      : isDawnOrDusk
        ? this.params.causticsIntensity * 0.72
        : this.params.causticsIntensity;
    this.shaderParamsScratch.diveTorchOn = this.params.diveTorchOn;
    this.shaderParamsScratch.audioEnabled = this.params.audioEnabled;
    this.shaderParamsScratch.season = this.params.season;
    this.shaderParamsScratch.useLocalTime = this.params.useLocalTime;
    this.shaderParamsScratch.timeOfDayHours = effectiveHours;

    this.materials.updateUniforms(
      this.elapsed,
      this.shaderParamsScratch,
      _sunDir,
      isUnderwater,
      depthMeters
    );

    // 10. Scuba Regulator Breath Audio & Synchronized Exhale Bubble Burst
    const exhaleNow = this.audio.update(dt, depthMeters, isUnderwater);
    if (exhaleNow && isUnderwater) {
      this.camera.getWorldDirection(_forward);
      this.ecosystem.spawnDiverBubbles(this.camera.position, _forward);
    }

    // 11. Realistic Air Tank Consumption (Boyle's law pressure scaling) & Surface Refill
    const pressureAta = 1 + depthMeters / 10;
    if (isUnderwater) {
      this.tankBar = Math.max(25, this.tankBar - 0.045 * pressureAta * dt);
    } else {
      this.tankBar = Math.min(200, this.tankBar + 12 * dt);
    }

    // 12. Emit throttled UI dive computer telemetry (~8 Hz) so React never causes frame drops
    this.telemetryAccum += dt;
    if (this.telemetryAccum >= 0.12) {
      this.telemetryAccum = 0;
      this.camera.getWorldDirection(_forward);
      const heading = ((Math.atan2(_forward.x, -_forward.z) * 180) / Math.PI + 360) % 360;
      // Tropical Maldivian waters: ~28.8°C at surface, gentle thermocline at depth
      const waterTempC = Number((28.8 - Math.min(4.2, depthMeters * 0.16)).toFixed(1));

      const speciesLog = this.ecosystem.getSpeciesLog(this.camera.position);

      this.onTelemetry({
        depthMeters: Number(depthMeters.toFixed(1)),
        pressureAta: Number(pressureAta.toFixed(2)),
        tankBar: Math.round(this.tankBar),
        waterTempC,
        headingDeg: Math.round(heading),
        isUnderwater,
        fps: Math.max(1, Math.round(this.smoothedFps)),
        frameMs: Number(this.smoothedFrameMs.toFixed(1)),
        nearbySpecies,
        lockedTargetId: this.lockedTargetId,
        lockedTargetName: this.lockedTargetName,
        timePhase,
        formattedTime: formatHoursToClock(effectiveHours),
        boatSpeedKnots: this.diveBoat ? this.diveBoat.getSpeedKnots() : 0,
        boatHeadingDeg: this.diveBoat ? this.diveBoat.getHeadingDeg() : 0,
        speciesLog,
      });
    }
  }

  private updateCameraKinematics(dt: number): void {
    if (!this.camera || !this.ecosystem) return;
    const damp = 1 - Math.exp(-7.5 * dt);

    // Smooth target-lock tracking for any clicked marine creature in the Observation Log (觀測日誌)
    if (this.lockedTargetId) {
      const targetInfo = this.ecosystem.getTargetPose(this.lockedTargetId, _targetLook, _forward);
      if (targetInfo && targetInfo.activeNow) {
        this.lockedTargetName = targetInfo.label;

        // Release lock seamlessly if diver manually swims with WASD/Arrow keys
        if (
          this.keys.has('KeyW') ||
          this.keys.has('KeyA') ||
          this.keys.has('KeyS') ||
          this.keys.has('KeyD') ||
          this.keys.has('ArrowUp') ||
          this.keys.has('ArrowDown')
        ) {
          this.releaseTargetLock();
        } else {
          this.lockAzimuth += (this.targetLockAzimuth - this.lockAzimuth) * damp;
          this.lockElevation += (this.targetLockElevation - this.lockElevation) * damp;
          this.lockZoomScale += (this.targetLockZoomScale - this.lockZoomScale) * damp;

          // Compute orbital camera offset behind/around the tracked creature's live heading
          const headingAngle = Math.atan2(_forward.x, _forward.z);
          const worldAngle = headingAngle + Math.PI + this.lockAzimuth;
          const dist = targetInfo.radius * this.lockZoomScale;
          const horiz = dist * Math.cos(this.lockElevation);

          _targetPos.set(
            _targetLook.x + Math.sin(worldAngle) * horiz,
            _targetLook.y + Math.sin(this.lockElevation) * dist,
            _targetLook.z + Math.cos(worldAngle) * horiz
          );

          const floorY = getSeabedHeight(_targetPos.x, _targetPos.z) + 1.1;
          _targetPos.y = Math.max(floorY, Math.min(-0.6, _targetPos.y));

          const followDamp = 1 - Math.exp(-4.0 * dt);
          this.camera.position.lerp(_targetPos, followDamp);
          this.camera.lookAt(_targetLook);
          this.diverPos.copy(this.camera.position);
          return;
        }
      } else {
        this.releaseTargetLock();
      }
    }

    if (this.activePreset === 'boat' && this.diveBoat) {
      // Smooth chase-orbit camera around the buoyant Maldives Dive Dhoni
      this.boatCamAzimuth += (this.targetBoatCamAzimuth - this.boatCamAzimuth) * damp;
      this.boatCamElevation += (this.targetBoatCamElevation - this.boatCamElevation) * damp;
      this.boatCamRadius += (this.targetBoatCamRadius - this.boatCamRadius) * damp;

      this.diveBoat.getPosition(_targetLook);
      this.diveBoat.getForward(_forward);
      const boatHeadingAngle = Math.atan2(_forward.x, _forward.z);
      const camWorldAngle = boatHeadingAngle + Math.PI + this.boatCamAzimuth;
      const horiz = this.boatCamRadius * Math.cos(this.boatCamElevation);

      _targetPos.set(
        _targetLook.x + Math.sin(camWorldAngle) * horiz,
        Math.max(1.3, _targetLook.y + 1.2 + Math.sin(this.boatCamElevation) * this.boatCamRadius),
        _targetLook.z + Math.cos(camWorldAngle) * horiz
      );

      _targetLook.y += 1.05;
      const followDamp = 1 - Math.exp(-5.5 * dt);
      this.camera.position.lerp(_targetPos, followDamp);
      this.camera.lookAt(_targetLook);
      this.diverPos.copy(this.camera.position);
      return;
    }

    if (this.activePreset === 'surface') {
      // Smooth orbital camera above the ocean surface
      this.orbitTheta += (this.targetOrbitTheta - this.orbitTheta) * damp;
      this.orbitPhi += (this.targetOrbitPhi - this.orbitPhi) * damp;
      this.orbitRadius += (this.targetOrbitRadius - this.orbitRadius) * damp;

      const sinPhi = Math.sin(this.orbitPhi);
      _targetPos.set(
        this.orbitTarget.x + this.orbitRadius * sinPhi * Math.sin(this.orbitTheta),
        this.orbitTarget.y + this.orbitRadius * Math.cos(this.orbitPhi),
        this.orbitTarget.z + this.orbitRadius * sinPhi * Math.cos(this.orbitTheta)
      );
      this.camera.position.lerp(_targetPos, damp);
      this.camera.lookAt(this.orbitTarget);
      this.diverPos.copy(this.camera.position);
      return;
    }

    if (this.activePreset === 'manta') {
      // Cinematic smooth follow cam trailing the Giant Manta Ray
      const manta = this.ecosystem.mantaLead;
      _targetLook.copy(manta.position);
      manta.getWorldDirection(_forward);
      _targetPos
        .copy(manta.position)
        .addScaledVector(_forward, -5.8)
        .add(_mantaOffset);
      const floorY = getSeabedHeight(_targetPos.x, _targetPos.z) + 1.2;
      _targetPos.y = Math.max(floorY, Math.min(-0.8, _targetPos.y));

      const followDamp = 1 - Math.exp(-3.4 * dt);
      this.camera.position.lerp(_targetPos, followDamp);
      this.camera.lookAt(_targetLook);
      this.diverPos.copy(this.camera.position);
      return;
    }

    // Free-Swim First-Person Scuba Mode ('scuba' / 'reef' / 'wreck')
    if (this.transitionActive) {
      const trDamp = 1 - Math.exp(-4.2 * dt);
      this.diverPos.lerp(this.transitionGoalPos, trDamp);
      this.targetYaw = THREE.MathUtils.lerp(this.targetYaw, this.transitionGoalYaw, trDamp);
      this.targetPitch = THREE.MathUtils.lerp(this.targetPitch, this.transitionGoalPitch, trDamp);
      if (this.diverPos.distanceTo(this.transitionGoalPos) < 0.15) {
        this.transitionActive = false;
      }
    }

    // Smooth look damping
    this.yaw += (this.targetYaw - this.yaw) * damp;
    this.pitch += (this.targetPitch - this.pitch) * damp;

    // Build orientation quaternion from yaw & pitch
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;
    this.camera.rotation.z = 0;

    // Keyboard swim thrust with realistic fluid water drag
    _moveDir.set(0, 0, 0);
    this.camera.getWorldDirection(_forward);
    _right.crossVectors(_forward, _upVec).normalize();

    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) _moveDir.add(_forward);
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) _moveDir.sub(_forward);
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) _moveDir.add(_right);
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) _moveDir.sub(_right);
    if (this.keys.has('Space') || this.keys.has('KeyE')) _moveDir.y += 1;
    if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.keys.has('KeyQ') || this.keys.has('KeyC')) {
      _moveDir.y -= 1;
    }

    if (_moveDir.lengthSq() > 0.001) {
      this.transitionActive = false;
      _moveDir.normalize();
      const swimAccel = 16.5;
      this.diverVel.addScaledVector(_moveDir, swimAccel * dt);
    }

    // Subtle organic underwater buoyancy bobbing
    const bob = Math.sin(this.elapsed * 1.15) * 0.004;

    // Exponential water drag damping
    const drag = Math.exp(-3.8 * dt);
    this.diverVel.multiplyScalar(drag);
    this.diverPos.addScaledVector(this.diverVel, dt);
    this.diverPos.y += bob;

    // Keep within natural marine reserve bounds & strictly above seabed
    this.diverPos.x = THREE.MathUtils.clamp(this.diverPos.x, -52, 52);
    this.diverPos.z = THREE.MathUtils.clamp(this.diverPos.z, -52, 46);
    const minSeabedY = getSeabedHeight(this.diverPos.x, this.diverPos.z) + 1.15;
    this.diverPos.y = THREE.MathUtils.clamp(this.diverPos.y, minSeabedY, 16.0);

    this.camera.position.copy(this.diverPos);
  }

  private tryInjectPointerRipple(clientX: number, clientY: number, strength = 0.65): boolean {
    if (!this.camera || !this.renderer) return false;
    const rect = this.renderer.domElement.getBoundingClientRect();
    _ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_ndc, this.camera);
    _rayOrigin.copy(_raycaster.ray.origin);
    _rayDir.copy(_raycaster.ray.direction);

    const hit = _raycaster.ray.intersectPlane(_waterPlane, _hitPoint);
    if (hit && _hitPoint.length() < 48) {
      this.waterEngine.injectRipple(_hitPoint.x, _hitPoint.z, 3.0, strength);
      return true;
    }
    return false;
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    this.container.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    this.container.addEventListener('wheel', this.handleWheel, { passive: false });
  }

  private unbindEvents(): void {
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.container.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    this.container.removeEventListener('wheel', this.handleWheel);
  }

  private handleResize = (): void => {
    if (!this.renderer || !this.camera) return;
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (e.code === 'Space' && this.activePreset === 'boat' && !this.lockedTargetId && !e.repeat) {
      e.preventDefault();
      this.triggerBoatSplash();
      return;
    }
    this.keys.add(e.code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 && e.button !== 2) return;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.transitionActive = false;

    // Shift+drag OR right-click drag in 'surface'/'boat' view paints physical water ripples!
    if (
      e.shiftKey ||
      ((this.activePreset === 'surface' || this.activePreset === 'boat') && e.button === 2)
    ) {
      this.isDrawingRipple = true;
      if (this.tryInjectPointerRipple(e.clientX, e.clientY, 0.85)) {
        this.audio.playSurfaceSplash();
      }
      return;
    }

    this.isDragging = true;
    if (this.renderer) {
      this.renderer.domElement.style.cursor = 'grabbing';
    }
    // Also inject a gentle ripple if clicking directly on the ocean surface
    if (this.activePreset === 'surface' || this.activePreset === 'boat') {
      this.tryInjectPointerRipple(e.clientX, e.clientY, 0.55);
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.isDrawingRipple) {
      this.tryInjectPointerRipple(e.clientX, e.clientY, 0.48);
      return;
    }
    if (!this.isDragging) return;

    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    if (this.lockedTargetId) {
      this.targetLockAzimuth -= dx * 0.006;
      this.targetLockElevation = THREE.MathUtils.clamp(
        this.targetLockElevation + dy * 0.0045,
        -0.55,
        0.95
      );
    } else if (this.activePreset === 'boat') {
      this.targetBoatCamAzimuth -= dx * 0.006;
      this.targetBoatCamElevation = THREE.MathUtils.clamp(
        this.targetBoatCamElevation + dy * 0.0045,
        0.08,
        1.15
      );
    } else if (this.activePreset === 'surface') {
      this.targetOrbitTheta -= dx * 0.0055;
      this.targetOrbitPhi = THREE.MathUtils.clamp(this.targetOrbitPhi - dy * 0.005, 0.25, 1.46);
    } else if (this.activePreset !== 'manta') {
      this.targetYaw -= dx * 0.0042;
      this.targetPitch = THREE.MathUtils.clamp(this.targetPitch - dy * 0.0042, -1.32, 1.38);
    }
  };

  private handlePointerUp = (): void => {
    this.isDragging = false;
    this.isDrawingRipple = false;
    if (this.renderer) {
      this.renderer.domElement.style.cursor = 'grab';
    }
  };

  private handleWheel = (e: WheelEvent): void => {
    e.preventDefault();
    if (this.lockedTargetId) {
      this.targetLockZoomScale = THREE.MathUtils.clamp(
        this.targetLockZoomScale + e.deltaY * 0.0012,
        0.55,
        2.1
      );
    } else if (this.activePreset === 'boat') {
      this.targetBoatCamRadius = THREE.MathUtils.clamp(
        this.targetBoatCamRadius + e.deltaY * 0.015,
        7.5,
        32
      );
    } else if (this.activePreset === 'surface') {
      this.targetOrbitRadius = THREE.MathUtils.clamp(
        this.targetOrbitRadius + e.deltaY * 0.02,
        7,
        44
      );
    } else if (this.camera && this.activePreset !== 'manta') {
      // Gentle forward/backward swim nudge with scroll wheel
      this.transitionActive = false;
      this.camera.getWorldDirection(_forward);
      this.diverVel.addScaledVector(_forward, -Math.sign(e.deltaY) * 2.8);
    }
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.stopLoop();
    this.onContextError('圖形內容已中斷，正在嘗試自動恢復...');
  };

  private handleContextRestored = (): void => {
    this.onContextError(null);
    void this.rebuildEngine(this.computeMode, this.quality);
  };

  private stopLoop(): void {
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.frameId = 0;
  }

  private teardownScene(): void {
    if (this.renderer) {
      this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
      this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);
    }
    this.ecosystem?.dispose();
    this.ecosystem = null;
    this.landmarks?.dispose();
    this.landmarks = null;
    this.diveBoat?.dispose();
    this.diveBoat = null;
    this.materials?.dispose();
    this.materials = null;
    this.oceanGeo?.dispose();
    this.oceanGeo = null;
    this.seabedGeo?.dispose();
    this.seabedGeo = null;
    this.sandTextures?.map.dispose();
    this.sandTextures?.bumpMap.dispose();
    this.sandTextures = null;
    this.envRT?.dispose();
    this.envRT = null;
    this.renderer?.dispose();
    this.renderer = null;
    this.scene = null;
    this.camera = null;
  }

  dispose(): void {
    this.disposed = true;
    this.stopLoop();
    this.unbindEvents();
    this.teardownScene();
    this.waterEngine.dispose();
    this.audio.dispose();
  }
}
