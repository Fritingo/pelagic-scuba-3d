import { useCallback, useEffect, useRef, useState } from 'react';
import { OceanSceneController } from './simulation/OceanSceneController';
import { DiveHud } from './components/DiveHud';
import {
  createInitialOceanParams,
  formatHoursToClock,
  getSunElevationFromHour,
  getTimePhase,
  type CameraPreset,
  type ComputeMode,
  type DiveTelemetry,
  type EngineCapabilities,
  type MaldivesSeason,
  type OceanParams,
  type QualityPreset,
} from './types/simulation';

function createInitialTelemetry(initial: OceanParams): DiveTelemetry {
  return {
    depthMeters: 4.4,
    pressureAta: 1.44,
    tankBar: 200,
    waterTempC: 28.1,
    headingDeg: 0,
    isUnderwater: true,
    fps: 60,
    frameMs: 16.6,
    nearbySpecies: null,
    lockedTargetId: null,
    lockedTargetName: null,
    timePhase: getTimePhase(initial.timeOfDayHours),
    formattedTime: formatHoursToClock(initial.timeOfDayHours),
    boatSpeedKnots: 0,
    boatHeadingDeg: 0,
    speciesLog: [],
  };
}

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
  const initialParamsRef = useRef<OceanParams | null>(null);
  if (!initialParamsRef.current) {
    initialParamsRef.current = createInitialOceanParams();
  }

  const [computeMode, setComputeMode] = useState<ComputeMode>('cpu');
  const [quality, setQuality] = useState<QualityPreset>('high');
  const [activePreset, setActivePreset] = useState<CameraPreset>('scuba');
  const [selectedSpeciesId, setSelectedSpeciesId] = useState<string | null>(null);
  const [params, setParams] = useState<OceanParams>(() => initialParamsRef.current!);
  const [telemetry, setTelemetry] = useState<DiveTelemetry>(() =>
    createInitialTelemetry(initialParamsRef.current!)
  );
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
      initialParamsRef.current!,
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

  // Global keyboard shortcuts: H = toggle HUD dock, F = toggle dive torch, Escape = unlock & close detail card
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
        setSelectedSpeciesId(null);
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

  const handleChangeSeason = useCallback((season: MaldivesSeason) => {
    const isDry = season === 'northeast_dry';
    setParams((prev) => {
      const next: OceanParams = {
        ...prev,
        season,
        waterClarity: isDry ? 0.88 : 0.66,
        waveStrength: isDry ? 0.58 : 0.92,
      };
      controllerRef.current?.updateParams(next);
      return next;
    });
  }, []);

  const handleChangeTime = useCallback((hours: number, useLocalTime: boolean) => {
    const effectiveHours = useLocalTime
      ? (() => {
          const now = new Date();
          return now.getHours() + now.getMinutes() / 60;
        })()
      : ((hours % 24) + 24) % 24;
    const phase = getTimePhase(effectiveHours);

    setParams((prev) => {
      const next: OceanParams = {
        ...prev,
        useLocalTime,
        timeOfDayHours: effectiveHours,
        sunElevation: getSunElevationFromHour(effectiveHours),
        diveTorchOn: phase === 'night' ? true : prev.diveTorchOn,
      };
      controllerRef.current?.updateParams(next);
      return next;
    });
  }, []);

  const handleJumpToSpeciesWindow = useCallback((speciesId: string) => {
    setParams((prev) => {
      let targetSeason: MaldivesSeason = prev.season;
      let targetHours = 12.0;
      let enableTorch = prev.diveTorchOn;

      if (speciesId === 'hammerhead') {
        targetSeason = 'northeast_dry';
        targetHours = 6.25; // Dry season dawn at Rasdhoo drop-off
        enableTorch = false;
      } else if (speciesId === 'manta' || speciesId === 'whale-shark') {
        targetSeason = 'southwest_monsoon';
        targetHours = 11.5; // SW monsoon plankton bloom daytime
        enableTorch = false;
      } else if (speciesId === 'eagle-ray' || speciesId === 'grey-reef') {
        targetSeason = 'northeast_dry';
        targetHours = 11.0;
        enableTorch = false;
      } else if (speciesId === 'nurse-shark' || speciesId === 'whitetip-reef') {
        targetHours = 21.5; // Night dive hunting activity
        enableTorch = true;
      } else {
        targetHours = 12.0;
        enableTorch = false;
      }

      const isDry = targetSeason === 'northeast_dry';
      const next: OceanParams = {
        ...prev,
        season: targetSeason,
        useLocalTime: false,
        timeOfDayHours: targetHours,
        sunElevation: getSunElevationFromHour(targetHours),
        waterClarity: isDry ? 0.88 : 0.66,
        waveStrength: isDry ? 0.58 : 0.92,
        diveTorchOn: enableTorch,
      };
      controllerRef.current?.updateParams(next);
      return next;
    });
    setActivePreset('scuba');
    setSelectedSpeciesId(speciesId);
    controllerRef.current?.lockTarget(speciesId);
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
    if (preset === 'manta' || preset === 'cleaning') {
      if (preset === 'manta') setSelectedSpeciesId('manta');
      else setSelectedSpeciesId(null);
      // Ensure manta rays are active if user visits Manta Cleaning Station during nighttime
      setParams((prev) => {
        const effHours = prev.useLocalTime
          ? new Date().getHours() + new Date().getMinutes() / 60
          : prev.timeOfDayHours;
        if (getTimePhase(effHours) === 'night') {
          const next: OceanParams = {
            ...prev,
            season: 'southwest_monsoon',
            useLocalTime: false,
            timeOfDayHours: 11.5,
            sunElevation: getSunElevationFromHour(11.5),
            waterClarity: 0.66,
            waveStrength: 0.92,
            diveTorchOn: false,
          };
          controllerRef.current?.updateParams(next);
          return next;
        }
        return prev;
      });
    } else {
      setSelectedSpeciesId(null);
    }
    controllerRef.current?.setCameraPreset(preset);
  }, []);

  const handleLockTarget = useCallback((targetId: string | null) => {
    if (targetId) {
      setActivePreset('scuba');
    }
    controllerRef.current?.lockTarget(targetId);
  }, []);

  const handleDropRipple = useCallback(() => {
    controllerRef.current?.dropRipple();
  }, []);

  const handleDiveFromBoat = useCallback(() => {
    setActivePreset('scuba');
    setSelectedSpeciesId(null);
    controllerRef.current?.diveFromBoat();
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
            正在建構馬爾地夫環礁 3D 海洋波場、多尼潛水船與 12 種明星海洋生態系...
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
          selectedSpeciesId={selectedSpeciesId}
          onSelectSpecies={setSelectedSpeciesId}
          onToggleDock={() => setDockCollapsed((prev) => !prev)}
          onChangeComputeMode={handleChangeComputeMode}
          onChangeQuality={handleChangeQuality}
          onSelectPreset={handleSelectPreset}
          onLockTarget={handleLockTarget}
          onJumpToSpeciesWindow={handleJumpToSpeciesWindow}
          onChangeSeason={handleChangeSeason}
          onChangeTime={handleChangeTime}
          onUpdateParams={handleUpdateParams}
          onDropRipple={handleDropRipple}
          onDiveFromBoat={handleDiveFromBoat}
        />
      )}
    </main>
  );
}
