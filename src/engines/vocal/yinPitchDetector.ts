/**
 * YIN fundamental frequency estimator for local vocal pitch analysis.
 * Based on de Cheveigné & Kawahara (2002): difference function, cumulative mean
 * normalized difference (CMNDF), absolute threshold, and parabolic interpolation.
 *
 * Pure TypeScript — zero DOM dependencies — fully testable on synthetic waveforms.
 */

export interface YinPitchResult {
  frequencyHz: number | null;
  confidence: number;
  rms: number;
  voiced: boolean;
}

export interface YinOptions {
  minFreqHz?: number;
  maxFreqHz?: number;
  rmsThreshold?: number;
  yinThreshold?: number;
  confidenceThreshold?: number;
}

/**
 * Signed deviation in cents from `expectedHz`:
 *   cents = 1200 * log2(detectedHz / expectedHz)
 * Positive = sharp, negative = flat.
 */
export function centsDeviation(detectedHz: number, expectedHz: number): number {
  if (
    !Number.isFinite(detectedHz) ||
    !Number.isFinite(expectedHz) ||
    detectedHz <= 0 ||
    expectedHz <= 0
  ) {
    return 0;
  }
  return 1200 * Math.log2(detectedHz / expectedHz);
}

/**
 * Estimates fundamental pitch from a mono Float32Array time-domain buffer using YIN.
 */
export function detectPitchYin(
  buffer: Float32Array,
  sampleRate: number,
  options?: YinOptions,
): YinPitchResult {
  const minFreqHz = options?.minFreqHz ?? 70; // ~C#2
  const maxFreqHz = options?.maxFreqHz ?? 1100; // ~C#6
  const rmsThreshold = options?.rmsThreshold ?? 0.012;
  const yinThreshold = options?.yinThreshold ?? 0.14;
  const confidenceThreshold = options?.confidenceThreshold ?? 0.72;

  const n = buffer.length;
  if (n < 64 || !Number.isFinite(sampleRate) || sampleRate <= 0) {
    return { frequencyHz: null, confidence: 0, rms: 0, voiced: false };
  }

  // Silence gating via RMS
  let sumSq = 0;
  for (let i = 0; i < n; i++) {
    const s = buffer[i] ?? 0;
    sumSq += s * s;
  }
  const rms = Math.sqrt(sumSq / n);
  if (!Number.isFinite(rms) || rms < rmsThreshold) {
    return { frequencyHz: null, confidence: 0, rms, voiced: false };
  }

  const maxTau = Math.min(Math.floor(n / 2), Math.floor(sampleRate / minFreqHz));
  const minTau = Math.max(2, Math.floor(sampleRate / maxFreqHz));
  if (maxTau <= minTau + 2) {
    return { frequencyHz: null, confidence: 0, rms, voiced: false };
  }

  // 1. Difference function d(tau)
  const cmndf = new Float32Array(maxTau + 1);
  cmndf[0] = 1;
  let runningSum = 0;

  for (let tau = 1; tau <= maxTau; tau++) {
    let diff = 0;
    const limit = maxTau;
    for (let i = 0; i < limit; i++) {
      const delta = (buffer[i] ?? 0) - (buffer[i + tau] ?? 0);
      diff += delta * delta;
    }
    runningSum += diff;
    // 2. Cumulative mean normalized difference function d'(tau)
    cmndf[tau] = runningSum > 0 ? (diff * tau) / runningSum : 1;
  }

  // 3. Absolute threshold — pick first local dip below threshold to guard against octave errors
  let bestTau = -1;
  for (let tau = minTau; tau < maxTau; tau++) {
    if (cmndf[tau]! < yinThreshold) {
      while (tau + 1 < maxTau && cmndf[tau + 1]! < cmndf[tau]!) {
        tau += 1;
      }
      bestTau = tau;
      break;
    }
  }

  // Fallback to global minimum within valid lag range
  if (bestTau === -1) {
    let minVal = 1;
    for (let tau = minTau; tau < maxTau; tau++) {
      if (cmndf[tau]! < minVal) {
        minVal = cmndf[tau]!;
        bestTau = tau;
      }
    }
  }

  if (bestTau <= 0) {
    return { frequencyHz: null, confidence: 0, rms, voiced: false };
  }

  const confidence = Math.max(0, Math.min(1, 1 - (cmndf[bestTau] ?? 1)));
  if (confidence < confidenceThreshold) {
    return { frequencyHz: null, confidence, rms, voiced: false };
  }

  // 4. Parabolic interpolation around bestTau for sub-sample accuracy
  let refinedTau = bestTau;
  if (bestTau > minTau && bestTau < maxTau) {
    const s0 = cmndf[bestTau - 1]!;
    const s1 = cmndf[bestTau]!;
    const s2 = cmndf[bestTau + 1]!;
    const denom = 2 * (2 * s1 - s2 - s0);
    if (Math.abs(denom) > 1e-6) {
      const shift = (s2 - s0) / denom;
      if (Math.abs(shift) < 1) {
        refinedTau = bestTau + shift;
      }
    }
  }

  const frequencyHz = sampleRate / refinedTau;
  if (!Number.isFinite(frequencyHz) || frequencyHz < minFreqHz || frequencyHz > maxFreqHz) {
    return { frequencyHz: null, confidence: 0, rms, voiced: false };
  }

  return { frequencyHz, confidence, rms, voiced: true };
}

/**
 * Small rolling median smoother to suppress transient pitch spikes & octave flickers.
 */
export class PitchSmoother {
  private readonly history: number[] = [];
  private readonly maxSize: number;

  constructor(windowSize = 5) {
    this.maxSize = Math.max(1, windowSize);
  }

  push(freqHz: number | null): number | null {
    if (freqHz === null || !Number.isFinite(freqHz)) {
      if (this.history.length > 0) this.history.shift();
      return null;
    }
    this.history.push(freqHz);
    if (this.history.length > this.maxSize) {
      this.history.shift();
    }
    const sorted = [...this.history].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted[mid] ?? null;
  }

  reset(): void {
    this.history.length = 0;
  }
}
