/**
 * Separate 4-channel temporal filtering & short-horizon prediction for AirDrums (Checkpoint 7.1):
 *   1. rawTip      — raw validated observation (zero filter lag)
 *   2. tip         — low-latency strike detection tip (raw / Alpha-Beta / One Euro / Kalman)
 *   3. smoothedTip — responsive visual rendering tip (never lags noticeably behind movement)
 *   4. predictedTip— clamped constant-velocity lookahead (visual/preselection only by default)
 *
 * Also retains a bounded recent trajectory history per stick for Motion Reversal Recovery
 * and Surface Mode camera+microphone event fusion.
 *
 * Pure TypeScript / DOM-free (Vitest & benchmark compatible).
 */

import { OneEuroFilter2D } from '@/engines/tracking/OneEuroFilter';
import type {
  ImpactFilterKind,
  StickTrackingMode,
  TrackedStick,
  TrajectorySample,
} from '@/instruments/drums/air/types';
import type { Vector2 } from '@/types';
import { clamp, isFiniteVector } from '@/utils/math';

/** Lightweight 2D Alpha-Beta filter: crisp low-lag tracking during rapid drumstrokes. */
export class AlphaBetaFilter2D {
  private initialized = false;
  private x = 0;
  private y = 0;
  private vx = 0;
  private vy = 0;
  private lastTsMs = 0;

  constructor(
    private readonly alpha = 0.72,
    private readonly beta = 0.34,
  ) {}

  update(pt: Vector2, timestampMs: number): { pos: Vector2; vel: Vector2 } {
    if (!this.initialized || !Number.isFinite(timestampMs)) {
      this.x = pt.x;
      this.y = pt.y;
      this.vx = 0;
      this.vy = 0;
      this.lastTsMs = timestampMs;
      this.initialized = true;
      return { pos: { x: this.x, y: this.y }, vel: { x: 0, y: 0 } };
    }

    const dtSec = clamp((timestampMs - this.lastTsMs) / 1000, 0, 0.25);
    if (dtSec <= 0) {
      return { pos: { x: this.x, y: this.y }, vel: { x: this.vx, y: this.vy } };
    }

    const predX = this.x + this.vx * dtSec;
    const predY = this.y + this.vy * dtSec;
    const rx = pt.x - predX;
    const ry = pt.y - predY;

    // Adaptive gain: reduce smoothing even further on fast intentional strokes
    const speed = Math.hypot(rx, ry) / Math.max(0.008, dtSec);
    const dynAlpha = speed > 1.0 ? Math.min(0.96, this.alpha + 0.18) : this.alpha;
    const dynBeta = speed > 1.0 ? Math.min(0.55, this.beta + 0.12) : this.beta;

    this.x = predX + dynAlpha * rx;
    this.y = predY + dynAlpha * ry;
    this.vx = clamp(this.vx + (dynBeta / dtSec) * rx, -10, 10);
    this.vy = clamp(this.vy + (dynBeta / dtSec) * ry, -10, 10);
    this.lastTsMs = timestampMs;

    return { pos: { x: this.x, y: this.y }, vel: { x: this.vx, y: this.vy } };
  }

  reset(): void {
    this.initialized = false;
    this.vx = 0;
    this.vy = 0;
    this.lastTsMs = 0;
  }
}

/** Minimal 2D constant-velocity Kalman filter for a single point (x, y, vx, vy). */
export class KalmanFilter2D {
  private initialized = false;
  private x = 0;
  private y = 0;
  private vx = 0;
  private vy = 0;
  private px = 1;
  private pv = 1;
  private lastTsMs = 0;

  constructor(
    private readonly processNoise = 0.08,
    private readonly measurementNoise = 0.0014,
  ) {}

  update(pt: Vector2, timestampMs: number): { pos: Vector2; vel: Vector2 } {
    if (!this.initialized || !Number.isFinite(timestampMs)) {
      this.x = pt.x;
      this.y = pt.y;
      this.vx = 0;
      this.vy = 0;
      this.px = 0.02;
      this.pv = 0.5;
      this.lastTsMs = timestampMs;
      this.initialized = true;
      return { pos: { x: this.x, y: this.y }, vel: { x: 0, y: 0 } };
    }

    const dtSec = clamp((timestampMs - this.lastTsMs) / 1000, 0, 0.25);
    if (dtSec <= 0) {
      return { pos: { x: this.x, y: this.y }, vel: { x: this.vx, y: this.vy } };
    }

    const predX = this.x + this.vx * dtSec;
    const predY = this.y + this.vy * dtSec;
    this.px += this.pv * dtSec * dtSec + this.processNoise * dtSec;
    this.pv += this.processNoise * 4 * dtSec;

    const kPos = this.px / (this.px + this.measurementNoise);
    const kVel = clamp(kPos * (0.45 / Math.max(0.008, dtSec)), 0, 6);
    const resX = pt.x - predX;
    const resY = pt.y - predY;

    this.x = predX + kPos * resX;
    this.y = predY + kPos * resY;
    this.vx = clamp(this.vx + kVel * resX * 0.22, -8, 8);
    this.vy = clamp(this.vy + kVel * resY * 0.22, -8, 8);
    this.px *= 1 - kPos;
    this.lastTsMs = timestampMs;

    return {
      pos: { x: this.x, y: this.y },
      vel: { x: this.vx, y: this.vy },
    };
  }

  predict(timestampMs: number): Vector2 {
    if (!this.initialized) return { x: 0.5, y: 0.5 };
    const dtSec = clamp((timestampMs - this.lastTsMs) / 1000, 0, 0.12);
    return {
      x: clamp(this.x + this.vx * dtSec, 0, 1),
      y: clamp(this.y + this.vy * dtSec, 0, 1),
    };
  }

  reset(): void {
    this.initialized = false;
    this.vx = 0;
    this.vy = 0;
    this.lastTsMs = 0;
  }
}

/**
 * Short-horizon constant-velocity prediction clamped by measured processing latency.
 * Returns null when confidence is low, stick is stationary, direction flips abruptly,
 * or motion is physically implausible.
 */
export function predictStickTip(
  pos: Vector2,
  vel: Vector2,
  prevVel: Vector2,
  confidence: number,
  horizonMs: number,
): { tip: Vector2; confidence: number } | null {
  if (confidence < 0.45) return null;
  const speed = Math.hypot(vel.x, vel.y);
  if (speed < 0.25 || speed > 8.5) return null;

  const prevSpeed = Math.hypot(prevVel.x, prevVel.y);
  if (prevSpeed > 0.2) {
    const dot = (vel.x * prevVel.x + vel.y * prevVel.y) / (speed * prevSpeed);
    if (dot < 0.25) return null; // sharp direction reversal invalidates constant-velocity extrapolation
  }

  const clampedSec = clamp(horizonMs, 4, 42) / 1000;
  return {
    tip: {
      x: clamp(pos.x + vel.x * clampedSec, 0, 1),
      y: clamp(pos.y + vel.y * clampedSec, 0, 1),
    },
    confidence: clamp(confidence * clamp(speed / 2.2, 0.4, 1), 0, 0.9),
  };
}

export interface StickObservation {
  tip: Vector2;
  grip?: Vector2 | null;
  direction?: Vector2;
  length?: number | null;
  confidence: number;
  trackingMode: StickTrackingMode;
  measured: boolean;
}

export interface StickTemporalOptions {
  /** Max normalized distance jump allowed between consecutive samples within 33 ms. */
  maxJumpNorm?: number;
  /** Brief visual occlusion coasting window before dropping stick entirely (ms). */
  occlusionCoastMs?: number;
  /** Gap after which filter & velocity reset cleanly (ms). */
  staleResetMs?: number;
  /** Low-latency filter strategy for impact detection channel. */
  impactFilter?: ImpactFilterKind;
  /** Legacy compatibility alias: when set to false, falls back to one-euro. */
  useKalmanForImpact?: boolean;
  /** Prediction lookahead horizon (ms), clamped against measured latency. */
  predictionHorizonMs?: number;
  /** Toggle short-horizon visual prediction. */
  enablePrediction?: boolean;
}

const MAX_TRAJECTORY_SAMPLES = 16;

interface InternalStickState {
  lastRaw: Vector2 | null;
  lastImpactTip: Vector2 | null;
  lastVel: Vector2;
  lastDir: Vector2;
  lastGrip: Vector2 | null;
  lastLength: number | null;
  lastSeenMs: number | null;
  lastConfidence: number;
  lastMode: StickTrackingMode;
  missedSinceMs: number | null;
  trajectory: TrajectorySample[];
  impactEuro: OneEuroFilter2D;
  visualEuro: OneEuroFilter2D;
  alphaBeta: AlphaBetaFilter2D;
  kalman: KalmanFilter2D;
}

function makeStickState(): InternalStickState {
  return {
    lastRaw: null,
    lastImpactTip: null,
    lastVel: { x: 0, y: 0 },
    lastDir: { x: 0, y: -1 },
    lastGrip: null,
    lastLength: null,
    lastSeenMs: null,
    lastConfidence: 0,
    lastMode: 'color-assisted',
    missedSinceMs: null,
    trajectory: [],
    // Minimal adaptive filtering for strike channel
    impactEuro: new OneEuroFilter2D({ minCutoff: 4.5, beta: 0.65, dCutoff: 2.0 }),
    // Responsive visual channel — avoids multi-frame trailing lag behind real movement
    visualEuro: new OneEuroFilter2D({ minCutoff: 3.2, beta: 0.35, dCutoff: 1.5 }),
    alphaBeta: new AlphaBetaFilter2D(0.76, 0.32),
    kalman: new KalmanFilter2D(0.12, 0.0012),
  };
}

export class StickTemporalTracker {
  private readonly states: Record<'left' | 'right', InternalStickState> = {
    left: makeStickState(),
    right: makeStickState(),
  };
  private readonly maxJumpNorm: number;
  private readonly occlusionCoastMs: number;
  private readonly staleResetMs: number;
  private impactFilter: ImpactFilterKind;
  private predictionHorizonMs: number;
  private enablePrediction: boolean;

  constructor(options: StickTemporalOptions = {}) {
    this.maxJumpNorm = options.maxJumpNorm ?? 0.56;
    this.occlusionCoastMs = options.occlusionCoastMs ?? 120;
    this.staleResetMs = options.staleResetMs ?? 240;
    this.impactFilter =
      options.impactFilter ??
      (options.useKalmanForImpact === false ? 'one-euro' : 'alpha-beta');
    this.predictionHorizonMs = options.predictionHorizonMs ?? 22;
    this.enablePrediction = options.enablePrediction ?? true;
  }

  setOptions(patch: {
    impactFilter?: ImpactFilterKind;
    predictionHorizonMs?: number;
    enablePrediction?: boolean;
  }): void {
    if (patch.impactFilter) this.impactFilter = patch.impactFilter;
    if (patch.predictionHorizonMs !== undefined) {
      this.predictionHorizonMs = clamp(patch.predictionHorizonMs, 0, 42);
    }
    if (patch.enablePrediction !== undefined) this.enablePrediction = patch.enablePrediction;
  }

  update(
    id: 'left' | 'right',
    obs: StickObservation | null,
    timestampMs: number,
  ): TrackedStick | null {
    const st = this.states[id];
    if (!Number.isFinite(timestampMs)) return null;

    // Missing observation: brief visual occlusion coasting (NEVER measured=true!)
    if (!obs || !isFiniteVector(obs.tip) || obs.confidence <= 0) {
      if (st.lastSeenMs === null || st.lastImpactTip === null) return null;
      const gapMs = timestampMs - st.lastSeenMs;
      if (gapMs > this.staleResetMs) {
        this.resetStick(id);
        return null;
      }
      if (gapMs <= this.occlusionCoastMs) {
        st.missedSinceMs = st.missedSinceMs ?? timestampMs;
        const pred =
          this.impactFilter === 'kalman'
            ? st.kalman.predict(timestampMs)
            : {
                x: clamp(st.lastImpactTip.x + st.lastVel.x * (gapMs / 1000) * 0.5, 0, 1),
                y: clamp(st.lastImpactTip.y + st.lastVel.y * (gapMs / 1000) * 0.5, 0, 1),
              };
        return {
          id,
          timestamp: timestampMs,
          grip: st.lastGrip,
          rawTip: st.lastRaw ?? pred,
          tip: pred,
          smoothedTip: pred,
          predictedTip: null,
          predictionConfidence: 0,
          trajectory: st.trajectory,
          direction: st.lastDir,
          length: st.lastLength,
          velocity: st.lastVel,
          confidence: Math.max(0, st.lastConfidence * (1 - gapMs / (this.occlusionCoastMs * 1.4))),
          trackingMode: st.lastMode,
          measured: false,
          occluded: true,
        };
      }
      this.resetStick(id);
      return null;
    }

    // Stale gap or backwards timestamp reset
    if (st.lastSeenMs !== null) {
      const dtMs = timestampMs - st.lastSeenMs;
      if (dtMs <= 0) {
        return null;
      }
      if (dtMs > this.staleResetMs) {
        this.resetStick(id);
      } else if (st.lastRaw) {
        const jumpDist = Math.hypot(obs.tip.x - st.lastRaw.x, obs.tip.y - st.lastRaw.y);
        const speedScale = Math.max(1, dtMs / 33);
        if (jumpDist > this.maxJumpNorm * speedScale && obs.confidence < 0.85) {
          st.missedSinceMs = st.missedSinceMs ?? timestampMs;
          return null;
        }
      }
    }

    const prevTip = st.lastImpactTip;
    const prevTs = st.lastSeenMs;
    const prevVel = st.lastVel;
    const wasOccluded = st.missedSinceMs !== null;
    if (wasOccluded) {
      st.impactEuro.reset();
      st.visualEuro.reset();
      st.alphaBeta.reset();
      st.kalman.reset();
      st.trajectory = [];
    }

    const rawTip: Vector2 = { x: obs.tip.x, y: obs.tip.y };
    let impactTip: Vector2;
    switch (this.impactFilter) {
      case 'raw':
        impactTip = rawTip;
        break;
      case 'one-euro':
        impactTip = st.impactEuro.filter(rawTip, timestampMs);
        break;
      case 'kalman':
        impactTip = st.kalman.update(rawTip, timestampMs).pos;
        break;
      case 'alpha-beta':
      default:
        impactTip = st.alphaBeta.update(rawTip, timestampMs).pos;
        break;
    }
    const visualTip = st.visualEuro.filter(rawTip, timestampMs);

    let vel: Vector2 = { x: 0, y: 0 };
    if (prevTip && prevTs !== null && !wasOccluded && timestampMs > prevTs) {
      const dtSec = (timestampMs - prevTs) / 1000;
      vel = {
        x: clamp((impactTip.x - prevTip.x) / dtSec, -12, 12),
        y: clamp((impactTip.y - prevTip.y) / dtSec, -12, 12),
      };
    }

    const predResult = this.enablePrediction
      ? predictStickTip(impactTip, vel, prevVel, obs.confidence, this.predictionHorizonMs)
      : null;

    st.trajectory.push({ x: impactTip.x, y: impactTip.y, timestamp: timestampMs });
    if (st.trajectory.length > MAX_TRAJECTORY_SAMPLES) {
      st.trajectory.shift();
    }

    st.lastRaw = rawTip;
    st.lastImpactTip = impactTip;
    st.lastVel = vel;
    st.lastDir = obs.direction ?? st.lastDir;
    st.lastGrip = obs.grip ?? null;
    st.lastLength = obs.length ?? null;
    st.lastSeenMs = timestampMs;
    st.lastConfidence = clamp(obs.confidence, 0, 1);
    st.lastMode = obs.trackingMode;
    st.missedSinceMs = null;

    return {
      id,
      timestamp: timestampMs,
      grip: st.lastGrip,
      rawTip,
      tip: impactTip,
      smoothedTip: visualTip,
      predictedTip: predResult?.tip ?? null,
      predictionConfidence: predResult?.confidence ?? 0,
      trajectory: st.trajectory,
      direction: st.lastDir,
      length: st.lastLength,
      velocity: vel,
      confidence: st.lastConfidence,
      trackingMode: obs.trackingMode,
      measured: obs.measured,
      occluded: false,
    };
  }

  resetStick(id: 'left' | 'right'): void {
    this.states[id] = makeStickState();
  }

  reset(): void {
    this.resetStick('left');
    this.resetStick('right');
  }
}
