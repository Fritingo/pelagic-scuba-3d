/**
 * 100% Procedural Web Audio Underwater Hydrophone & Scuba Regulator Synthesizer.
 * Generates zero-asset realistic ocean ambience, depth-filtered current wash,
 * rhythmic scuba regulator breathing + bubbling exhalation, and distant whale harmonics.
 */
export class UnderwaterAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambientFilter: BiquadFilterNode | null = null;
  private ambientGain: GainNode | null = null;
  private enabled = false;
  private breathTimer = 1.4;
  private whaleTimer = 9.0;

  setEnabled(next: boolean): void {
    this.enabled = next;
    if (next) {
      this.ensureInitialized();
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(0.42, this.ctx.currentTime, 0.25);
      }
    } else if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(0.0, this.ctx.currentTime, 0.2);
    }
  }

  private ensureInitialized(): void {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = 0.0;
    master.connect(ctx.destination);
    this.masterGain = master;

    // Generate 3 seconds of pink-ish brown noise for continuous ocean swell & hydrophone rumble
    const bufferSize = ctx.sampleRate * 3;
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.03 * white) / 1.03;
      data[i] = lastOut * 3.2;
    }

    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = noiseBuffer;
    noiseSource.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 260;
    filter.Q.value = 0.8;
    this.ambientFilter = filter;

    const ambGain = ctx.createGain();
    ambGain.gain.value = 0.45;
    this.ambientGain = ambGain;

    noiseSource.connect(filter);
    filter.connect(ambGain);
    ambGain.connect(master);
    noiseSource.start();
  }

  /**
   * Called each frame; returns true on the exact tick a scuba exhalation burst begins
   * so visual bubbles can synchronize with audio.
   */
  update(dt: number, depthMeters: number, isUnderwater: boolean): boolean {
    let triggerExhaleVisual = false;

    // Advance breath cycle even when muted so visual scuba bubbles breathe naturally!
    if (isUnderwater) {
      this.breathTimer -= dt;
      if (this.breathTimer <= 0) {
        this.breathTimer = 4.6 + Math.random() * 0.9;
        triggerExhaleVisual = true;
        if (this.enabled) {
          this.playScubaExhale(depthMeters);
        }
      }
    }

    if (!this.enabled || !this.ctx || !this.ambientFilter || !this.ambientGain) {
      return triggerExhaleVisual;
    }

    const now = this.ctx.currentTime;
    // Muffle high frequencies rapidly when submerging underwater
    const targetCutoff = isUnderwater
      ? Math.max(115, 320 - depthMeters * 9.5)
      : 920;
    const targetVol = isUnderwater ? 0.5 : 0.28;

    this.ambientFilter.frequency.setTargetAtTime(targetCutoff, now, 0.25);
    this.ambientGain.gain.setTargetAtTime(targetVol, now, 0.25);

    if (isUnderwater && depthMeters > 4.5) {
      this.whaleTimer -= dt;
      if (this.whaleTimer <= 0) {
        this.whaleTimer = 16 + Math.random() * 12;
        this.playDistantWhaleCall();
      }
    }

    return triggerExhaleVisual;
  }

  private playScubaExhale(depthMeters: number): void {
    if (!this.ctx || !this.masterGain) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // Cluster of rising bubble pops (10 short resonant sine sweeps)
    const popCount = 11;
    for (let i = 0; i < popCount; i++) {
      const start = now + i * 0.085 + Math.random() * 0.04;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const baseFreq = 220 + Math.random() * 340 - Math.min(80, depthMeters * 2.5);

      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq, start);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.85, start + 0.09);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.065 + Math.random() * 0.04, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.11);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(start);
      osc.stop(start + 0.13);
    }
  }

  private playDistantWhaleCall(): void {
    if (!this.ctx || !this.masterGain) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const oscHarm = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sine';
    oscHarm.type = 'triangle';

    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(218, now + 1.4);
    osc.frequency.exponentialRampToValueAtTime(124, now + 3.8);

    oscHarm.frequency.setValueAtTime(290, now);
    oscHarm.frequency.exponentialRampToValueAtTime(436, now + 1.4);
    oscHarm.frequency.exponentialRampToValueAtTime(248, now + 3.8);

    filter.type = 'lowpass';
    filter.frequency.value = 340;

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.045, now + 0.9);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 4.1);

    osc.connect(filter);
    oscHarm.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    osc.start(now);
    oscHarm.start(now);
    osc.stop(now + 4.2);
    oscHarm.stop(now + 4.2);
  }

  playSurfaceSplash(): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    for (let i = 0; i < 4; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = now + i * 0.04;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(340 + i * 90, t);
      osc.frequency.exponentialRampToValueAtTime(160, t + 0.14);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.exponentialRampToValueAtTime(0.08, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.18);
    }
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.masterGain = null;
      this.ambientFilter = null;
      this.ambientGain = null;
    }
  }
}
