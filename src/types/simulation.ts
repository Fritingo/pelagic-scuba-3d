export type ComputeMode = 'webgpu' | 'cpu';

export type QualityPreset = 'high' | 'medium' | 'eco';

export type CameraPreset =
  | 'scuba'
  | 'surface'
  | 'reef'
  | 'wreck'
  | 'manta';

export interface OceanParams {
  waveStrength: number; // 0.15 to 1.6
  sunElevation: number; // 12 to 80 degrees
  waterClarity: number; // 0.25 to 1.0
  causticsIntensity: number; // 0.0 to 1.5
  diveTorchOn: boolean;
  audioEnabled: boolean;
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
  distanceMeters: number;
  depthMeters: number;
  inCloseRange: boolean;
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
  speciesLog: MarineSpeciesEntry[];
}

export const DEFAULT_OCEAN_PARAMS: OceanParams = {
  waveStrength: 0.72,
  sunElevation: 56,
  waterClarity: 0.78,
  causticsIntensity: 1.05,
  diveTorchOn: false,
  audioEnabled: false,
};
