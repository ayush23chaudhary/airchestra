import { OneEuroFilter1D } from '@/engines/tracking/OneEuroFilter';

export type PinchState =
  | 'OPEN'
  | 'PINCH_CANDIDATE'
  | 'PINCHED'
  | 'RELEASE_CANDIDATE'
  | 'RELEASED'
  | 'TRACKING_LOST';

export interface PinchConfig {
  /** Starting calibration threshold: normalized thumb-index ratio to start pinching. */
  activationRatio: number;
  /** Starting calibration threshold: normalized ratio required to release pinch. */
  releaseRatio: number;
  /** Milliseconds ratio must remain below activationRatio before confirming PINCHED. */
  confirmMs: number;
  /** Milliseconds ratio must remain above releaseRatio before confirming RELEASED. */
  releaseConfirmMs: number;
}

export const DEFAULT_PINCH_CONFIG: PinchConfig = {
  activationRatio: 0.25,
  releaseRatio: 0.4,
  confirmMs: 55,
  releaseConfirmMs: 45,
};

export interface PinchSampleResult {
  state: PinchState;
  rawRatio: number;
  filteredRatio: number;
  /** 0 = open, 1 = confirmed pinch (used for closing ring visual indicator). */
  progress: number;
  transitioned: 'started' | 'ended' | 'cancelled' | null;
}

/**
 * Scale-invariant pinch state machine with hysteresis and timestamp-based confirmation.
 * Independent instance should be maintained per persistent hand ID.
 */
export class PinchDetector {
  private config: PinchConfig;
  private readonly ratioFilter = new OneEuroFilter1D({
    minCutoff: 2.2,
    beta: 0.06,
    dCutoff: 1.0,
  });

  private state: PinchState = 'OPEN';
  private candidateSinceMs: number | null = null;
  private lastRawRatio = 1;
  private lastFilteredRatio = 1;

  constructor(config: Partial<PinchConfig> = {}) {
    this.config = { ...DEFAULT_PINCH_CONFIG, ...config };
  }

  getConfig(): PinchConfig {
    return { ...this.config };
  }

  setConfig(patch: Partial<PinchConfig>): void {
    const nextAct =
      patch.activationRatio !== undefined && Number.isFinite(patch.activationRatio)
        ? Math.max(0.12, Math.min(0.6, patch.activationRatio))
        : this.config.activationRatio;
    const nextRel =
      patch.releaseRatio !== undefined && Number.isFinite(patch.releaseRatio)
        ? Math.max(nextAct + 0.06, Math.min(0.9, patch.releaseRatio))
        : Math.max(nextAct + 0.06, this.config.releaseRatio);
    this.config = {
      activationRatio: nextAct,
      releaseRatio: nextRel,
      confirmMs:
        patch.confirmMs !== undefined && Number.isFinite(patch.confirmMs)
          ? Math.max(0, patch.confirmMs)
          : this.config.confirmMs,
      releaseConfirmMs:
        patch.releaseConfirmMs !== undefined && Number.isFinite(patch.releaseConfirmMs)
          ? Math.max(0, patch.releaseConfirmMs)
          : this.config.releaseConfirmMs,
    };
  }

  getState(): PinchState {
    return this.state;
  }

  getLastRatios(): { rawRatio: number; filteredRatio: number } {
    return { rawRatio: this.lastRawRatio, filteredRatio: this.lastFilteredRatio };
  }

  update(rawRatio: number, palmScale: number, timestampMs: number): PinchSampleResult {
    if (
      !Number.isFinite(rawRatio) ||
      !Number.isFinite(palmScale) ||
      palmScale <= 0.02 ||
      !Number.isFinite(timestampMs)
    ) {
      return this.notifyLost();
    }

    const filtered = this.ratioFilter.filter(rawRatio, timestampMs);
    this.lastRawRatio = rawRatio;
    this.lastFilteredRatio = filtered;

    const { activationRatio, releaseRatio, confirmMs, releaseConfirmMs } = this.config;
    let transitioned: PinchSampleResult['transitioned'] = null;

    if (this.state === 'TRACKING_LOST' || this.state === 'RELEASED') {
      this.state = 'OPEN';
      this.candidateSinceMs = null;
    }

    switch (this.state) {
      case 'OPEN': {
        if (filtered <= activationRatio) {
          if (confirmMs <= 0) {
            this.state = 'PINCHED';
            transitioned = 'started';
          } else {
            this.state = 'PINCH_CANDIDATE';
            this.candidateSinceMs = timestampMs;
          }
        }
        break;
      }

      case 'PINCH_CANDIDATE': {
        if (filtered > activationRatio) {
          this.state = 'OPEN';
          this.candidateSinceMs = null;
        } else if (
          this.candidateSinceMs !== null &&
          timestampMs - this.candidateSinceMs >= confirmMs
        ) {
          this.state = 'PINCHED';
          this.candidateSinceMs = null;
          transitioned = 'started';
        }
        break;
      }

      case 'PINCHED': {
        if (filtered >= releaseRatio) {
          if (releaseConfirmMs <= 0) {
            this.state = 'RELEASED';
            transitioned = 'ended';
          } else {
            this.state = 'RELEASE_CANDIDATE';
            this.candidateSinceMs = timestampMs;
          }
        }
        break;
      }

      case 'RELEASE_CANDIDATE': {
        if (filtered < releaseRatio) {
          this.state = 'PINCHED';
          this.candidateSinceMs = null;
        } else if (
          this.candidateSinceMs !== null &&
          timestampMs - this.candidateSinceMs >= releaseConfirmMs
        ) {
          this.state = 'RELEASED';
          this.candidateSinceMs = null;
          transitioned = 'ended';
        }
        break;
      }
    }

    let progress = 0;
    if (this.state === 'PINCHED' || this.state === 'RELEASE_CANDIDATE') {
      progress = 1;
    } else if (this.state === 'PINCH_CANDIDATE' && this.candidateSinceMs !== null && confirmMs > 0) {
      progress = Math.max(0, Math.min(1, (timestampMs - this.candidateSinceMs) / confirmMs));
    }

    return {
      state: this.state,
      rawRatio,
      filteredRatio: filtered,
      progress,
      transitioned,
    };
  }

  /**
   * Tracking loss must NEVER emit an intentional release (`ended`).
   * Cancels active pinch operations safely.
   */
  notifyLost(): PinchSampleResult {
    const wasActive = this.state === 'PINCHED' || this.state === 'RELEASE_CANDIDATE';
    this.state = 'TRACKING_LOST';
    this.candidateSinceMs = null;
    this.ratioFilter.reset();
    return {
      state: this.state,
      rawRatio: this.lastRawRatio,
      filteredRatio: this.lastFilteredRatio,
      progress: 0,
      transitioned: wasActive ? 'cancelled' : null,
    };
  }

  reset(): void {
    this.state = 'OPEN';
    this.candidateSinceMs = null;
    this.ratioFilter.reset();
    this.lastRawRatio = 1;
    this.lastFilteredRatio = 1;
  }
}
