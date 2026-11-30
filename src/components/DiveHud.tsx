import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Cpu,
  Flashlight,
  Waves,
  Volume2,
  VolumeX,
  Compass,
  SlidersHorizontal,
  Droplets,
  Sparkles,
  Binoculars,
  Crosshair,
  X,
  Clock,
  Sun,
  Moon,
  Sunrise,
  Sunset,
  ArrowUpRight,
  Ship,
  MapPin,
  BookOpen,
  Calendar,
  Ruler,
  Anchor,
  Activity,
  Heart,
  ShieldCheck,
  Wind,
} from 'lucide-react';
import { MALDIVES_SPECIES_BY_ID } from '../data/maldivesSpeciesCatalog';
import {
  formatHoursToClock,
  type BehaviorCategory,
  type CameraPreset,
  type ComputeMode,
  type DiveTelemetry,
  type EngineCapabilities,
  type MaldivesSeason,
  type OceanParams,
  type QualityPreset,
  type TimePhase,
} from '../types/simulation';

interface DiveHudProps {
  computeMode: ComputeMode;
  quality: QualityPreset;
  activePreset: CameraPreset;
  params: OceanParams;
  telemetry: DiveTelemetry;
  capabilities: EngineCapabilities;
  switchingEngine: boolean;
  dockCollapsed: boolean;
  selectedSpeciesId: string | null;
  onSelectSpecies: (speciesId: string | null) => void;
  onToggleDock: () => void;
  onChangeComputeMode: (mode: ComputeMode) => void;
  onChangeQuality: (quality: QualityPreset) => void;
  onSelectPreset: (preset: CameraPreset) => void;
  onLockTarget: (targetId: string | null) => void;
  onJumpToSpeciesWindow: (speciesId: string) => void;
  onChangeSeason: (season: MaldivesSeason) => void;
  onChangeTime: (hours: number, useLocalTime: boolean) => void;
  onUpdateParams: (patch: Partial<OceanParams>) => void;
  onDropRipple: () => void;
  onDiveFromBoat: () => void;
}

type DockTab = 'log' | 'ocean' | 'dive' | 'engine';

const CAMERA_PRESETS: { id: CameraPreset; label: string }[] = [
  { id: 'scuba', label: '淺礁花園' },
  { id: 'boat', label: '駕船巡航' },
  { id: 'overwater', label: '水上屋礁湖' },
  { id: 'cleaning', label: '鬼蝠魟清潔站' },
  { id: 'bluehole', label: '深藍洞窟' },
  { id: 'dropoff', label: '深藍斷崖' },
  { id: 'wreck', label: '深海沉船' },
  { id: 'surface', label: '海面全景' },
];

const TIME_PRESETS: { label: string; hours: number; phase: TimePhase }[] = [
  { label: '清晨 06:15', hours: 6.25, phase: 'dawn' },
  { label: '白天 12:00', hours: 12.0, phase: 'day' },
  { label: '黃昏 17:45', hours: 17.75, phase: 'dusk' },
  { label: '夜潛 21:30', hours: 21.5, phase: 'night' },
];

function getSeasonLabel(season: MaldivesSeason): string {
  return season === 'northeast_dry' ? '東北乾季 12–4月' : '西南季風 5–11月';
}

function getPhaseLabel(phase: TimePhase): string {
  switch (phase) {
    case 'dawn':
      return '清晨';
    case 'day':
      return '白天';
    case 'dusk':
      return '黃昏';
    case 'night':
      return '夜潛';
  }
}

function getBehaviorAccentClass(category: BehaviorCategory): string {
  switch (category) {
    case 'feeding':
    case 'hunting':
      return 'text-amber-300';
    case 'courtship':
      return 'text-rose-300';
    case 'cleaning':
      return 'text-teal-300';
    case 'breathing':
      return 'text-sky-200';
    case 'resting':
      return 'text-indigo-300';
    default:
      return 'text-sky-300';
  }
}

export const DiveHud: React.FC<DiveHudProps> = ({
  computeMode,
  quality,
  activePreset,
  params,
  telemetry,
  capabilities,
  switchingEngine,
  dockCollapsed,
  selectedSpeciesId,
  onSelectSpecies,
  onToggleDock,
  onChangeComputeMode,
  onChangeQuality,
  onSelectPreset,
  onLockTarget,
  onJumpToSpeciesWindow,
  onChangeSeason,
  onChangeTime,
  onUpdateParams,
  onDropRipple,
  onDiveFromBoat,
}) => {
  const [activeTab, setActiveTab] = useState<DockTab>('log');

  const isPilotingBoat = activePreset === 'boat' && !telemetry.lockedTargetId;

  const depthStateText = isPilotingBoat
    ? `多尼船 ${telemetry.boatSpeedKnots.toFixed(1)} kn`
    : telemetry.isUnderwater
      ? `水下 ${telemetry.depthMeters.toFixed(1)} m`
      : '海面 0.0 m';

  const wildlifeEntries = telemetry.speciesLog.filter((s) => s.id !== 'wreck-1');
  const activeWildlifeCount = wildlifeEntries.filter((s) => s.activeNow).length;
  const closeCount = telemetry.speciesLog.filter((s) => s.inCloseRange).length;

  // Detail card resolves from selectedSpeciesId (or currently locked target) using the defined catalog!
  const cardSpeciesId = selectedSpeciesId ?? telemetry.lockedTargetId;
  const cardProfile = cardSpeciesId ? MALDIVES_SPECIES_BY_ID.get(cardSpeciesId) ?? null : null;
  const cardLiveEntry = cardSpeciesId
    ? telemetry.speciesLog.find((s) => s.id === cardSpeciesId) ?? null
    : null;
  const isCardLocked = Boolean(cardSpeciesId && telemetry.lockedTargetId === cardSpeciesId);

  const handleClickLogSpecies = (speciesId: string, activeNow: boolean) => {
    onSelectSpecies(speciesId);
    if (activeNow) {
      if (telemetry.lockedTargetId !== speciesId) {
        onLockTarget(speciesId);
      }
    }
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between">
      {/* Top Row: Minimal Dive Header (Left) + Marine Species Detail Info Card (Right) */}
      <header className="pointer-events-none flex items-start justify-between gap-3 px-5 pt-4 sm:px-7 sm:pt-5">
        <div
          className="pointer-events-auto rounded-xl px-4 py-2.5 border border-sky-200/15"
          style={{ backgroundColor: 'rgba(5, 16, 28, 0.82)' }}
        >
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
            <h1 className="text-base font-bold tracking-wide text-slate-50 whitespace-nowrap">
              PELAGIC
            </h1>
            <span className="text-xs font-medium text-sky-200/80 whitespace-nowrap">
              馬爾地夫環礁 · 水肺潛水模擬
            </span>
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[12px] text-slate-300 font-mono-tabular">
            <span className="text-sky-300 font-medium">{depthStateText}</span>
            <span aria-hidden="true" className="text-slate-500">·</span>
            {isPilotingBoat ? (
              <>
                <span>航向 {String(telemetry.boatHeadingDeg).padStart(3, '0')}°</span>
                <span aria-hidden="true" className="text-slate-500">·</span>
              </>
            ) : (
              <>
                <span>{telemetry.pressureAta.toFixed(2)} ATA</span>
                <span aria-hidden="true" className="text-slate-500">·</span>
                <span>氣瓶 {telemetry.tankBar} bar</span>
                <span aria-hidden="true" className="text-slate-500">·</span>
              </>
            )}
            <span>{telemetry.waterTempC.toFixed(1)}°C</span>
            <span aria-hidden="true" className="text-slate-500">·</span>
            <span className="text-amber-200/90 font-sans">
              {getSeasonLabel(params.season)}
            </span>
            <span aria-hidden="true" className="text-slate-500">·</span>
            <span className="text-sky-200">
              {telemetry.formattedTime}{' '}
              <span className="font-sans text-slate-300">
                {getPhaseLabel(telemetry.timePhase)}
                {params.useLocalTime ? '（本機）' : ''}
              </span>
            </span>
            <span aria-hidden="true" className="text-slate-500">·</span>
            <span className="text-teal-300">
              {computeMode === 'webgpu' ? 'WebGPU' : 'CPU'}
            </span>
            <span aria-hidden="true" className="text-slate-500">·</span>
            <span>{telemetry.fps} FPS</span>
          </div>
        </div>

        {/* Ecological Observation Panel (生態觀測面板): Live Behavior State + Maldives Ecology Knowledge Card */}
        {cardProfile ? (
          <aside
            className="pointer-events-auto w-[332px] sm:w-[376px] max-h-[calc(100vh-235px)] overflow-y-auto rounded-xl border border-sky-300/25 px-4 py-3 text-left"
            style={{ backgroundColor: 'rgba(5, 16, 28, 0.92)' }}
            aria-label="生態觀測面板"
          >
            {/* Panel Header */}
            <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-sky-200/12">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-[11px] text-sky-300/85">
                  <span className="font-semibold tracking-wide">生態觀測面板</span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span className="text-slate-300">
                    {isCardLocked ? '鏡頭追蹤鎖定中' : '物種檔案檢視'}
                  </span>
                </div>
                <div className="mt-1 flex items-baseline gap-2">
                  <h2 className="text-sm font-bold text-slate-50 truncate">
                    {cardProfile.commonName}
                  </h2>
                  <span className="text-[11px] text-slate-400 whitespace-nowrap">
                    {cardProfile.category}
                  </span>
                </div>
                <div className="text-xs italic text-slate-300/85 truncate">
                  {cardProfile.scientificName}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onSelectSpecies(null);
                  if (isCardLocked) onLockTarget(null);
                }}
                className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors shrink-0"
                title="關閉生態觀測面板"
                aria-label="關閉生態觀測面板"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Section 1: Real-Time Behavior Status (當前行為狀態) */}
            {cardLiveEntry && (
              <section className="py-2.5 border-b border-sky-200/12" aria-label="當前行為狀態">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="inline-flex items-center gap-1.5 font-medium text-slate-300">
                    {cardLiveEntry.behaviorCategory === 'courtship' ? (
                      <Heart className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                    ) : cardLiveEntry.behaviorCategory === 'cleaning' ? (
                      <Sparkles className="w-3.5 h-3.5 text-teal-300 shrink-0" />
                    ) : (
                      <Activity className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                    )}
                    <span>當前行為狀態</span>
                  </span>
                  <span
                    className={`font-semibold whitespace-nowrap ${
                      cardLiveEntry.activeNow
                        ? getBehaviorAccentClass(cardLiveEntry.behaviorCategory)
                        : 'text-amber-300/90'
                    }`}
                  >
                    {cardLiveEntry.activeNow ? cardLiveEntry.behaviorStateLabel : '非出沒時段'}
                  </span>
                </div>

                <p className="mt-1 text-xs font-medium text-slate-100 leading-relaxed">
                  {cardLiveEntry.behavior}
                </p>

                {cardLiveEntry.activeNow && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono-tabular text-slate-300">
                    <span>距離 {cardLiveEntry.distanceMeters.toFixed(1)} m</span>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span>水深 {cardLiveEntry.depthMeters.toFixed(1)} m</span>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span className="font-sans text-slate-300">
                      出沒 {cardLiveEntry.abundanceCount} 隻
                    </span>
                  </div>
                )}

                <div className="mt-1.5 flex items-start gap-1.5 text-[11px] text-sky-200/90 leading-snug">
                  <Wind className="w-3 h-3 mt-0.5 text-sky-300 shrink-0" />
                  <span>{cardProfile.respirationNote}</span>
                </div>
              </section>
            )}

            {/* Section 2: Maldives Ecological Knowledge Card (馬爾地夫生態知識卡片) */}
            <section className="pt-2.5" aria-label="馬爾地夫生態知識卡片">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-200/95">
                <BookOpen className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>馬爾地夫生態知識卡片</span>
              </div>

              <p className="mt-1.5 text-xs text-slate-100/95 leading-relaxed">
                {cardProfile.maldivesEcologyFact}
              </p>

              <dl className="mt-2.5 space-y-2 text-xs">
                <div>
                  <dt className="flex items-center gap-1.5 text-[11px] font-medium text-sky-300/85">
                    <MapPin className="w-3 h-3 shrink-0" />
                    <span>馬爾地夫主要出沒區域</span>
                  </dt>
                  <dd className="mt-0.5 text-slate-200 leading-relaxed">{cardProfile.zone}</dd>
                </div>

                <div>
                  <dt className="flex items-center gap-1.5 text-[11px] font-medium text-sky-300/85">
                    <Calendar className="w-3 h-3 shrink-0" />
                    <span>出沒季節與時段</span>
                  </dt>
                  <dd className="mt-0.5 text-slate-200 leading-relaxed">
                    {cardProfile.scheduleHint}
                  </dd>
                </div>

                <div>
                  <dt className="text-[11px] font-medium text-sky-300/85">生物特性與習性</dt>
                  <dd className="mt-0.5 text-slate-200/90 leading-relaxed">
                    {cardProfile.bioSummary}
                  </dd>
                </div>
              </dl>

              <div className="mt-2.5 pt-2 border-t border-sky-200/10 space-y-1 text-[11px] text-slate-300">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="inline-flex items-center gap-1">
                    <Ruler className="w-3 h-3 text-sky-300/80" />
                    <span>{cardProfile.sizeInfo}</span>
                  </span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span>常見深度 {cardProfile.depthRange}</span>
                </div>
                <div className="flex items-center gap-1.5 text-teal-200/90">
                  <ShieldCheck className="w-3 h-3 text-teal-300 shrink-0" />
                  <span>{cardProfile.conservationStatus}</span>
                </div>
              </div>
            </section>

            {/* Panel Footer Actions */}
            <div className="mt-3 pt-2.5 border-t border-sky-200/12 flex items-center justify-between gap-2">
              {cardLiveEntry?.activeNow ? (
                <>
                  <span className="text-[11px] text-slate-400">
                    {isCardLocked ? '拖曳環繞 · 滾輪縮放' : '鎖定鏡頭即時觀察行為'}
                  </span>
                  <button
                    type="button"
                    onClick={() => onLockTarget(isCardLocked ? null : cardProfile.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      isCardLocked
                        ? 'border border-sky-200/20 bg-slate-800 text-slate-100 hover:bg-slate-700'
                        : 'bg-sky-500 text-slate-950 font-semibold hover:bg-sky-400'
                    }`}
                  >
                    {isCardLocked ? (
                      <>
                        <X className="w-3.5 h-3.5" />
                        <span>解除鎖定</span>
                      </>
                    ) : (
                      <>
                        <Crosshair className="w-3.5 h-3.5" />
                        <span>鎖定鏡頭追蹤</span>
                      </>
                    )}
                  </button>
                </>
              ) : (
                <>
                  <span className="text-[11px] text-slate-400">切換至出沒時令即可目擊</span>
                  <button
                    type="button"
                    onClick={() => onJumpToSpeciesWindow(cardProfile.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-2.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-300 transition-colors whitespace-nowrap shrink-0"
                  >
                    <ArrowUpRight className="w-3.5 h-3.5" />
                    <span>切換時令並追蹤</span>
                  </button>
                </>
              )}
            </div>
          </aside>
        ) : (
          telemetry.nearbySpecies && (
            <div
              className="pointer-events-auto hidden sm:block rounded-lg px-3.5 py-2 border border-sky-200/15 text-right"
              style={{ backgroundColor: 'rgba(5, 16, 28, 0.78)' }}
            >
              <div className="text-[11px] text-sky-300/80">附近偵測生物</div>
              <div className="text-xs font-medium text-slate-100 whitespace-nowrap">
                {telemetry.nearbySpecies}
              </div>
            </div>
          )
        )}
      </header>

      {/* Unified Collapsible Bottom Control Dock (Zero Viewport Occlusion, No backdrop-filter) */}
      <div className="pointer-events-none flex flex-col items-center pb-4 px-3">
        {/* Active Boat Helm Bar (shown cleanly above dock toggle when piloting the Maldives Dhoni) */}
        {isPilotingBoat && (
          <div
            className="pointer-events-auto mb-2 flex flex-wrap items-center justify-center gap-2.5 rounded-xl border border-sky-300/25 px-3.5 py-1.5 text-xs"
            style={{ backgroundColor: 'rgba(5, 16, 28, 0.88)' }}
          >
            <span className="inline-flex items-center gap-1.5 font-medium text-sky-200">
              <Ship className="w-3.5 h-3.5 text-sky-300" />
              <span>馬爾地夫多尼潛水船</span>
            </span>
            <span className="text-slate-400 hidden sm:inline">
              WASD / 方向鍵駕駛並產生尾浪 · Space 激浪 · 拖曳環繞 · Shift+拖曳水面繪浪
            </span>
            <button
              type="button"
              onClick={onDiveFromBoat}
              className="inline-flex items-center gap-1 rounded-md bg-teal-400 px-2.5 py-1 text-xs font-semibold text-slate-950 hover:bg-teal-300 transition-colors whitespace-nowrap"
            >
              <Anchor className="w-3 h-3" />
              <span>從船尾入水下潛</span>
            </button>
          </div>
        )}

        {/* Collapse / Expand Handle */}
        <button
          type="button"
          onClick={onToggleDock}
          className="pointer-events-auto mb-1.5 inline-flex items-center gap-1.5 rounded-t-lg rounded-b-md border border-sky-200/15 px-3 py-1 text-xs font-medium text-slate-200 hover:text-white transition-colors whitespace-nowrap"
          style={{ backgroundColor: 'rgba(5, 16, 28, 0.86)' }}
          aria-expanded={!dockCollapsed}
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5 text-sky-300" />
              <span>展開控制列 (H)</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5 text-sky-300" />
              <span>隱藏控制列 (H)</span>
            </>
          )}
        </button>

        {/* Main Dock Body */}
        <div
          className={`pointer-events-auto w-full max-w-[990px] rounded-xl border border-sky-200/15 transition-all duration-200 ${
            dockCollapsed
              ? 'opacity-0 translate-y-6 pointer-events-none h-0 overflow-hidden border-0 p-0'
              : 'opacity-100 translate-y-0 px-4 py-3'
          }`}
          style={{ backgroundColor: 'rgba(5, 16, 28, 0.90)' }}
        >
          {/* Top Row: Clean Segmented Tabs + Quick Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-sky-200/10">
            <div className="flex items-center gap-1 rounded-lg p-0.5 bg-slate-900/90 border border-sky-200/10">
              <button
                type="button"
                onClick={() => setActiveTab('log')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'log'
                    ? 'bg-sky-500/25 text-sky-100'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                <Binoculars className="w-3.5 h-3.5" />
                <span>
                  觀測日誌 ({activeWildlifeCount}/{wildlifeEntries.length})
                </span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('ocean')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'ocean'
                    ? 'bg-sky-500/25 text-sky-100'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>季節時間與海況</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('dive')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'dive'
                    ? 'bg-sky-500/25 text-sky-100'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                <Compass className="w-3.5 h-3.5" />
                <span>潛水與駕船</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('engine')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'engine'
                    ? 'bg-sky-500/25 text-sky-100'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                <Cpu className="w-3.5 h-3.5" />
                <span>WebGPU / CPU</span>
              </button>
            </div>

            {/* Always-handy Scuba & Boat Quick Action Buttons */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onSelectPreset(isPilotingBoat ? 'scuba' : 'boat')}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isPilotingBoat
                    ? 'border-sky-400 bg-sky-500 text-slate-950 font-semibold'
                    : 'border-sky-200/15 bg-slate-900/80 text-slate-200 hover:bg-sky-900/50 hover:text-white'
                }`}
                title="切換馬爾地夫多尼船駕駛模式（船體與水面物理互動產生尾浪）"
              >
                <Ship className="w-3.5 h-3.5" />
                <span>{isPilotingBoat ? '返回潛水' : '駕船巡航'}</span>
              </button>

              <button
                type="button"
                onClick={onDropRipple}
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200/15 bg-slate-900/80 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-sky-900/50 hover:text-white transition-colors whitespace-nowrap shrink-0"
                title={isPilotingBoat ? '觸發船頭激浪波紋 (Space)' : '於水面產生擴散漣漪'}
              >
                <Droplets className="w-3.5 h-3.5 text-sky-300" />
                <span>{isPilotingBoat ? '船頭激浪' : '產生波紋'}</span>
              </button>

              <button
                type="button"
                onClick={() => onUpdateParams({ diveTorchOn: !params.diveTorchOn })}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  params.diveTorchOn
                    ? 'border-amber-400/50 bg-amber-500/20 text-amber-100'
                    : 'border-sky-200/15 bg-slate-900/80 text-slate-300 hover:text-white'
                }`}
                title="開關潛水探照手電筒 (快捷鍵 F)"
              >
                <Flashlight className="w-3.5 h-3.5" />
                <span>手電筒 (F)</span>
              </button>

              <button
                type="button"
                onClick={() => onUpdateParams({ audioEnabled: !params.audioEnabled })}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  params.audioEnabled
                    ? 'border-teal-400/50 bg-teal-500/20 text-teal-100'
                    : 'border-sky-200/15 bg-slate-900/80 text-slate-300 hover:text-white'
                }`}
                title="開關程序生成水下水聽器與呼吸氣泡音效"
              >
                {params.audioEnabled ? (
                  <Volume2 className="w-3.5 h-3.5" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5" />
                )}
                <span>水下音效</span>
              </button>
            </div>
          </div>

          {/* Tab Panel Content */}
          <div className="pt-2.5">
            {activeTab === 'log' && (
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                  <span>
                    馬爾地夫出沒中 {activeWildlifeCount}/{wildlifeEntries.length} 種明星生物 · 近距離 {closeCount} 個 · 點擊任一生物檢視詳細資訊卡（活躍生物同步鎖定鏡頭追蹤）
                  </span>
                  {(telemetry.lockedTargetId || selectedSpeciesId) && (
                    <button
                      type="button"
                      onClick={() => {
                        onSelectSpecies(null);
                        onLockTarget(null);
                      }}
                      className="text-sky-300 hover:text-sky-200 font-medium whitespace-nowrap"
                    >
                      關閉資訊卡 / 解除追蹤 (Esc)
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5 max-h-[144px] overflow-y-auto pr-0.5">
                  {telemetry.speciesLog.map((entry) => {
                    const isLocked = telemetry.lockedTargetId === entry.id;
                    const isSelected = cardSpeciesId === entry.id;
                    const isActive = entry.activeNow;
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => handleClickLogSpecies(entry.id, isActive)}
                        className={`group flex flex-col items-start rounded-lg border px-2.5 py-1.5 text-left transition-colors ${
                          isLocked || isSelected
                            ? 'border-sky-400 bg-sky-500/20 text-white'
                            : isActive
                              ? 'border-sky-200/12 bg-slate-900/85 text-slate-100 hover:border-sky-300/40 hover:bg-slate-800/90'
                              : 'border-slate-700/50 bg-slate-950/65 text-slate-400 hover:border-amber-400/35 hover:text-slate-200'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-1">
                          <span className="text-xs font-semibold truncate">
                            {entry.commonName}
                          </span>
                          {isActive ? (
                            <Crosshair
                              className={`w-3 h-3 shrink-0 transition-opacity ${
                                isLocked
                                  ? 'text-sky-300 opacity-100'
                                  : 'text-slate-400 opacity-45 group-hover:opacity-100'
                              }`}
                            />
                          ) : (
                            <BookOpen className="w-3 h-3 shrink-0 text-amber-300/70 opacity-60 group-hover:opacity-100" />
                          )}
                        </div>
                        <div className="w-full truncate text-[10px] italic text-slate-400">
                          {entry.scientificName}
                        </div>
                        <div className="mt-0.5 w-full truncate text-[10px]">
                          {isActive ? (
                            <>
                              <span
                                className={`font-medium ${getBehaviorAccentClass(entry.behaviorCategory)}`}
                              >
                                {entry.behaviorStateLabel}
                              </span>
                              <span className="text-slate-500"> · </span>
                              <span className="text-sky-200/85">{entry.behavior}</span>
                            </>
                          ) : (
                            <span className="text-slate-400">{entry.scheduleHint}</span>
                          )}
                        </div>
                        <div className="mt-0.5 flex w-full items-center justify-between text-[10px] font-mono-tabular text-slate-400">
                          {isActive ? (
                            <>
                              <span
                                className={
                                  entry.inCloseRange ? 'text-teal-300' : 'text-slate-300'
                                }
                              >
                                {entry.distanceMeters.toFixed(1)}m
                              </span>
                              <span className="text-slate-600">·</span>
                              <span>深 {entry.depthMeters.toFixed(1)}m</span>
                              {isLocked && (
                                <span className="text-sky-300 font-sans font-medium">追蹤中</span>
                              )}
                            </>
                          ) : (
                            <span className="font-sans text-amber-300/80">
                              點擊檢視資訊卡
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {activeTab === 'ocean' && (
              <div className="flex flex-col gap-3">
                {/* Maldives Season + Local/Manual Time Selector */}
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 pb-2.5 border-b border-sky-200/10">
                  {/* Season Switch */}
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1 rounded-lg p-0.5 bg-slate-900 border border-sky-200/15">
                      <button
                        type="button"
                        onClick={() => onChangeSeason('northeast_dry')}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          params.season === 'northeast_dry'
                            ? 'bg-sky-500 text-slate-950 font-semibold'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        東北乾季 (12–4月)
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeSeason('southwest_monsoon')}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          params.season === 'southwest_monsoon'
                            ? 'bg-teal-400 text-slate-950 font-semibold'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        西南季風 (5–11月)
                      </button>
                    </div>
                    <span className="text-[11px] text-slate-400">
                      {params.season === 'northeast_dry'
                        ? '乾季高能見度 · 水道灰礁鯊、斑點鷹魟編隊、清晨雙髻鯊'
                        : '西南季風浮游生物旺季 · 鬼蝠魟清潔站成群、鯨鯊巡游'}
                    </span>
                  </div>

                  {/* Time Mode + Quick Presets */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onChangeTime(params.timeOfDayHours, !params.useLocalTime)}
                      className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        params.useLocalTime
                          ? 'border-sky-400/60 bg-sky-500/20 text-sky-100'
                          : 'border-sky-200/15 bg-slate-900 text-slate-300 hover:text-white'
                      }`}
                    >
                      <Clock className="w-3 h-3" />
                      <span>同步本機時間</span>
                    </button>

                    {TIME_PRESETS.map((tp) => {
                      const active =
                        !params.useLocalTime && telemetry.timePhase === tp.phase;
                      return (
                        <button
                          key={tp.label}
                          type="button"
                          onClick={() => onChangeTime(tp.hours, false)}
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                            active
                              ? 'bg-amber-400/25 text-amber-100 border border-amber-300/40'
                              : 'bg-slate-900/90 text-slate-300 hover:text-white border border-sky-200/10'
                          }`}
                        >
                          {tp.phase === 'dawn' && <Sunrise className="w-3 h-3 text-amber-300" />}
                          {tp.phase === 'day' && <Sun className="w-3 h-3 text-yellow-300" />}
                          {tp.phase === 'dusk' && <Sunset className="w-3 h-3 text-orange-300" />}
                          {tp.phase === 'night' && <Moon className="w-3 h-3 text-sky-300" />}
                          <span>{tp.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Time, Ocean & Wildlife Sliders */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  <label className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-300 flex items-center gap-1">
                        <Clock className="w-3 h-3 text-sky-300" />
                        潛水時間
                      </span>
                      <span className="font-mono-tabular text-sky-300">
                        {params.useLocalTime
                          ? telemetry.formattedTime
                          : formatHoursToClock(params.timeOfDayHours)}{' '}
                        {getPhaseLabel(telemetry.timePhase)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={23.9}
                      step={0.25}
                      value={params.timeOfDayHours}
                      onChange={(e) => onChangeTime(parseFloat(e.target.value), false)}
                      className="dive-slider w-full"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-300 flex items-center gap-1">
                        <Waves className="w-3 h-3 text-sky-300" />
                        海浪強度
                      </span>
                      <span className="font-mono-tabular text-sky-300">
                        {Math.round(params.waveStrength * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.15}
                      max={1.55}
                      step={0.05}
                      value={params.waveStrength}
                      onChange={(e) =>
                        onUpdateParams({ waveStrength: parseFloat(e.target.value) })
                      }
                      className="dive-slider w-full"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-300">水質能見度</span>
                      <span className="font-mono-tabular text-sky-300">
                        {Math.round(params.waterClarity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.25}
                      max={1.0}
                      step={0.05}
                      value={params.waterClarity}
                      onChange={(e) =>
                        onUpdateParams({ waterClarity: parseFloat(e.target.value) })
                      }
                      className="dive-slider w-full"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-300">焦散光影</span>
                      <span className="font-mono-tabular text-sky-300">
                        {Math.round(params.causticsIntensity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.0}
                      max={1.5}
                      step={0.05}
                      value={params.causticsIntensity}
                      onChange={(e) =>
                        onUpdateParams({ causticsIntensity: parseFloat(e.target.value) })
                      }
                      className="dive-slider w-full"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-300">生態活躍度</span>
                      <span className="font-mono-tabular text-teal-300">
                        {Math.round(params.wildlifeActivity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.4}
                      max={1.6}
                      step={0.05}
                      value={params.wildlifeActivity}
                      onChange={(e) =>
                        onUpdateParams({ wildlifeActivity: parseFloat(e.target.value) })
                      }
                      className="dive-slider w-full"
                    />
                  </label>
                </div>
              </div>
            )}

            {activeTab === 'dive' && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  {CAMERA_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onSelectPreset(preset.id)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        activePreset === preset.id
                          ? 'bg-sky-500 text-slate-950 font-semibold'
                          : 'bg-slate-900/90 text-slate-300 hover:bg-slate-800 hover:text-white border border-sky-200/10'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <div className="text-[11px] text-slate-400 whitespace-nowrap overflow-hidden text-ellipsis">
                  {activePreset === 'boat'
                    ? 'WASD / 方向鍵駕駛多尼船產生尾浪 · Space 激浪 · 拖曳環繞 · Shift+拖曳繪浪'
                    : activePreset === 'surface'
                      ? '拖曳旋轉海面 · 滾輪縮放 · Shift+拖曳於水面繪製漣漪'
                      : 'WASD 潛游 · 空白鍵 / Shift 升降 · 拖曳環顧 · 滾輪推游'}
                </div>
              </div>
            )}

            {activeTab === 'engine' && (
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {/* Direct WebGPU vs CPU Engine Switcher */}
                  <div className="flex items-center gap-1 rounded-lg p-0.5 bg-slate-900 border border-sky-200/15">
                    <button
                      type="button"
                      disabled={switchingEngine}
                      onClick={() => onChangeComputeMode('webgpu')}
                      className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        computeMode === 'webgpu'
                          ? 'bg-sky-500 text-slate-950 font-semibold'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>WebGPU 模式</span>
                    </button>
                    <button
                      type="button"
                      disabled={switchingEngine}
                      onClick={() => onChangeComputeMode('cpu')}
                      className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        computeMode === 'cpu'
                          ? 'bg-sky-500 text-slate-950 font-semibold'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      <Cpu className="w-3.5 h-3.5" />
                      <span>CPU 物理模式</span>
                    </button>
                  </div>

                  {/* Quality Preset */}
                  <div className="flex items-center gap-1 rounded-lg p-0.5 bg-slate-900 border border-sky-200/10">
                    {(
                      [
                        { id: 'high', label: '高畫質' },
                        { id: 'medium', label: '平衡' },
                        { id: 'eco', label: '省電' },
                      ] as const
                    ).map((q) => (
                      <button
                        key={q.id}
                        type="button"
                        disabled={switchingEngine}
                        onClick={() => onChangeQuality(q.id)}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          quality === q.id
                            ? 'bg-slate-700 text-white'
                            : 'text-slate-400 hover:text-slate-100'
                        }`}
                      >
                        {q.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Unboxed Factual Backend Details */}
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-300 font-mono-tabular">
                  <span className="text-sky-300">
                    {switchingEngine ? '切換引擎中...' : capabilities.activeBackendLabel}
                  </span>
                  <span aria-hidden="true" className="text-slate-500">·</span>
                  <span className="text-slate-400">{capabilities.solverLabel}</span>
                  <span aria-hidden="true" className="text-slate-500">·</span>
                  <span>{telemetry.frameMs.toFixed(1)} ms</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
