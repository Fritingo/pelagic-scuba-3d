import { useCallback, useEffect, useRef, useState } from 'react';
import { OceanSceneController } from './simulation/OceanSceneController';
import { DiveHud } from './components/DiveHud';
import {
  DEFAULT_OCEAN_PARAMS,
  type CameraPreset,
  type ComputeMode,
  type DiveTelemetry,
  type EngineCapabilities,
  type OceanParams,
  type QualityPreset,
} from './types/simulation';

const INITIAL_TELEMETRY: DiveTelemetry = {
  depthMeters: 4.4,
  pressureAta: 1.44,
  tankBar: 200,
  waterTempC: 25.2,
  headingDeg: 0,
  isUnderwater: true,
  fps: 60,
  frameMs: 16.6,
  nearbySpecies: null,
  lockedTargetId: null,
  lockedTargetName: null,
  speciesLog: [],
};

const INITIAL_CAPABILITIES: EngineCapabilities = {
  webgpuSupported: false,
  webgl2Supported: true,
  isSoftwareGl: false,
  activeBackendLabel: '初始化圖形引擎...',
  solverLabel: '海洋物理模擬準備中',
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<OceanSceneController | null>(null);

  const [computeMode, setComputeMode] = useState<ComputeMode>('cpu');
  const [quality, setQuality] = useState<QualityPreset>('high');
  const [activePreset, setActivePreset] = useState<CameraPreset>('scuba');
  const [params, setParams] = useState<OceanParams>(DEFAULT_OCEAN_PARAMS);
  const [telemetry, setTelemetry] = useState<DiveTelemetry>(INITIAL_TELEMETRY);
  const [capabilities, setCapabilities] = useState<EngineCapabilities>(INITIAL_CAPABILITIES);
  const [initializing, setInitializing] = useState(true);
  const [switchingEngine, setSwitchingEngine] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [contextError, setContextError] = useState<string | null>(null);

  // Mount WebGPU / WebGL2 Ocean Controller once inside isolated canvas container
  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    const controller = new OceanSceneController(
      mountEl,
      DEFAULT_OCEAN_PARAMS,
      (t) => setTelemetry(t),
      (c) => setCapabilities(c),
      (err) => setContextError(err)
    );
    controllerRef.current = controller;

    let cancelled = false;
    controller
      .initialize()
      .then((actualMode) => {
        if (!cancelled) {
          setComputeMode(actualMode);
          setInitializing(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setContextError('無法初始化 3D 海洋渲染引擎，請確認瀏覽器支援 WebGPU 或 WebGL2。');
          setInitializing(false);
        }
      });

    return () => {
      cancelled = true;
      controller.dispose();
      controllerRef.current = null;
    };
  }, []);

  // Global keyboard shortcuts: H = toggle HUD dock, F = toggle dive torch, Escape = unlock target
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'KeyH') {
        setDockCollapsed((prev) => !prev);
      } else if (e.code === 'KeyF') {
        setParams((prev) => {
          const next = { ...prev, diveTorchOn: !prev.diveTorchOn };
          controllerRef.current?.updateParams(next);
          return next;
        });
      } else if (e.code === 'Escape') {
        controllerRef.current?.lockTarget(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleUpdateParams = useCallback((patch: Partial<OceanParams>) => {
    setParams((prev) => {
      const next = { ...prev, ...patch };
      controllerRef.current?.updateParams(next);
      return next;
    });
  }, []);

  const handleChangeComputeMode = useCallback(async (mode: ComputeMode) => {
    if (!controllerRef.current) return;
    setSwitchingEngine(true);
    setComputeMode(mode);
    try {
      await controllerRef.current.setComputeMode(mode);
    } finally {
      setSwitchingEngine(false);
    }
  }, []);

  const handleChangeQuality = useCallback(async (q: QualityPreset) => {
    if (!controllerRef.current) return;
    setSwitchingEngine(true);
    setQuality(q);
    try {
      await controllerRef.current.setQuality(q);
    } finally {
      setSwitchingEngine(false);
    }
  }, []);

  const handleSelectPreset = useCallback((preset: CameraPreset) => {
    setActivePreset(preset);
    controllerRef.current?.setCameraPreset(preset);
  }, []);

  const handleLockTarget = useCallback((targetId: string | null) => {
    controllerRef.current?.lockTarget(targetId);
  }, []);

  const handleDropRipple = useCallback(() => {
    controllerRef.current?.dropRipple();
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#04101c]">
      {/* Isolated Full-Bleed 3D Canvas Mount (Never re-mounted by HUD updates) */}
      <div
        ref={canvasMountRef}
        className="fixed inset-0 h-full w-full"
        onContextMenu={(e) => e.preventDefault()}
      />

      {/* Styled Initialization Backdrop (Never a Raw Black Void) */}
      {initializing && !contextError && (
        <div
          className="fixed inset-0 z-30 flex flex-col items-center justify-center px-6 text-center"
          style={{
            background:
              'radial-gradient(circle at 50% 35%, #0c4463 0%, #051c30 58%, #030e1a 100%)',
          }}
        >
          <div className="text-lg font-bold tracking-widest text-sky-100">PELAGIC</div>
          <p className="mt-2 text-sm text-sky-200/80">
            正在建構 3D 海洋波場、海底焦散與珊瑚礁生態系...
          </p>
        </div>
      )}

      {/* Graceful Error Fallback */}
      {contextError && (
        <div
          className="fixed inset-0 z-40 flex flex-col items-center justify-center px-6 text-center"
          style={{
            background:
              'radial-gradient(circle at 50% 35%, #0b344d 0%, #041322 70%, #030c16 100%)',
          }}
        >
          <h2 className="text-lg font-semibold text-slate-100">圖形引擎提示</h2>
          <p className="mt-2 max-w-md text-sm text-slate-300 leading-relaxed">{contextError}</p>
          <button
            type="button"
            onClick={() => handleChangeComputeMode('cpu')}
            className="mt-5 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 transition-colors"
          >
            切換至 CPU 相容模式重試
          </button>
        </div>
      )}

      {/* Minimal Dive HUD + Collapsible Bottom Dock */}
      {!initializing && !contextError && (
        <DiveHud
          computeMode={computeMode}
          quality={quality}
          activePreset={activePreset}
          params={params}
          telemetry={telemetry}
          capabilities={capabilities}
          switchingEngine={switchingEngine}
          dockCollapsed={dockCollapsed}
          onToggleDock={() => setDockCollapsed((prev) => !prev)}
          onChangeComputeMode={handleChangeComputeMode}
          onChangeQuality={handleChangeQuality}
          onSelectPreset={handleSelectPreset}
          onLockTarget={handleLockTarget}
          onUpdateParams={handleUpdateParams}
          onDropRipple={handleDropRipple}
        />
      )}
    </main>
  );
}
