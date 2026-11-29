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
} from 'lucide-react';
import {
  formatHoursToClock,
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
}

type DockTab = 'log' | 'ocean' | 'dive' | 'engine';

const CAMERA_PRESETS: { id: CameraPreset; label: string }[] = [
  { id: 'scuba', label: '自由潛游' },
  { id: 'surface', label: '海面觀察' },
  { id: 'reef', label: '珊瑚礁園' },
  { id: 'wreck', label: '沉船探險' },
  { id: 'manta', label: '鬼蝠魟跟拍' },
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

export const DiveHud: React.FC<DiveHudProps> = ({
  computeMode,
  quality,
  activePreset,
  params,
  telemetry,
  capabilities,
  switchingEngine,
  dockCollapsed,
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
}) => {
  const [activeTab, setActiveTab] = useState<DockTab>('log');

  const depthStateText = telemetry.isUnderwater
    ? `水下 ${telemetry.depthMeters.toFixed(1)} m`
    : '海面 0.0 m';

  const wildlifeEntries = telemetry.speciesLog.filter((s) => s.id !== 'wreck-1');
  const activeWildlifeCount = wildlifeEntries.filter((s) => s.activeNow).length;
  const closeCount = telemetry.speciesLog.filter((s) => s.inCloseRange).length;
  const lockedEntry = telemetry.lockedTargetId
    ? telemetry.speciesLog.find((s) => s.id === telemetry.lockedTargetId) ?? null
    : null;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between">
      {/* Minimal Top-Left Dive Header — Unboxed Typographic Metadata (No Pills, No Pulsing Dots) */}
      <header className="pointer-events-auto flex items-start justify-between gap-3 px-5 pt-4 sm:px-7 sm:pt-5">
        <div
          className="rounded-xl px-4 py-2.5 border border-sky-200/15"
          style={{ backgroundColor: 'rgba(5, 16, 28, 0.80)' }}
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
            <span>{telemetry.pressureAta.toFixed(2)} ATA</span>
            <span aria-hidden="true" className="text-slate-500">·</span>
            <span>氣瓶 {telemetry.tankBar} bar</span>
            <span aria-hidden="true" className="text-slate-500">·</span>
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

        {/* Active Target Lock Status OR Quiet Proximity Sighting (Top-Right, Compact) */}
        {telemetry.lockedTargetId && telemetry.lockedTargetName ? (
          <div
            className="flex items-start gap-3 rounded-xl px-3.5 py-2.5 border border-sky-400/35 max-w-[360px]"
            style={{ backgroundColor: 'rgba(5, 18, 32, 0.88)' }}
          >
            <div className="text-right min-w-0">
              <div className="text-[11px] text-sky-300">
                鏡頭鎖定追蹤中 · 拖曳環繞 / 滾輪縮放
              </div>
              <div className="text-xs font-semibold text-slate-50 truncate">
                {telemetry.lockedTargetName}
              </div>
              {lockedEntry && (
                <>
                  <div className="mt-0.5 text-[11px] text-teal-200/90 truncate">
                    {lockedEntry.zone} · {lockedEntry.behavior}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-300/90 leading-snug line-clamp-2">
                    {lockedEntry.bioSummary}
                  </div>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => onLockTarget(null)}
              className="inline-flex items-center gap-1 rounded-lg border border-sky-200/20 bg-slate-900/90 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 hover:text-white transition-colors whitespace-nowrap shrink-0"
              title="解除目標鎖定 (Esc)"
            >
              <X className="w-3.5 h-3.5" />
              <span>解除鎖定</span>
            </button>
          </div>
        ) : (
          telemetry.nearbySpecies && (
            <div
              className="hidden sm:block rounded-lg px-3.5 py-2 border border-sky-200/15 text-right"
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
          className={`pointer-events-auto w-full max-w-[980px] rounded-xl border border-sky-200/15 transition-all duration-200 ${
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
                <span>潛水視角</span>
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

            {/* Always-handy Scuba Action Buttons */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onDropRipple}
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200/15 bg-slate-900/80 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-sky-900/50 hover:text-white transition-colors whitespace-nowrap shrink-0"
                title="於水面產生擴散漣漪"
              >
                <Droplets className="w-3.5 h-3.5 text-sky-300" />
                <span>產生波紋</span>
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
                    馬爾地夫出沒中 {activeWildlifeCount}/{wildlifeEntries.length} 種明星生物 · 近距離 {closeCount} 個 · 點擊活躍生物鎖定鏡頭追蹤，點擊未出沒物種可切換至對應季節與時段
                  </span>
                  {telemetry.lockedTargetId && (
                    <button
                      type="button"
                      onClick={() => onLockTarget(null)}
                      className="text-sky-300 hover:text-sky-200 font-medium whitespace-nowrap"
                    >
                      解除追蹤 (Esc)
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5 max-h-[144px] overflow-y-auto pr-0.5">
                  {telemetry.speciesLog.map((entry) => {
                    const isLocked = telemetry.lockedTargetId === entry.id;
                    const isActive = entry.activeNow;
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() =>
                          isActive
                            ? onLockTarget(entry.id)
                            : onJumpToSpeciesWindow(entry.id)
                        }
                        className={`group flex flex-col items-start rounded-lg border px-2.5 py-1.5 text-left transition-colors ${
                          isLocked
                            ? 'border-sky-400 bg-sky-500/20 text-white'
                            : isActive
                              ? 'border-sky-200/12 bg-slate-900/85 text-slate-100 hover:border-sky-300/40 hover:bg-slate-800/90'
                              : 'border-slate-700/50 bg-slate-950/65 text-slate-400 hover:border-amber-400/35 hover:text-slate-200'
                        }`}
                        title={
                          isActive
                            ? `${entry.bioSummary}（點擊鎖定追蹤）`
                            : `${entry.scheduleHint}（點擊切換至該季節與時段並追蹤）`
                        }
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
                            <ArrowUpRight className="w-3 h-3 shrink-0 text-amber-300/70 opacity-60 group-hover:opacity-100" />
                          )}
                        </div>
                        <div className="w-full truncate text-[10px] italic text-slate-400">
                          {entry.scientificName}
                        </div>
                        <div className="mt-0.5 w-full truncate text-[10px] text-sky-200/85">
                          {isActive ? entry.behavior : entry.scheduleHint}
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
                              點擊切換時令觀察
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

                {/* Time & Ocean Sliders */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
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
                  {activePreset === 'surface'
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
