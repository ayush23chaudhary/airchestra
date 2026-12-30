/**
 * Lightweight acoustic transient onset detector for Surface Drums (Checkpoint 7.1).
 * Uses short-window RMS energy, peak amplitude, energy derivative, adaptive noise floor,
 * short-term vs long-term energy ratio, crest factor (attack sharpness), and refractory
 * decay suppression so one physical tap emits exactly ONE onset event.
 *
 * Strictly DOM-free & zero allocations inside hot `processBlock()` for Vitest & AudioWorklet.
 */

import { clamp } from '@/utils/math';

export interface OnsetEvent {
  timestampMs: number;
  strength: number; // normalized [0..1]
  rms: number;
  peak: number;
  ratio: number;
  crest: number;
}

export interface OnsetConfig {
  /** Minimum absolute RMS to avoid triggering on silence. */
  minRms: number;
  /** Short/long energy ratio threshold above adaptive floor. */
  ratioThreshold: number;
  /** Minimum crest factor (peak/rms) favoring sharp percussive attacks over speech/hum. */
  minCrest: number;
  /** Refractory gate (ms) preventing acoustic decay ring from re-triggering. */
  refractoryMs: number;
  /** Sensitivity scalar (0.5..2.0). */
  sensitivity: number;
  /** Soft/strong RMS calibration anchors. */
  softTapRms: number;
  strongTapRms: number;
}

export const DEFAULT_ONSET_CONFIG: OnsetConfig = {
  minRms: 0.025,
  ratioThreshold: 3.4,
  minCrest: 1.8,
  refractoryMs: 65,
  sensitivity: 1.0,
  softTapRms: 0.035,
  strongTapRms: 0.28,
};

export class OnsetDetector {
  private cfg: OnsetConfig;
  private noiseFloor = 0.008;
  private longAvg = 0.012;
  private prevRms = 0;
  private lastOnsetMs = -1e9;
  private speakerLeakSuppressUntilMs = 0;

  constructor(config?: Partial<OnsetConfig>) {
    this.cfg = { ...DEFAULT_ONSET_CONFIG, ...config };
  }

  updateConfig(patch: Partial<OnsetConfig>): void {
    this.cfg = { ...this.cfg, ...patch };
  }

  getNoiseFloor(): number {
    return this.noiseFloor;
  }

  /** Brief mute window when app itself triggers loud drum playback (reduces speaker leakage hits). */
  notifyPlaybackSpike(nowMs: number, windowMs = 45): void {
    this.speakerLeakSuppressUntilMs = Math.max(this.speakerLeakSuppressUntilMs, nowMs + windowMs);
  }

  processBlock(samples: Float32Array | number[], timestampMs: number): OnsetEvent | null {
    const n = samples.length;
    if (n === 0) return null;

    let sumSq = 0;
    let peak = 0;
    for (let i = 0; i < n; i++) {
      const s = samples[i]!;
      const abs = s < 0 ? -s : s;
      sumSq += s * s;
      if (abs > peak) peak = abs;
    }
    const rms = Math.sqrt(sumSq / n);
    const derivative = rms - this.prevRms;
    this.prevRms = rms;

    // Track adaptive noise floor gently (fast down, very slow up)
    if (rms < this.noiseFloor) {
      this.noiseFloor = this.noiseFloor * 0.85 + rms * 0.15;
    } else if (rms < this.noiseFloor * 2.5) {
      this.noiseFloor = this.noiseFloor * 0.992 + rms * 0.008;
    }

    const baseFloor = Math.max(this.noiseFloor, 0.004);
    const ratio = rms / Math.max(this.longAvg, baseFloor);
    const crest = rms > 1e-6 ? peak / rms : 0;

    // Slowly track background long-term energy
    this.longAvg = this.longAvg * 0.96 + rms * 0.04;

    if (timestampMs < this.speakerLeakSuppressUntilMs) {
      return null;
    }
    if (timestampMs - this.lastOnsetMs < this.cfg.refractoryMs) {
      return null;
    }

    const effMinRms = this.cfg.minRms / clamp(this.cfg.sensitivity, 0.5, 2.0);
    const effRatio = this.cfg.ratioThreshold / clamp(this.cfg.sensitivity, 0.65, 1.8);

    const isSharpTransient =
      rms >= effMinRms &&
      ratio >= effRatio &&
      derivative > effMinRms * 0.45 &&
      crest >= this.cfg.minCrest;

    if (!isSharpTransient) return null;

    this.lastOnsetMs = timestampMs;
    const strength = clamp(
      (rms - this.cfg.softTapRms) / Math.max(0.02, this.cfg.strongTapRms - this.cfg.softTapRms),
      0.16,
      1.0,
    );

    return {
      timestampMs,
      strength,
      rms,
      peak,
      ratio,
      crest,
    };
  }

  calibrateNoiseFloor(rmsSamples: readonly number[]): void {
    if (rmsSamples.length === 0) return;
    const avg = rmsSamples.reduce((a, b) => a + b, 0) / rmsSamples.length;
    this.noiseFloor = clamp(avg * 1.4, 0.004, 0.08);
    this.longAvg = Math.max(this.longAvg, this.noiseFloor * 1.3);
  }

  reset(): void {
    this.noiseFloor = 0.008;
    this.longAvg = 0.012;
    this.prevRms = 0;
    this.lastOnsetMs = -1e9;
    this.speakerLeakSuppressUntilMs = 0;
  }
}
