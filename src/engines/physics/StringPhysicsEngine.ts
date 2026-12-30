import type { PluckEvent } from '@/types';
import { clamp } from '@/utils/math';

const MODE_COUNT = 6;
const MAX_MODE_AMPLITUDE = 0.085; // Normalized perpendicular offset cap

interface StringModeState {
  amplitude: number;
  phase: number;
  angularFreq: number;
  damping: number;
  elapsedSec: number;
}

interface ActiveImpact {
  position: number;
  intensity: number;
  ageSec: number;
}

interface StringVibrationState {
  modes: StringModeState[];
  active: boolean;
  lastUpdateMs: number | null;
  baseDamping: number;
  visualAmplitude: number;
  lastFrequencyHz: number;
  lastImpact: ActiveImpact | null;
  lastPluckAgeSec: number;
}

/**
 * Multi-string damped modal physics engine.
 *
 * Each string maintains completely independent vibration modes:
 *   y(u, t) = sum_{n=1..6} A_n * sin(n * pi * u) * cos(omega_n * t) * exp(-damping_n * t)
 *
 * Optimizations:
 * - Strings that have returned to rest (`active === false`) are skipped in update() and sampleProfile().
 * - `syncStrings(ids)` prunes obsolete strings cleanly on instrument switch.
 * - Uses perceptually slowed visual frequency (11.5 * sqrt(f / 220)) to avoid display aliasing.
 */
export class StringPhysicsEngine {
  private readonly strings = new Map<string, StringVibrationState>();
  private activeCount = 0;

  get activeVibrationCount(): number {
    return this.activeCount;
  }

  private computeVisualFundamental(musicalFreqHz: number): number {
    const safeFreq = clamp(musicalFreqHz, 65, 1200);
    return 11.5 * Math.sqrt(safeFreq / 220);
  }

  private getOrCreate(stringId: string, frequencyHz = 220, damping = 2.2): StringVibrationState {
    let st = this.strings.get(stringId);
    if (!st) {
      const vf = this.computeVisualFundamental(frequencyHz);
      const modes: StringModeState[] = [];
      for (let n = 1; n <= MODE_COUNT; n++) {
        modes.push({
          amplitude: 0,
          phase: 0,
          angularFreq: 2 * Math.PI * vf * n,
          damping: damping * (1 + (n - 1) * 0.42),
          elapsedSec: 0,
        });
      }
      st = {
        modes,
        active: false,
        lastUpdateMs: null,
        baseDamping: damping,
        visualAmplitude: 1.0,
        lastFrequencyHz: frequencyHz,
        lastImpact: null,
        lastPluckAgeSec: Number.POSITIVE_INFINITY,
      };
      this.strings.set(stringId, st);
    }
    return st;
  }

  syncStrings(ids: readonly string[]): void {
    const keep = new Set(ids);
    for (const id of this.strings.keys()) {
      if (!keep.has(id)) {
        this.strings.delete(id);
      }
    }
  }

  configureString(
    stringId: string,
    options: { damping?: number; visualAmplitude?: number; frequencyHz?: number },
  ): void {
    const st = this.getOrCreate(stringId, options.frequencyHz, options.damping);
    if (options.damping !== undefined && Number.isFinite(options.damping)) {
      st.baseDamping = clamp(options.damping, 0.5, 8.0);
      for (let n = 1; n <= MODE_COUNT; n++) {
        st.modes[n - 1]!.damping = st.baseDamping * (1 + (n - 1) * 0.42);
      }
    }
    if (options.visualAmplitude !== undefined && Number.isFinite(options.visualAmplitude)) {
      st.visualAmplitude = clamp(options.visualAmplitude, 0.15, 2.5);
    }
    if (options.frequencyHz !== undefined && Number.isFinite(options.frequencyHz)) {
      st.lastFrequencyHz = options.frequencyHz;
      const vf = this.computeVisualFundamental(options.frequencyHz);
      for (let n = 1; n <= MODE_COUNT; n++) {
        st.modes[n - 1]!.angularFreq = 2 * Math.PI * vf * n;
      }
    }
  }

  excite(event: PluckEvent, visualScale = 1.0): void {
    const st = this.getOrCreate(event.stringId, event.frequencyHz, event.damping);
    if (Math.abs(event.frequencyHz - st.lastFrequencyHz) > 0.1) {
      this.configureString(event.stringId, { frequencyHz: event.frequencyHz });
    }
    if (Number.isFinite(event.damping) && Math.abs(event.damping - st.baseDamping) > 0.05) {
      this.configureString(event.stringId, { damping: event.damping });
    }

    // Advance only this string's state to event timestamp.
    if (st.lastUpdateMs !== null && event.timestamp > st.lastUpdateMs) {
      const dtSec = Math.min((event.timestamp - st.lastUpdateMs) / 1000, 0.1);
      this.advanceString(st, dtSec);
    }

    const p = clamp(event.position, 0.02, 0.98);
    const vel = clamp(event.velocity, 0.05, 1.0);
    const dir = event.direction;
    const scale = clamp(visualScale, 0.1, 1.5);

    for (let n = 1; n <= MODE_COUNT; n++) {
      const mode = st.modes[n - 1]!;
      const env = Math.exp(-mode.damping * mode.elapsedSec);
      const currentDisp =
        mode.amplitude * env * Math.cos(mode.angularFreq * mode.elapsedSec + mode.phase);

      const spatialWeight = Math.sin(n * Math.PI * p) / Math.pow(n, 1.35);
      const impulse = dir * vel * 0.064 * st.visualAmplitude * scale * spatialWeight;

      const combined = clamp(currentDisp + impulse, -MAX_MODE_AMPLITUDE, MAX_MODE_AMPLITUDE);
      mode.amplitude = combined;
      mode.phase = 0;
      mode.elapsedSec = 0;
    }

    st.active = true;
    st.lastUpdateMs = event.timestamp;
    st.lastPluckAgeSec = 0;
    st.lastImpact = {
      position: p,
      intensity: vel,
      ageSec: 0,
    };
  }

  private advanceString(st: StringVibrationState, dtSec: number): void {
    let anyModeActive = false;
    for (let i = 0; i < MODE_COUNT; i++) {
      const mode = st.modes[i]!;
      if (Math.abs(mode.amplitude) > 1e-6) {
        mode.elapsedSec += dtSec;
        if (Math.abs(mode.amplitude * Math.exp(-mode.damping * mode.elapsedSec)) < 1e-5) {
          mode.amplitude = 0;
          mode.elapsedSec = 0;
        } else {
          anyModeActive = true;
        }
      }
    }

    if (st.lastImpact) {
      st.lastImpact.ageSec += dtSec;
      if (st.lastImpact.ageSec > 0.55) {
        st.lastImpact = null;
      }
    }
    if (Number.isFinite(st.lastPluckAgeSec)) {
      st.lastPluckAgeSec += dtSec;
      if (st.lastPluckAgeSec > 1.2) {
        st.lastPluckAgeSec = Number.POSITIVE_INFINITY;
      }
    }

    st.active = anyModeActive || st.lastImpact !== null || Number.isFinite(st.lastPluckAgeSec);
  }

  update(nowMs: number): void {
    if (!Number.isFinite(nowMs)) return;

    let active = 0;
    for (const st of this.strings.values()) {
      if (!st.active) {
        st.lastUpdateMs = nowMs;
        continue;
      }
      if (st.lastUpdateMs === null) {
        st.lastUpdateMs = nowMs;
        active += 1;
        continue;
      }
      const rawDtMs = nowMs - st.lastUpdateMs;
      if (rawDtMs <= 0) {
        active += 1;
        continue;
      }
      const dtSec = Math.min(rawDtMs / 1000, 0.1);
      st.lastUpdateMs = nowMs;
      this.advanceString(st, dtSec);
      if (st.active) active += 1;
    }
    this.activeCount = active;
  }

  isActive(stringId: string): boolean {
    return this.strings.get(stringId)?.active ?? false;
  }

  sampleAt(stringId: string, u: number): number {
    const st = this.strings.get(stringId);
    if (!st || !st.active) return 0;
    const clampedU = clamp(u, 0, 1);
    if (clampedU === 0 || clampedU === 1) return 0;

    let sum = 0;
    for (let n = 1; n <= MODE_COUNT; n++) {
      const mode = st.modes[n - 1]!;
      if (mode.amplitude === 0) continue;
      const env = Math.exp(-mode.damping * mode.elapsedSec);
      sum +=
        mode.amplitude *
        env *
        Math.sin(n * Math.PI * clampedU) *
        Math.cos(mode.angularFreq * mode.elapsedSec + mode.phase);
    }
    return sum;
  }

  sampleProfile(stringId: string, out: Float32Array): void {
    const len = out.length;
    if (len === 0) return;
    const st = this.strings.get(stringId);
    if (!st || !st.active) {
      out.fill(0);
      return;
    }

    const denom = Math.max(1, len - 1);
    for (let i = 0; i < len; i++) {
      if (i === 0 || i === len - 1) {
        out[i] = 0;
        continue;
      }
      const u = i / denom;
      let sum = 0;
      for (let n = 1; n <= MODE_COUNT; n++) {
        const mode = st.modes[n - 1]!;
        if (mode.amplitude === 0) continue;
        const env = Math.exp(-mode.damping * mode.elapsedSec);
        sum +=
          mode.amplitude *
          env *
          Math.sin(n * Math.PI * u) *
          Math.cos(mode.angularFreq * mode.elapsedSec + mode.phase);
      }
      out[i] = sum;
    }
  }

  getEnergy(stringId: string): number {
    const st = this.strings.get(stringId);
    if (!st || !st.active) return 0;
    let sumSq = 0;
    for (let i = 0; i < MODE_COUNT; i++) {
      const mode = st.modes[i]!;
      if (mode.amplitude === 0) continue;
      const a = mode.amplitude * Math.exp(-mode.damping * mode.elapsedSec);
      sumSq += a * a;
    }
    return clamp(Math.sqrt(sumSq) / 0.052, 0, 1);
  }

  getLastImpact(stringId: string): ActiveImpact | null {
    return this.strings.get(stringId)?.lastImpact ?? null;
  }

  getLabelFlash(stringId: string): number {
    const st = this.strings.get(stringId);
    if (!st || !Number.isFinite(st.lastPluckAgeSec)) return 0;
    return clamp(1 - st.lastPluckAgeSec / 0.9, 0, 1);
  }

  reset(): void {
    for (const st of this.strings.values()) {
      for (const mode of st.modes) {
        mode.amplitude = 0;
        mode.elapsedSec = 0;
      }
      st.active = false;
      st.lastUpdateMs = null;
      st.lastImpact = null;
      st.lastPluckAgeSec = Number.POSITIVE_INFINITY;
    }
    this.activeCount = 0;
  }
}
