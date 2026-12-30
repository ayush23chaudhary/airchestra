/**
 * Dual Drum Strike Recognition Engine for AirDrums (Checkpoint 7.1).
 *
 * Combines two complementary detectors sharing unified per-stick `strokeId` ownership:
 *   DETECTOR A — Continuous Surface Crossing (immediate dispatch; zero reversal wait!)
 *   DETECTOR B — Motion Reversal Recovery (catches deliberate strokes that decelerate &
 *                reverse inside a pad's bounded recovery band above/inside the visible drumhead)
 *
 * Engineering guarantees:
 * - Zero global cooldown: both sticks operate completely independently (simultaneous hits
 *   on different drums OR the same drum always register).
 * - One physical stroke = at most one hit (crossing, reversal, and Surface Mode mic fusion
 *   all share `strokeId` deduplication).
 * - Never triggers from resting, stationary jitter, horizontal sweeps, upward recovery,
 *   occlusion, tracking loss, reacquisition teleports, duplicate timestamps, or long gaps.
 * - Optional StrikeInspector records accepted hits AND rejected candidates with exact reasons.
 *
 * Pure TypeScript / DOM-free (Vitest & benchmark compatible).
 */

import { resolveArticulationFromImpact } from '@/instruments/drums/air/drumLayout';
import type { StrikeInspector } from '@/instruments/drums/air/telemetry';
import type {
  DrumPad,
  StrikeEvent,
  StrikeState,
  TrackedStick,
  VelocityCurveId,
} from '@/instruments/drums/air/types';
import type { HandLandmark, Vector2 } from '@/types';
import { clamp, isFiniteVector } from '@/utils/math';

const EPS = 1e-8;

export interface StrikeEngineConfig {
  /** Minimum aspect-corrected incoming speed (normalized units/sec). */
  minVelocity: number;
  /** Speed mapped to intensity = 1.0 (normalized units/sec). */
  strongVelocity: number;
  /** Sensitivity scalar multiplying mapped velocity. */
  sensitivity: number;
  /** Response curve shaping soft vs expressive vs strong dynamics. */
  velocityCurve: VelocityCurveId;
  /** Spatial distance above strike surface required to rearm after impact. */
  reboundClearance: number;
  /** Tiny secondary optical-bounce guard only (ms). */
  minGuardMs: number;
  /** Minimum tracking confidence required to emit a strike. */
  minConfidence: number;
  /** Aspect ratio (viewportWidth / viewportHeight) for isotropic speed math. */
  aspectRatio: number;
  /** Minimum directional alignment cos(theta) with incoming strike normal (-normal). */
  minNormalAlignment: number;
  /** Enable Detector B: Motion Reversal Recovery inside pad recovery bands. */
  enableReversalRecovery: boolean;
  /** Multiplier scaling each pad's bounded recovery band above the strike surface. */
  recoveryZoneScale: number;
  /** Minimum downward displacement (norm units) before reversal recovery can fire. */
  minReversalTravel: number;
  /** Minimum peak downward speed (norm units/sec) required for reversal recovery. */
  minReversalSpeed: number;
  /** Experimental speculative predictive audio triggering (OFF by default). */
  enablePredictiveAudio: boolean;
  /** Current hi-hat open/closed pedal state. */
  hiHatOpen: boolean;
}

export const DEFAULT_STRIKE_CONFIG: StrikeEngineConfig = {
  minVelocity: 0.34,
  strongVelocity: 2.5,
  sensitivity: 1.0,
  velocityCurve: 'expressive',
  reboundClearance: 0.036,
  minGuardMs: 18,
  minConfidence: 0.32,
  aspectRatio: 16 / 9,
  minNormalAlignment: 0.34,
  enableReversalRecovery: true,
  recoveryZoneScale: 1.0,
  minReversalTravel: 0.032,
  minReversalSpeed: 0.42,
  enablePredictiveAudio: false,
  hiHatOpen: false,
};

function curveGamma(curve: VelocityCurveId): number {
  switch (curve) {
    case 'soft':
      return 0.58;
    case 'linear':
      return 1.0;
    case 'strong':
      return 1.45;
    case 'expressive':
    default:
      return 0.78;
  }
}

export function mapStrikeVelocity(
  incomingSpeed: number,
  cfg: Pick<StrikeEngineConfig, 'minVelocity' | 'strongVelocity' | 'sensitivity' | 'velocityCurve'>,
): number {
  const minV = Number.isFinite(cfg.minVelocity) ? cfg.minVelocity : 0.34;
  const maxV =
    Number.isFinite(cfg.strongVelocity) && cfg.strongVelocity > minV
      ? cfg.strongVelocity
      : minV + 1.5;
  const norm = clamp((incomingSpeed - minV) / Math.max(EPS, maxV - minV), 0, 1);
  const curved = Math.pow(norm, curveGamma(cfg.velocityCurve)) * clamp(cfg.sensitivity, 0.4, 2.0);
  return clamp(curved, 0.12, 1.0);
}

interface StickStrikeMachine {
  state: StrikeState;
  strokeId: number;
  committedStrokeId: number | null;
  strokeStartY: number | null;
  strokePeakDownSpeed: number;
  prevVy: number;
  prevTip: Vector2 | null;
  prevTsMs: number | null;
  lastHitPadId: string | null;
  lastHitNormal: Vector2 | null;
  lastHitSurfacePt: Vector2 | null;
  lastHitTsMs: number;
  lastStrikeEvent: StrikeEvent | null;
}

function makeMachine(): StickStrikeMachine {
  return {
    state: 'RESTING',
    strokeId: 1,
    committedStrokeId: null,
    strokeStartY: null,
    strokePeakDownSpeed: 0,
    prevVy: 0,
    prevTip: null,
    prevTsMs: null,
    lastHitPadId: null,
    lastHitNormal: null,
    lastHitSurfacePt: null,
    lastHitTsMs: -1e9,
    lastStrikeEvent: null,
  };
}

interface CandidateHit {
  pad: DrumPad;
  moveT: number;
  surfaceU: number;
  impactPoint: Vector2;
  incomingSpeed: number;
  alignment: number;
  localX: number;
  localRadius: number;
  score: number;
  crossingTimestampMs: number;
}

export class DrumStrikeEngine {
  private readonly machines = new Map<string, StickStrikeMachine>();
  private config: StrikeEngineConfig;
  private inspector: StrikeInspector | null = null;
  private nextGlobalStrokeId = 1;

  constructor(config?: Partial<StrikeEngineConfig>) {
    this.config = { ...DEFAULT_STRIKE_CONFIG, ...config };
  }

  attachInspector(inspector: StrikeInspector | null): void {
    this.inspector = inspector;
  }

  updateConfig(patch: Partial<StrikeEngineConfig>): void {
    this.config = { ...this.config, ...patch };
  }

  getConfig(): StrikeEngineConfig {
    return this.config;
  }

  getStickState(stickId: string): StrikeState {
    return this.machines.get(stickId)?.state ?? 'RESTING';
  }

  getActiveStrokeId(stickId: string): number {
    return this.machines.get(stickId)?.strokeId ?? 0;
  }

  private getOrCreate(stickId: string): StickStrikeMachine {
    let m = this.machines.get(stickId);
    if (!m) {
      m = makeMachine();
      m.strokeId = this.nextGlobalStrokeId++;
      this.machines.set(stickId, m);
    }
    return m;
  }

  private logReject(
    stickId: string,
    strokeId: number,
    candidateDrum: string | null,
    confidence: number,
    velocity: number,
    displacement: number,
    impactPoint: Vector2,
    detector: 'crossing' | 'reversal-recovery' | 'predictive' | 'surface-fusion',
    armed: boolean,
    reason:
      | 'insufficient-velocity'
      | 'insufficient-travel'
      | 'outside-drum-boundary'
      | 'not-armed'
      | 'low-confidence'
      | 'stale-frame'
      | 'identity-discontinuity'
      | 'duplicate-stroke'
      | 'missing-rebound'
      | 'ambiguous-target'
      | 'invalid-transform',
    timestampMs: number,
    frameId: number | null,
    procStartMs: number,
  ): void {
    if (!this.inspector) return;
    this.inspector.record({
      timestampMs,
      frameId,
      stickId,
      strokeId,
      candidateDrum,
      confidence,
      incomingVelocity: velocity,
      maxDownwardDisplacement: displacement,
      impactPoint,
      detector,
      armed,
      accepted: false,
      rejectionReason: reason,
      processingMs: Math.max(0, (globalThis.performance?.now?.() ?? timestampMs) - procStartMs),
    });
  }

  /**
   * Claims ownership of the stick's current active stroke from an external detector
   * (e.g. Surface Mode microphone transient fusion) so vision does not double-trigger.
   */
  commitExternalStroke(stickId: string, pad: DrumPad, timestampMs: number): boolean {
    const m = this.getOrCreate(stickId);
    if (m.committedStrokeId === m.strokeId) {
      return false;
    }
    m.committedStrokeId = m.strokeId;
    m.state = 'WAITING_FOR_REBOUND';
    m.lastHitPadId = pad.id;
    m.lastHitNormal = { ...pad.strikeNormal };
    m.lastHitSurfacePt = { ...pad.center };
    m.lastHitTsMs = timestampMs;
    return true;
  }

  processStick(
    stick: TrackedStick,
    pads: readonly DrumPad[],
    nowDispatchMs?: number,
    frameId: number | null = null,
  ): StrikeEvent | null {
    const procStartMs = globalThis.performance?.now?.() ?? stick.timestamp;
    const m = this.getOrCreate(stick.id);

    // Tracking lost / occluded / invalid sample: NEVER fire strikes from extrapolation!
    if (!isFiniteVector(stick.tip) || !Number.isFinite(stick.timestamp)) {
      this.logReject(
        stick.id,
        m.strokeId,
        null,
        stick.confidence,
        0,
        0,
        { x: 0, y: 0 },
        'crossing',
        false,
        'invalid-transform',
        Number.isFinite(stick.timestamp) ? stick.timestamp : 0,
        frameId,
        procStartMs,
      );
      m.state = 'TRACKING_LOST';
      m.prevTip = null;
      m.prevTsMs = null;
      m.strokeStartY = null;
      m.strokePeakDownSpeed = 0;
      return null;
    }

    if (stick.occluded || stick.confidence < this.config.minConfidence) {
      if (stick.confidence < this.config.minConfidence && !stick.occluded) {
        this.logReject(
          stick.id,
          m.strokeId,
          null,
          stick.confidence,
          0,
          0,
          stick.tip,
          'crossing',
          false,
          'low-confidence',
          stick.timestamp,
          frameId,
          procStartMs,
        );
      }
      m.state = 'TRACKING_LOST';
      m.prevTip = null;
      m.prevTsMs = null;
      m.strokeStartY = null;
      m.strokePeakDownSpeed = 0;
      return null;
    }

    // First sample or reacquisition after tracking loss: initialize cleanly without phantom hit
    if (m.prevTip === null || m.prevTsMs === null || m.state === 'TRACKING_LOST') {
      m.prevTip = { x: stick.tip.x, y: stick.tip.y };
      m.prevTsMs = stick.timestamp;
      m.state = 'ARMED';
      m.strokeId = this.nextGlobalStrokeId++;
      m.committedStrokeId = null;
      m.strokeStartY = stick.tip.y;
      m.strokePeakDownSpeed = 0;
      m.prevVy = 0;
      m.lastHitPadId = null;
      m.lastHitNormal = null;
      m.lastHitSurfacePt = null;
      return null;
    }

    const dtMs = stick.timestamp - m.prevTsMs;
    if (dtMs <= 0) {
      this.logReject(
        stick.id,
        m.strokeId,
        null,
        stick.confidence,
        0,
        0,
        stick.tip,
        'crossing',
        m.state === 'ARMED' || m.state === 'DOWNSWING',
        'stale-frame',
        stick.timestamp,
        frameId,
        procStartMs,
      );
      return null;
    }
    if (dtMs > 300) {
      this.logReject(
        stick.id,
        m.strokeId,
        null,
        stick.confidence,
        0,
        0,
        stick.tip,
        'crossing',
        false,
        'stale-frame',
        stick.timestamp,
        frameId,
        procStartMs,
      );
      m.prevTip = { x: stick.tip.x, y: stick.tip.y };
      m.prevTsMs = stick.timestamp;
      m.state = 'ARMED';
      m.strokeId = this.nextGlobalStrokeId++;
      m.committedStrokeId = null;
      m.strokeStartY = stick.tip.y;
      m.strokePeakDownSpeed = 0;
      m.prevVy = 0;
      return null;
    }

    const prev = m.prevTip;
    const curr = stick.tip;
    const mx = curr.x - prev.x;
    const my = curr.y - prev.y;
    const dtSec = dtMs / 1000;
    const vy = my / dtSec;

    // Spatial rebound check when waiting for stick to lift back above struck surface
    if (m.state === 'WAITING_FOR_REBOUND' || m.state === 'IMPACT') {
      let cleared: boolean;
      if (m.lastHitNormal && m.lastHitSurfacePt) {
        const signedHeight =
          (curr.x - m.lastHitSurfacePt.x) * m.lastHitNormal.x +
          (curr.y - m.lastHitSurfacePt.y) * m.lastHitNormal.y;
        cleared = signedHeight >= this.config.reboundClearance;
      } else {
        cleared = true;
      }
      if (cleared) {
        m.state = 'REARMED';
        m.strokeId = this.nextGlobalStrokeId++;
        m.committedStrokeId = null;
        m.strokeStartY = curr.y;
        m.strokePeakDownSpeed = 0;
        m.lastHitPadId = null;
        m.lastHitNormal = null;
        m.lastHitSurfacePt = null;
      } else {
        // Also allow reversal recovery reset only after genuine upward travel
        if (vy < -0.2 && m.lastHitSurfacePt && curr.y < m.lastHitSurfacePt.y - this.config.reboundClearance * 0.65) {
          m.state = 'REARMED';
          m.strokeId = this.nextGlobalStrokeId++;
          m.committedStrokeId = null;
          m.strokeStartY = curr.y;
          m.strokePeakDownSpeed = 0;
          m.lastHitPadId = null;
          m.lastHitNormal = null;
          m.lastHitSurfacePt = null;
        } else {
          m.prevVy = vy;
          m.prevTip = { x: curr.x, y: curr.y };
          m.prevTsMs = stick.timestamp;
          return null;
        }
      }
    }

    const aspect = this.config.aspectRatio > 0 ? this.config.aspectRatio : 1;
    const moveSpeed = Math.hypot(mx * aspect, my) / dtSec;

    // Track descending stroke lifecycle & peak downward travel
    if (vy > 0.14) {
      if (m.state !== 'DOWNSWING') {
        m.strokeStartY = Math.min(prev.y, curr.y);
        m.strokePeakDownSpeed = vy;
      } else {
        m.strokePeakDownSpeed = Math.max(m.strokePeakDownSpeed, vy);
      }
      m.state = 'DOWNSWING';
    } else if (m.state === 'REARMED' || m.state === 'RESTING') {
      m.state = 'ARMED';
      m.strokeStartY = curr.y;
      m.strokePeakDownSpeed = 0;
    }

    const downwardDisp = m.strokeStartY !== null ? Math.max(0, Math.max(prev.y, curr.y) - m.strokeStartY) : 0;
    const withinGuard = stick.timestamp - m.lastHitTsMs < this.config.minGuardMs;
    const alreadyCommitted = m.committedStrokeId === m.strokeId;

    // =========================================================================
    // DETECTOR A: Continuous Surface Crossing (immediate dispatch!)
    // =========================================================================
    const candidates: CandidateHit[] = [];

    if (!withinGuard && !alreadyCommitted && moveSpeed >= this.config.minVelocity * 0.65) {
      for (let i = 0; i < pads.length; i++) {
        const pad = pads[i]!;
        if (!pad.enabled) continue;

        const sx = pad.strikeSurface.end.x - pad.strikeSurface.start.x;
        const sy = pad.strikeSurface.end.y - pad.strikeSurface.start.y;
        const sLen = Math.hypot(sx, sy);
        if (sLen <= EPS) continue;

        const nx = pad.strikeNormal.x;
        const ny = pad.strikeNormal.y;
        const dPrev =
          (prev.x - pad.strikeSurface.start.x) * nx + (prev.y - pad.strikeSurface.start.y) * ny;
        const dCurr =
          (curr.x - pad.strikeSurface.start.x) * nx + (curr.y - pad.strikeSurface.start.y) * ny;
        if (dPrev < -0.015 || dCurr > 0.008 || dPrev <= dCurr) continue;

        const moveLen = Math.hypot(mx, my);
        if (moveLen <= EPS) continue;
        const alignment = (-mx * nx + -my * ny) / moveLen;
        if (alignment < this.config.minNormalAlignment) continue;

        const denom = mx * sy - my * sx;
        if (Math.abs(denom) <= EPS) continue;
        const qpx = pad.strikeSurface.start.x - prev.x;
        const qpy = pad.strikeSurface.start.y - prev.y;
        const t = (qpx * sy - qpy * sx) / denom;
        const u = (qpx * my - qpy * mx) / denom;

        if (t < -0.02 || t > 1.02) continue;
        if (u < -0.05 || u > 1.05) continue;

        const clampedT = clamp(t, 0, 1);
        const clampedU = clamp(u, 0, 1);
        const impactPoint = {
          x: pad.strikeSurface.start.x + clampedU * sx,
          y: pad.strikeSurface.start.y + clampedU * sy,
        };

        const scaledNx = nx * aspect;
        const scaledNy = ny;
        const snLen = Math.hypot(scaledNx, scaledNy) || 1;
        const incomingDelta =
          (prev.x - curr.x) * aspect * (scaledNx / snLen) +
          (prev.y - curr.y) * (scaledNy / snLen);
        const incomingSpeed = Math.max(0, incomingDelta / dtSec);
        if (incomingSpeed < this.config.minVelocity) {
          this.logReject(
            stick.id,
            m.strokeId,
            pad.id,
            stick.confidence,
            incomingSpeed,
            downwardDisp,
            impactPoint,
            'crossing',
            true,
            'insufficient-velocity',
            stick.timestamp,
            frameId,
            procStartMs,
          );
          continue;
        }

        const localX = clamp((clampedU - 0.5) * 2, -1, 1);
        const localRadius = clamp(Math.abs(localX), 0, 1);
        const centerDistPenalty = Math.abs(localX) * 0.25;
        const score = (1 - clampedT) * 0.5 + alignment * 0.35 + (1 - centerDistPenalty) * 0.15;

        candidates.push({
          pad,
          moveT: clampedT,
          surfaceU: clampedU,
          impactPoint,
          incomingSpeed,
          alignment,
          localX,
          localRadius,
          score,
          crossingTimestampMs: (m.prevTsMs ?? 0) + clampedT * dtMs,
        });
      }
    }

    if (candidates.length > 0) {
      candidates.sort((a, b) => a.moveT - b.moveT || b.score - a.score);
      const chosen = candidates[0]!;
      return this.emitStrike(
        m,
        stick,
        chosen.pad,
        chosen.impactPoint,
        chosen.localX,
        chosen.localRadius,
        chosen.incomingSpeed,
        chosen.moveT,
        chosen.crossingTimestampMs,
        nowDispatchMs ?? stick.timestamp,
        'crossing',
        downwardDisp,
        frameId,
        procStartMs,
        curr,
        vy,
      );
    }

    // =========================================================================
    // DETECTOR B: Motion Reversal Recovery (catches turning points inside band)
    // Handles both 1-frame sharp bounces and 2-frame decelerated reversals cleanly.
    // =========================================================================
    if (
      this.config.enableReversalRecovery &&
      !withinGuard &&
      !alreadyCommitted &&
      m.strokePeakDownSpeed >= this.config.minReversalSpeed &&
      (m.prevVy > 0.04 || m.state === 'DOWNSWING') &&
      vy <= 0.08
    ) {
      if (downwardDisp < this.config.minReversalTravel) {
        this.logReject(
          stick.id,
          m.strokeId,
          null,
          stick.confidence,
          m.strokePeakDownSpeed,
          downwardDisp,
          prev,
          'reversal-recovery',
          true,
          'insufficient-travel',
          stick.timestamp,
          frameId,
          procStartMs,
        );
      } else {
        // Find best pad whose horizontal span & bounded recovery band contain turning point `prev`
        let bestPad: DrumPad | null = null;
        let bestDist = Infinity;
        let bestLocalX = 0;
        for (let i = 0; i < pads.length; i++) {
          const pad = pads[i]!;
          if (!pad.enabled) continue;
          const halfW = pad.radiusX * 1.02;
          const dx = prev.x - pad.center.x;
          if (Math.abs(dx) > halfW) continue;
          const bandTop =
            pad.strikeSurface.start.y -
            (pad.recoveryDepth ?? pad.radiusY * 1.15) * this.config.recoveryZoneScale;
          const bandBot = pad.strikeSurface.start.y + pad.radiusY * 0.45;
          if (prev.y >= bandTop && prev.y <= bandBot) {
            const dist = Math.abs(dx) / Math.max(0.01, halfW) + Math.abs(prev.y - pad.center.y) * 2;
            if (dist < bestDist) {
              bestDist = dist;
              bestPad = pad;
              bestLocalX = clamp(dx / Math.max(0.01, halfW), -1, 1);
            }
          }
        }
        if (bestPad) {
          const localRadius = clamp(Math.abs(bestLocalX), 0, 1);
          return this.emitStrike(
            m,
            stick,
            bestPad,
            { x: prev.x, y: prev.y },
            bestLocalX,
            localRadius,
            m.strokePeakDownSpeed,
            0,
            m.prevTsMs,
            nowDispatchMs ?? stick.timestamp,
            'reversal-recovery',
            downwardDisp,
            frameId,
            procStartMs,
            curr,
            vy,
          );
        }
      }
    }

    // Optional experimental speculative predictive trigger (disabled by default!)
    if (
      this.config.enablePredictiveAudio &&
      stick.predictedTip &&
      (stick.predictionConfidence ?? 0) >= 0.72 &&
      !withinGuard &&
      !alreadyCommitted &&
      vy >= this.config.minVelocity * 1.35
    ) {
      const pred = stick.predictedTip;
      for (let i = 0; i < pads.length; i++) {
        const pad = pads[i]!;
        if (!pad.enabled) continue;
        const dCurr = (curr.x - pad.strikeSurface.start.x) * pad.strikeNormal.x + (curr.y - pad.strikeSurface.start.y) * pad.strikeNormal.y;
        const dPred = (pred.x - pad.strikeSurface.start.x) * pad.strikeNormal.x + (pred.y - pad.strikeSurface.start.y) * pad.strikeNormal.y;
        if (dCurr > 0 && dPred <= 0 && Math.abs(pred.x - pad.center.x) <= pad.radiusX * 0.92) {
          const localX = clamp((pred.x - pad.center.x) / Math.max(0.01, pad.radiusX), -1, 1);
          return this.emitStrike(
            m,
            stick,
            pad,
            { x: pred.x, y: pad.strikeSurface.start.y },
            localX,
            clamp(Math.abs(localX), 0, 1),
            vy,
            1,
            stick.timestamp,
            nowDispatchMs ?? stick.timestamp,
            'predictive',
            downwardDisp,
            frameId,
            procStartMs,
            curr,
            vy,
          );
        }
      }
    }

    // Clear stroke peak downward speed once moving upward meaningfully away from a stroke
    if (vy < -0.25 && m.state === 'DOWNSWING') {
      m.state = 'ARMED';
      m.strokeStartY = curr.y;
      m.strokePeakDownSpeed = 0;
    }

    m.prevVy = vy;
    m.prevTip = { x: curr.x, y: curr.y };
    m.prevTsMs = stick.timestamp;
    return null;
  }

  private emitStrike(
    m: StickStrikeMachine,
    stick: TrackedStick,
    pad: DrumPad,
    impactPoint: Vector2,
    localX: number,
    localRadius: number,
    incomingSpeed: number,
    moveFractionT: number,
    crossingTimestampMs: number,
    dispatchedTimestampMs: number,
    detector: 'crossing' | 'reversal-recovery' | 'predictive',
    downwardDisp: number,
    frameId: number | null,
    procStartMs: number,
    curr: Vector2,
    vy: number,
  ): StrikeEvent {
    const articulation = resolveArticulationFromImpact(pad, localRadius, this.config.hiHatOpen);
    const velocity = mapStrikeVelocity(incomingSpeed, this.config);
    const strokeId = m.strokeId;
    const event: StrikeEvent = {
      padId: pad.id,
      pieceId: pad.pieceId,
      articulation,
      stickId: stick.id,
      crossingTimestampMs,
      dispatchedTimestampMs,
      impactPoint,
      localX,
      localRadius,
      incomingSpeed,
      velocity,
      confidence: stick.confidence,
      moveFractionT,
      trackingMode: stick.trackingMode,
      measured: stick.measured,
      strokeId,
      detector,
    };

    if (this.inspector) {
      this.inspector.record({
        timestampMs: stick.timestamp,
        frameId,
        stickId: stick.id,
        strokeId,
        candidateDrum: pad.id,
        confidence: stick.confidence,
        incomingVelocity: incomingSpeed,
        maxDownwardDisplacement: downwardDisp,
        impactPoint,
        detector,
        armed: true,
        accepted: true,
        rejectionReason: null,
        processingMs: Math.max(0, (globalThis.performance?.now?.() ?? stick.timestamp) - procStartMs),
      });
    }

    m.committedStrokeId = strokeId;
    m.state = 'WAITING_FOR_REBOUND';
    m.lastHitPadId = pad.id;
    m.lastHitNormal = { ...pad.strikeNormal };
    m.lastHitSurfacePt = { ...impactPoint };
    m.lastHitTsMs = stick.timestamp;
    m.lastStrikeEvent = event;
    m.prevVy = vy;
    m.prevTip = { x: curr.x, y: curr.y };
    m.prevTsMs = stick.timestamp;
    return event;
  }

  onTrackingLost(stickId: string): void {
    const m = this.machines.get(stickId);
    if (!m) return;
    m.state = 'TRACKING_LOST';
    m.prevTip = null;
    m.prevTsMs = null;
    m.strokeStartY = null;
    m.strokePeakDownSpeed = 0;
  }

  reset(): void {
    this.machines.clear();
  }
}

/**
 * Converts MediaPipe hand landmarks into virtual stick representations for
 * Hands-Only or Virtual Stick Extension modes.
 * Always marks `measured: false` to distinguish from detected physical stick tips.
 */
export function handToVirtualStick(
  id: 'left' | 'right',
  landmarks: readonly HandLandmark[],
  timestampMs: number,
  options: {
    mode: 'hands-only' | 'virtual-extension';
    virtualLengthNorm?: number;
    useFistGrip?: boolean;
    mapPoint?: (pt: Vector2) => Vector2;
  },
): TrackedStick | null {
  if (landmarks.length < 21) return null;
  const map = options.mapPoint ?? ((p: Vector2) => p);
  const wrist = map(landmarks[0]!);
  const middleMcp = map(landmarks[9]!);
  const indexTip = map(landmarks[8]!);

  const grip = options.useFistGrip
    ? { x: (wrist.x + middleMcp.x) * 0.5, y: (wrist.y + middleMcp.y) * 0.5 }
    : middleMcp;

  const dx = indexTip.x - grip.x;
  const dy = indexTip.y - grip.y;
  const len = Math.hypot(dx, dy) || 1;
  const direction = { x: dx / len, y: dy / len };

  const extLen = options.virtualLengthNorm ?? 0.14;
  const tip =
    options.mode === 'virtual-extension'
      ? {
          x: clamp(grip.x + direction.x * extLen, 0, 1),
          y: clamp(grip.y + direction.y * extLen, 0, 1),
        }
      : options.useFistGrip
        ? grip
        : indexTip;

  return {
    id,
    timestamp: timestampMs,
    grip,
    rawTip: tip,
    tip,
    smoothedTip: tip,
    direction,
    length: options.mode === 'virtual-extension' ? extLen : null,
    velocity: { x: 0, y: 0 },
    confidence: 0.85,
    trackingMode: options.mode,
    measured: false,
    occluded: false,
  };
}
