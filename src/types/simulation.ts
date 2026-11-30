export type ComputeMode = 'webgpu' | 'cpu';

export type QualityPreset = 'high' | 'medium' | 'eco';

export type MaldivesSeason = 'northeast_dry' | 'southwest_monsoon';

export type TimePhase = 'dawn' | 'day' | 'dusk' | 'night';

export type BehaviorCategory =
  | 'feeding'
  | 'courtship'
  | 'cleaning'
  | 'hunting'
  | 'cruising'
  | 'breathing'
  | 'resting'
  | 'landmark';

export type CameraPreset =
  | 'scuba'
  | 'boat'
  | 'overwater'
  | 'cleaning'
  | 'bluehole'
  | 'dropoff'
  | 'surface'
  | 'reef'
  | 'wreck'
  | 'manta';

export interface OceanParams {
  waveStrength: number; // 0.15 to 1.6
  sunElevation: number; // 6 to 78 degrees
  waterClarity: number; // 0.25 to 1.0
  causticsIntensity: number; // 0.0 to 1.5
  wildlifeActivity: number; // 0.4 to 1.6 (behavior dynamism)
  diveTorchOn: boolean;
  audioEnabled: boolean;
  season: MaldivesSeason;
  useLocalTime: boolean;
  timeOfDayHours: number; // 0.0 to 23.99
}

export interface WildlifeDynamics {
  /** Periodic ocean tidal current surge (0.65..1.45), nudges shark burst/patrol rhythms */
  currentSurge: number;
  /** 0 = diver rushing fast, 1 = calm hovering (encourages cleaning hover & curious approaches) */
  diverCalmness: number;
  /** User-configurable overall behavioral dynamism (0.4..1.6) */
  activityLevel: number;
  /** World-space Hanifaru cleaning station bommie center */
  cleaningStationX: number;
  cleaningStationZ: number;
}

export interface EngineCapabilities {
  webgpuSupported: boolean;
  webgl2Supported: boolean;
  isSoftwareGl: boolean;
  activeBackendLabel: string;
  solverLabel: string;
}

export interface MarineSpeciesEntry {
  id: string;
  commonName: string;
  scientificName: string;
  category: string;
  zone: string;
  behavior: string;
  behaviorStateLabel: string;
  behaviorCategory: BehaviorCategory;
  respirationNote: string;
  maldivesEcologyFact: string;
  conservationStatus: string;
  scheduleHint: string;
  bioSummary: string;
  sizeInfo: string;
  depthRange: string;
  distanceMeters: number;
  depthMeters: number;
  inCloseRange: boolean;
  activeNow: boolean;
  abundanceCount: number;
}

export interface DiveTelemetry {
  depthMeters: number;
  pressureAta: number;
  tankBar: number;
  waterTempC: number;
  headingDeg: number;
  isUnderwater: boolean;
  fps: number;
  frameMs: number;
  nearbySpecies: string | null;
  lockedTargetId: string | null;
  lockedTargetName: string | null;
  timePhase: TimePhase;
  formattedTime: string;
  boatSpeedKnots: number;
  boatHeadingDeg: number;
  speciesLog: MarineSpeciesEntry[];
}

export function getSeasonFromMonth(month1To12: number): MaldivesSeason {
  // 5月～11月: 西南季風雨季 (Southwest Monsoon / Hulhangu)
  // 12月～4月: 東北乾季 (Northeast Monsoon / Iruvai)
  return month1To12 >= 5 && month1To12 <= 11 ? 'southwest_monsoon' : 'northeast_dry';
}

export function getTimePhase(hours: number): TimePhase {
  const h = ((hours % 24) + 24) % 24;
  if (h >= 5.0 && h < 8.0) return 'dawn';
  if (h >= 8.0 && h < 16.5) return 'day';
  if (h >= 16.5 && h < 19.0) return 'dusk';
  return 'night';
}

export function getSunElevationFromHour(hours: number): number {
  const h = ((hours % 24) + 24) % 24;
  // Tropical Maldives (near equator): sunrise ~06:00, zenith ~12:15 (74°), sunset ~18:30
  if (h >= 5.5 && h <= 18.7) {
    const t = (h - 5.5) / (18.7 - 5.5);
    return Math.max(9, Math.sin(t * Math.PI) * 74);
  }
  // Nighttime gentle moon elevation for subtle silvery surface & Snell's window sheen
  return 8;
}

export function formatHoursToClock(hours: number): string {
  const wrapped = ((hours % 24) + 24) % 24;
  const hh = Math.floor(wrapped);
  const mm = Math.floor((wrapped - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function createInitialOceanParams(): OceanParams {
  const now = new Date();
  const season = getSeasonFromMonth(now.getMonth() + 1);
  const hours = now.getHours() + now.getMinutes() / 60;
  const phase = getTimePhase(hours);
  const isDry = season === 'northeast_dry';

  return {
    waveStrength: isDry ? 0.58 : 0.92,
    sunElevation: getSunElevationFromHour(hours),
    waterClarity: isDry ? 0.88 : 0.66,
    causticsIntensity: phase === 'night' ? 0.35 : 1.08,
    wildlifeActivity: 1.0,
    diveTorchOn: phase === 'night',
    audioEnabled: false,
    season,
    useLocalTime: true,
    timeOfDayHours: hours,
  };
}
