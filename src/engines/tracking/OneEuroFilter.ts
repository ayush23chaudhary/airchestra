import type { OneEuroFilterConfig, Vector2 } from '@/types';

function smoothingFactor(teSec: number, cutoffHz: number): number {
  const r = 2 * Math.PI * cutoffHz * teSec;
  return r / (r + 1);
}

class LowPassFilter {
  private initialized = false;
  private prevRaw = 0;
  private prevFiltered = 0;

  filter(value: number, alpha: number): number {
    if (!this.initialized) {
      this.initialized = true;
      this.prevRaw = value;
      this.prevFiltered = value;
      return value;
    }
    const filtered = alpha * value + (1 - alpha) * this.prevFiltered;
    this.prevRaw = value;
    this.prevFiltered = filtered;
    return filtered;
  }

  get hasLast(): boolean {
    return this.initialized;
  }

  get lastRaw(): number {
    return this.prevRaw;
  }

  get lastFiltered(): number {
    return this.prevFiltered;
  }

  reset(): void {
    this.initialized = false;
    this.prevRaw = 0;
    this.prevFiltered = 0;
  }
}

/**
 * 1D One Euro Filter (Casiez et al., CHI 2012) adapted for variable frame intervals.
 * Expects timestamps in milliseconds.
 */
export class OneEuroFilter1D {
  private readonly xFilter = new LowPassFilter();
  private readonly dxFilter = new LowPassFilter();
  private lastTimestampMs: number | null = null;
  private config: OneEuroFilterConfig;

  constructor(config: OneEuroFilterConfig) {
    this.config = { ...config };
  }

  setConfig(config: Partial<OneEuroFilterConfig>): void {
    if (config.minCutoff !== undefined && Number.isFinite(config.minCutoff) && config.minCutoff > 0) {
      this.config.minCutoff = config.minCutoff;
    }
    if (config.beta !== undefined && Number.isFinite(config.beta) && config.beta >= 0) {
      this.config.beta = config.beta;
    }
    if (config.dCutoff !== undefined && Number.isFinite(config.dCutoff) && config.dCutoff > 0) {
      this.config.dCutoff = config.dCutoff;
    }
  }

  filter(value: number, timestampMs: number): number {
    if (!Number.isFinite(value) || !Number.isFinite(timestampMs)) {
      return this.xFilter.hasLast ? this.xFilter.lastFiltered : 0;
    }

    if (this.lastTimestampMs === null || !this.xFilter.hasLast) {
      this.lastTimestampMs = timestampMs;
      return this.xFilter.filter(value, 1);
    }

    const dtMs = timestampMs - this.lastTimestampMs;
    if (dtMs <= 0) {
      // Zero or backwards timestamp: do not divide by zero or corrupt state.
      return this.xFilter.lastFiltered;
    }

    const teSec = dtMs / 1000;
    const dx = (value - this.xFilter.lastRaw) / teSec;
    const aD = smoothingFactor(teSec, this.config.dCutoff);
    const edx = this.dxFilter.filter(dx, aD);

    const cutoff = this.config.minCutoff + this.config.beta * Math.abs(edx);
    const aX = smoothingFactor(teSec, cutoff);
    this.lastTimestampMs = timestampMs;
    return this.xFilter.filter(value, aX);
  }

  reset(): void {
    this.xFilter.reset();
    this.dxFilter.reset();
    this.lastTimestampMs = null;
  }
}

/**
 * Independent 2D One Euro Filter for fingertip (x, y) stabilization.
 */
export class OneEuroFilter2D {
  private readonly filterX: OneEuroFilter1D;
  private readonly filterY: OneEuroFilter1D;

  constructor(config: OneEuroFilterConfig) {
    this.filterX = new OneEuroFilter1D(config);
    this.filterY = new OneEuroFilter1D(config);
  }

  setConfig(config: Partial<OneEuroFilterConfig>): void {
    this.filterX.setConfig(config);
    this.filterY.setConfig(config);
  }

  filter(point: Vector2, timestampMs: number): Vector2 {
    return {
      x: this.filterX.filter(point.x, timestampMs),
      y: this.filterY.filter(point.y, timestampMs),
    };
  }

  reset(): void {
    this.filterX.reset();
    this.filterY.reset();
  }
}
