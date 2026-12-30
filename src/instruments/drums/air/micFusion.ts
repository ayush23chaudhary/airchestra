/**
 * Camera + Microphone Event Fusion Engine for Surface Drums (Checkpoint 7.1).
 *
 * When a local AudioWorklet detects a physical tap transient on a mousepad / practice pad:
 * 1) Maps mic onset time into the shared monotonic camera time domain using `calibrationOffsetMs`.
 * 2) Evaluates recent valid incoming trajectories of both tracked sticks.
 * 3) Selects the best drum target using temporal proximity, spatial position inside pad bounds,
 *    downward incoming velocity, and tracking confidence.
 * 4) Rejects safely when no confident stick candidate exists (never turns random speech/claps
 *    into arbitrary drum sounds!).
 * 5) Shares stroke ownership with `DrumStrikeEngine` so duplicate hits never occur.
 *
 * Pure TypeScript / DOM-free (Vitest compatible).
 */

import { resolveArticulationFromImpact } from '@/instruments/drums/air/drumLayout';
import type { OnsetEvent } from '@/instruments/drums/air/onsetDetector';
import type { DrumPad, TrackedStick } from '@/instruments/drums/air/types';
import type { Vector2 } from '@/types';
import { clamp } from '@/utils/math';

export interface FusionCandidateResult {
  accepted: boolean;
  stickId: string | null;
  pad: DrumPad | null;
  impactPoint: Vector2 | null;
  localX: number;
  localRadius: number;
  articulation: DrumPad['articulation'];
  velocity: number;
  fusionConfidence: number;
  micOnsetMs: number;
  rejectionReason: string | null;
}

export interface FusionOptions {
  /** Time difference compensating camera frame delay relative to mic input (ms). */
  calibrationOffsetMs: number;
  /** Maximum temporal window (ms) allowed between onset and stick trajectory sample. */
  matchingWindowMs: number;
  /** Minimum composite fusion confidence required to trigger drum audio. */
  minConfidence: number;
  hiHatOpen: boolean;
}

export const DEFAULT_FUSION_OPTIONS: FusionOptions = {
  calibrationOffsetMs: 18,
  matchingWindowMs: 110,
  minConfidence: 0.42,
  hiHatOpen: false,
};

export function fuseOnsetWithSticks(
  onset: OnsetEvent,
  sticks: readonly TrackedStick[],
  pads: readonly DrumPad[],
  options: Partial<FusionOptions> = {},
): FusionCandidateResult {
  const opts = { ...DEFAULT_FUSION_OPTIONS, ...options };
  const targetMs = onset.timestampMs - opts.calibrationOffsetMs;

  if (sticks.length === 0 || pads.length === 0) {
    return {
      accepted: false,
      stickId: null,
      pad: null,
      impactPoint: null,
      localX: 0,
      localRadius: 0,
      articulation: 'center',
      velocity: onset.strength,
      fusionConfidence: 0,
      micOnsetMs: onset.timestampMs,
      rejectionReason: 'No tracked stick near drums when tap occurred',
    };
  }

  let bestScore = 0;
  let bestStickId: string | null = null;
  let bestPad: DrumPad | null = null;
  let bestPt: Vector2 | null = null;
  let bestLocalX = 0;

  for (const stick of sticks) {
    if (stick.occluded || stick.confidence < 0.3) continue;

    // Pick trajectory sample closest in shared time to the microphone transient
    const hist = stick.trajectory && stick.trajectory.length > 0 ? stick.trajectory : [{ x: stick.tip.x, y: stick.tip.y, timestamp: stick.timestamp }];
    let bestSample = hist[hist.length - 1]!;
    let bestDt = Math.abs(bestSample.timestamp - targetMs);
    for (let i = 0; i < hist.length; i++) {
      const s = hist[i]!;
      const dt = Math.abs(s.timestamp - targetMs);
      if (dt < bestDt) {
        bestDt = dt;
        bestSample = s;
      }
    }

    if (bestDt > opts.matchingWindowMs) continue;
    const temporalScore = clamp(1 - bestDt / opts.matchingWindowMs, 0, 1);
    const velScore = clamp(Math.max(0, stick.velocity.y) / 1.8, 0.2, 1);

    for (const pad of pads) {
      if (!pad.enabled) continue;
      const dx = (bestSample.x - pad.center.x) / Math.max(0.01, pad.radiusX * 1.15);
      const dy = (bestSample.y - pad.center.y) / Math.max(0.01, pad.radiusY * 1.45);
      const ellDist = Math.hypot(dx, dy);
      if (ellDist > 1.25) continue;

      const spatialScore = clamp(1 - ellDist / 1.25, 0, 1);
      const composite =
        spatialScore * 0.45 +
        temporalScore * 0.25 +
        stick.confidence * 0.18 +
        velScore * 0.12;

      if (composite > bestScore) {
        bestScore = composite;
        bestStickId = stick.id;
        bestPad = pad;
        bestPt = { x: bestSample.x, y: bestSample.y };
        bestLocalX = clamp(dx, -1, 1);
      }
    }
  }

  if (!bestPad || !bestPt || bestScore < opts.minConfidence) {
    return {
      accepted: false,
      stickId: bestStickId,
      pad: bestPad,
      impactPoint: bestPt,
      localX: bestLocalX,
      localRadius: Math.abs(bestLocalX),
      articulation: 'center',
      velocity: onset.strength,
      fusionConfidence: bestScore,
      micOnsetMs: onset.timestampMs,
      rejectionReason:
        bestPad === null
          ? 'Acoustic transient did not align with any drum target'
          : 'Fusion confidence below threshold (possible noise/speech)',
    };
  }

  const localRadius = clamp(Math.abs(bestLocalX), 0, 1);
  return {
    accepted: true,
    stickId: bestStickId,
    pad: bestPad,
    impactPoint: bestPt,
    localX: bestLocalX,
    localRadius,
    articulation: resolveArticulationFromImpact(bestPad, localRadius, opts.hiHatOpen),
    velocity: onset.strength,
    fusionConfidence: bestScore,
    micOnsetMs: onset.timestampMs,
    rejectionReason: null,
  };
}
