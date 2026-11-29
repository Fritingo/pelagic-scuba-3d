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
} from 'lucide-react';
import type {
  CameraPreset,
  ComputeMode,
  DiveTelemetry,
  EngineCapabilities,
  OceanParams,
  QualityPreset,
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
  onUpdateParams: (patch: Partial<OceanParams>) => void;
  onDropRipple: () => void;
}

type DockTab = 'dive' | 'log' | 'engine' | 'ocean';

const CAMERA_PRESETS: { id: CameraPreset; label: string }[] = [
  { id: 'scuba', label: '自由潛游' },
  { id: 'surface', label: '海面觀察' },
  { id: 'reef', label: '珊瑚礁園' },
  { id: 'wreck', label: '沉船探險' },
  { id: 'manta', label: '鬼蝠魟跟拍' },
];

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
  onUpdateParams,
  onDropRipple,
}) => {
  const [activeTab, setActiveTab] = useState<DockTab>('log');

  const depthStateText = telemetry.isUnderwater
    ? `水下 ${telemetry.depthMeters.toFixed(1)} m`
    : '海面 0.0 m';

  const closeCount = telemetry.speciesLog.filter((s) => s.inCloseRange).length;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between">
      {/* Minimal Top-Left Dive Header — Unboxed Typographic Metadata (No Pills, No Pulsing Dots) */}
      <header className="pointer-events-auto flex items-start justify-between gap-3 px-5 pt-4 sm:px-7 sm:pt-5">
        <div
          className="rounded-xl px-4 py-2.5 border border-sky-200/15"
          style={{ backgroundColor: 'rgba(5, 16, 28, 0.78)' }}
        >
          <div className="flex items-baseline gap-3">
            <h1 className="text-base font-bold tracking-wide text-slate-50 whitespace-nowrap">
              PELAGIC
            </h1>
            <span className="text-xs font-medium text-sky-200/75 whitespace-nowrap">
              水肺潛水與海洋生態模擬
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
            className="flex items-center gap-3 rounded-xl px-3.5 py-2 border border-sky-400/35"
            style={{ backgroundColor: 'rgba(5, 18, 32, 0.86)' }}
          >
            <div className="text-right">
              <div className="text-[11px] text-sky-300">鏡頭鎖定追蹤中 · 拖曳環繞 / 滾輪縮放</div>
              <div className="text-xs font-semibold text-slate-50 whitespace-nowrap">
                {telemetry.lockedTargetName}
              </div>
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
              style={{ backgroundColor: 'rgba(5, 16, 28, 0.76)' }}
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
          className={`pointer-events-auto w-full max-w-[940px] rounded-xl border border-sky-200/15 transition-all duration-200 ${
            dockCollapsed
              ? 'opacity-0 translate-y-6 pointer-events-none h-0 overflow-hidden border-0 p-0'
              : 'opacity-100 translate-y-0 px-4 py-3'
          }`}
          style={{ backgroundColor: 'rgba(5, 16, 28, 0.88)' }}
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
                <span>觀測日誌 ({telemetry.speciesLog.length})</span>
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
                <span>潛水與視角</span>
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
                <span>運算引擎 (WebGPU / CPU)</span>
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
                <span>海洋環境</span>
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
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>
                    已偵測 {telemetry.speciesLog.length} 個生態目標 · 近距離 {closeCount} 個 · 點擊任一生物自動鎖定鏡頭追蹤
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

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-1.5 max-h-[126px] overflow-y-auto pr-0.5">
                  {telemetry.speciesLog.map((entry) => {
                    const isLocked = telemetry.lockedTargetId === entry.id;
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => onLockTarget(entry.id)}
                        className={`group flex flex-col items-start rounded-lg border px-2.5 py-1.5 text-left transition-colors ${
                          isLocked
                            ? 'border-sky-400 bg-sky-500/20 text-white'
                            : 'border-sky-200/10 bg-slate-900/85 text-slate-200 hover:border-sky-300/35 hover:bg-slate-800/90'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-1">
                          <span className="text-xs font-semibold truncate">
                            {entry.commonName}
                          </span>
                          <Crosshair
                            className={`w-3 h-3 shrink-0 transition-opacity ${
                              isLocked
                                ? 'text-sky-300 opacity-100'
                                : 'text-slate-400 opacity-40 group-hover:opacity-100'
                            }`}
                          />
                        </div>
                        <div className="w-full truncate text-[10px] italic text-slate-400">
                          {entry.scientificName}
                        </div>
                        <div className="mt-1 flex w-full items-center justify-between text-[10px] font-mono-tabular text-slate-300">
                          <span className={entry.inCloseRange ? 'text-teal-300' : 'text-slate-400'}>
                            {entry.distanceMeters.toFixed(1)}m
                          </span>
                          <span className="text-slate-500">·</span>
                          <span>深 {entry.depthMeters.toFixed(1)}m</span>
                          {isLocked && (
                            <span className="text-sky-300 font-sans font-medium">追蹤中</span>
                          )}
                        </div>
                      </button>
                    );
                  })}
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

            {activeTab === 'ocean' && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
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
                    onChange={(e) => onUpdateParams({ waveStrength: parseFloat(e.target.value) })}
                    className="dive-slider w-full"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-300">太陽仰角</span>
                    <span className="font-mono-tabular text-sky-300">
                      {Math.round(params.sunElevation)}°
                    </span>
                  </div>
                  <input
                    type="range"
                    min={14}
                    max={78}
                    step={1}
                    value={params.sunElevation}
                    onChange={(e) => onUpdateParams({ sunElevation: parseFloat(e.target.value) })}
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
                    onChange={(e) => onUpdateParams({ waterClarity: parseFloat(e.target.value) })}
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
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
