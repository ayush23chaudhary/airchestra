import { OneEuroFilter1D, OneEuroFilter2D } from '@/engines/tracking/OneEuroFilter';
import type { HandLandmark, Vector2 } from '@/types';
import { clamp } from '@/utils/math';

export type Handedness = 'left' | 'right' | 'unknown';
export type HandTrackingState = 'active' | 'lost' | 'ambiguous';

/** Raw single-hand output emitted by the vision adapter (decoupled from MediaPipe types). */
export interface DetectedHandRaw {
  landmarks: readonly HandLandmark[];
  handedness: Handedness;
  handednessConfidence: number;
}

export interface TrackedHand {
  id: string;
  handedness: Handedness;
  handednessConfidence: number;
  landmarks: readonly HandLandmark[];
  palmCenter: Vector2;
  palmScale: number;
  pinchPoint: Vector2;
  indexTip: Vector2;
  thumbTip: Vector2;
  rawPinchRatio: number;
  timestamp: number;
  trackingState: HandTrackingState;
}

interface TrackedSlot {
  id: string;
  handedness: Handedness;
  handednessConfidence: number;
  lastPalm: Vector2;
  lastWrist: Vector2;
  velocity: Vector2;
  lastPalmScale: number;
  lastTimestamp: number;
  missedSinceMs: number | null;
  palmFilter: OneEuroFilter2D;
  indexFilter: OneEuroFilter2D;
  thumbFilter: OneEuroFilter2D;
  pinchFilter: OneEuroFilter2D;
  ratioFilter: OneEuroFilter1D;
  trackingState: HandTrackingState;
}

export interface HandIdentityOptions {
  /** Maximum normalized displacement per frame update allowed to keep same identity. */
  maxMatchDistance?: number;
  /** How long (ms) a missing hand stays eligible for reacquisition before dropping its slot. */
  reacquisitionWindowMs?: number;
  /** Margin below which two competing 2-hand assignment costs are considered ambiguous. */
  ambiguityMargin?: number;
  aspectRatio?: number;
}

const FILTER_CFG = { minCutoff: 1.5, beta: 0.1, dCutoff: 1.0 };
const RATIO_FILTER_CFG = { minCutoff: 2.2, beta: 0.05, dCutoff: 1.0 };

function aspectDist(a: Vector2, b: Vector2, aspect: number): number {
  return Math.hypot((b.x - a.x) * aspect, b.y - a.y);
}

/**
 * Estimates a robust palm scale from stable palm landmarks (0 wrist, 5 index MCP,
 * 9 middle MCP, 17 pinky MCP) in aspect-ratio-corrected coordinates.
 * Returns null if landmarks are degenerate or invalid.
 */
export function computePalmScale(
  landmarks: readonly HandLandmark[],
  aspectRatio = 1,
): number | null {
  if (landmarks.length < 21) return null;
  const w = landmarks[0]!;
  const iMcp = landmarks[5]!;
  const mMcp = landmarks[9]!;
  const pMcp = landmarks[17]!;

  if (
    !Number.isFinite(w.x) || !Number.isFinite(w.y) ||
    !Number.isFinite(iMcp.x) || !Number.isFinite(iMcp.y) ||
    !Number.isFinite(mMcp.x) || !Number.isFinite(mMcp.y) ||
    !Number.isFinite(pMcp.x) || !Number.isFinite(pMcp.y)
  ) {
    return null;
  }

  const wristToMiddle = aspectDist(w, mMcp, aspectRatio);
  const indexToPinky = aspectDist(iMcp, pMcp, aspectRatio);
  const wristToIndex = aspectDist(w, iMcp, aspectRatio);
  const scale = (wristToMiddle + indexToPinky + wristToIndex * 0.85) / 2.85;
  if (!Number.isFinite(scale) || scale < 0.025 || scale > 0.9) {
    return null;
  }
  return scale;
}

export function computePalmCenter(landmarks: readonly HandLandmark[]): Vector2 {
  const w = landmarks[0]!;
  const iMcp = landmarks[5]!;
  const mMcp = landmarks[9]!;
  const pMcp = landmarks[17]!;
  return {
    x: (w.x + iMcp.x + mMcp.x + pMcp.x) * 0.25,
    y: (w.y + iMcp.y + mMcp.y + pMcp.y) * 0.25,
  };
}

function mirrorX(pt: Vector2, mirror: boolean): Vector2 {
  return mirror ? { x: 1 - pt.x, y: pt.y } : { x: pt.x, y: pt.y };
}

function mirrorHandedness(h: Handedness, mirror: boolean): Handedness {
  if (!mirror || h === 'unknown') return h;
  return h === 'left' ? 'right' : 'left';
}

/**
 * Persistent two-hand identity tracker with independent per-hand One Euro Filters.
 * Solves optimal assignment across reordered MediaPipe result arrays using predicted
 * palm position, wrist proximity, palm scale similarity, and handedness confidence.
 * Flags ambiguous hand crossings rather than silently transferring active gesture ownership.
 */
export class HandIdentityTracker {
  private readonly slots = new Map<string, TrackedSlot>();
  private nextId = 1;
  private readonly maxMatchDistance: number;
  private readonly reacquisitionWindowMs: number;
  private readonly ambiguityMargin: number;
  private aspectRatio: number;

  constructor(options: HandIdentityOptions = {}) {
    this.maxMatchDistance = options.maxMatchDistance ?? 0.34;
    this.reacquisitionWindowMs = options.reacquisitionWindowMs ?? 380;
    this.ambiguityMargin = options.ambiguityMargin ?? 0.028;
    this.aspectRatio = options.aspectRatio ?? 1;
  }

  setAspectRatio(ratio: number): void {
    if (Number.isFinite(ratio) && ratio > 0) {
      this.aspectRatio = ratio;
    }
  }

  setMinCutoff(minCutoff: number): void {
    for (const slot of this.slots.values()) {
      slot.palmFilter.setConfig({ minCutoff });
      slot.indexFilter.setConfig({ minCutoff });
      slot.thumbFilter.setConfig({ minCutoff });
      slot.pinchFilter.setConfig({ minCutoff });
    }
  }

  private createSlot(hand: {
    handedness: Handedness;
    handednessConfidence: number;
    palm: Vector2;
    wrist: Vector2;
    scale: number;
    timestamp: number;
  }): TrackedSlot {
    const id = `hand-${this.nextId++}`;
    return {
      id,
      handedness: hand.handedness,
      handednessConfidence: hand.handednessConfidence,
      lastPalm: { ...hand.palm },
      lastWrist: { ...hand.wrist },
      velocity: { x: 0, y: 0 },
      lastPalmScale: hand.scale,
      lastTimestamp: hand.timestamp,
      missedSinceMs: null,
      palmFilter: new OneEuroFilter2D(FILTER_CFG),
      indexFilter: new OneEuroFilter2D(FILTER_CFG),
      thumbFilter: new OneEuroFilter2D(FILTER_CFG),
      pinchFilter: new OneEuroFilter2D(FILTER_CFG),
      ratioFilter: new OneEuroFilter1D(RATIO_FILTER_CFG),
      trackingState: 'active',
    };
  }

  private assignmentCost(
    slot: TrackedSlot,
    obs: { palm: Vector2; wrist: Vector2; scale: number; handedness: Handedness; handednessConfidence: number },
    dtSec: number,
  ): number {
    const safeDt = clamp(dtSec, 0, 0.15);
    const predPalm = {
      x: slot.lastPalm.x + slot.velocity.x * safeDt,
      y: slot.lastPalm.y + slot.velocity.y * safeDt,
    };
    const palmDist = aspectDist(predPalm, obs.palm, this.aspectRatio);
    const wristDist = aspectDist(slot.lastWrist, obs.wrist, this.aspectRatio);
    const scaleDiff = Math.abs(slot.lastPalmScale - obs.scale) / Math.max(0.03, slot.lastPalmScale);

    // Handedness is a soft signal — never the sole assignment criterion.
    let handedPenalty = 0;
    if (
      slot.handedness !== 'unknown' &&
      obs.handedness !== 'unknown' &&
      slot.handedness !== obs.handedness
    ) {
      handedPenalty = 0.08 * Math.min(slot.handednessConfidence, obs.handednessConfidence);
    }

    return palmDist * 0.65 + wristDist * 0.25 + scaleDiff * 0.08 + handedPenalty;
  }

  /**
   * Processes raw detected hands for a single timestamp and returns persistently
   * identified, independently filtered TrackedHand objects plus any lost hand IDs.
   */
  update(
    detections: readonly DetectedHandRaw[],
    timestampMs: number,
    options: { mirror?: boolean; mapPoint?: (pt: Vector2) => Vector2 } = {},
  ): { hands: TrackedHand[]; lostIds: string[]; ambiguousIds: string[] } {
    const mirror = options.mirror ?? false;
    const map = options.mapPoint ?? ((p: Vector2) => mirrorX(p, mirror));

    // Prune stale slots beyond reacquisition window first.
    const lostIds: string[] = [];
    for (const [id, slot] of this.slots) {
      if (
        slot.missedSinceMs !== null &&
        timestampMs - slot.lastTimestamp > this.reacquisitionWindowMs
      ) {
        this.slots.delete(id);
        lostIds.push(id);
      }
    }

    // Prepare normalized observations.
    const obsList = detections
      .slice(0, 2)
      .map((d) => {
        if (!d.landmarks || d.landmarks.length < 21) return null;
        const scale = computePalmScale(d.landmarks, this.aspectRatio);
        if (scale === null) return null;
        const mappedLandmarks = d.landmarks.map((lm) => {
          const p = map(lm);
          return { x: p.x, y: p.y, z: lm.z };
        });
        const palm = computePalmCenter(mappedLandmarks);
        const wrist = { x: mappedLandmarks[0]!.x, y: mappedLandmarks[0]!.y };
        const thumbTip = { x: mappedLandmarks[4]!.x, y: mappedLandmarks[4]!.y };
        const indexTip = { x: mappedLandmarks[8]!.x, y: mappedLandmarks[8]!.y };
        const pinchDist = aspectDist(thumbTip, indexTip, this.aspectRatio);
        const rawPinchRatio = pinchDist / scale;
        return {
          landmarks: mappedLandmarks,
          handedness: mirrorHandedness(d.handedness, mirror),
          handednessConfidence: clamp(d.handednessConfidence, 0, 1),
          palm,
          wrist,
          scale,
          thumbTip,
          indexTip,
          pinchMid: {
            x: (thumbTip.x + indexTip.x) * 0.5,
            y: (thumbTip.y + indexTip.y) * 0.5,
          },
          rawPinchRatio,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const activeSlots = Array.from(this.slots.values());
    const matchedSlotToObs = new Map<string, (typeof obsList)[number]>();
    const usedObs = new Set<number>();
    const ambiguousIds: string[] = [];

    if (activeSlots.length === 1 && obsList.length === 1) {
      const s = activeSlots[0]!;
      const o = obsList[0]!;
      const dtSec = Math.max(0, (timestampMs - s.lastTimestamp) / 1000);
      const cost = this.assignmentCost(s, o, dtSec);
      if (cost <= this.maxMatchDistance) {
        matchedSlotToObs.set(s.id, o);
        usedObs.add(0);
      }
    } else if (activeSlots.length >= 2 && obsList.length >= 2) {
      // Compare both 2-hand permutations to avoid swaps when hands cross or reorder.
      const s0 = activeSlots[0]!;
      const s1 = activeSlots[1]!;
      const o0 = obsList[0]!;
      const o1 = obsList[1]!;
      const dt0 = Math.max(0, (timestampMs - s0.lastTimestamp) / 1000);
      const dt1 = Math.max(0, (timestampMs - s1.lastTimestamp) / 1000);

      const costStraight =
        this.assignmentCost(s0, o0, dt0) + this.assignmentCost(s1, o1, dt1);
      const costSwapped =
        this.assignmentCost(s0, o1, dt0) + this.assignmentCost(s1, o0, dt1);

      const margin = Math.abs(costStraight - costSwapped);
      const minCost = Math.min(costStraight, costSwapped);

      if (margin < this.ambiguityMargin && minCost < this.maxMatchDistance * 1.4) {
        // Ambiguous crossing: do not silently transfer gesture ownership.
        s0.trackingState = 'ambiguous';
        s1.trackingState = 'ambiguous';
        ambiguousIds.push(s0.id, s1.id);
        s0.missedSinceMs = s0.missedSinceMs ?? timestampMs;
        s1.missedSinceMs = s1.missedSinceMs ?? timestampMs;
        return { hands: [], lostIds, ambiguousIds };
      }

      const [pairA, pairB] =
        costStraight <= costSwapped
          ? [
              [s0, 0, o0],
              [s1, 1, o1],
            ] as const
          : [
              [s0, 1, o1],
              [s1, 0, o0],
            ] as const;

      for (const [slot, obsIdx, obs] of [pairA, pairB]) {
        const dt = Math.max(0, (timestampMs - slot.lastTimestamp) / 1000);
        if (this.assignmentCost(slot, obs, dt) <= this.maxMatchDistance) {
          matchedSlotToObs.set(slot.id, obs);
          usedObs.add(obsIdx);
        }
      }
    } else {
      // Greedy minimum-cost matching for 1-to-2 or 2-to-1 transitions.
      const pairs: Array<{ slot: TrackedSlot; obsIdx: number; cost: number }> = [];
      for (const slot of activeSlots) {
        const dt = Math.max(0, (timestampMs - slot.lastTimestamp) / 1000);
        for (let i = 0; i < obsList.length; i++) {
          const cost = this.assignmentCost(slot, obsList[i]!, dt);
          if (cost <= this.maxMatchDistance) {
            pairs.push({ slot, obsIdx: i, cost });
          }
        }
      }
      pairs.sort((a, b) => a.cost - b.cost);
      for (const p of pairs) {
        if (matchedSlotToObs.has(p.slot.id) || usedObs.has(p.obsIdx)) continue;
        matchedSlotToObs.set(p.slot.id, obsList[p.obsIdx]!);
        usedObs.add(p.obsIdx);
      }
    }

    // Create new slots for unmatched observations (up to 2 concurrent hands).
    for (let i = 0; i < obsList.length; i++) {
      if (usedObs.has(i) || this.slots.size >= 2) continue;
      const obs = obsList[i]!;
      const created = this.createSlot({
        handedness: obs.handedness,
        handednessConfidence: obs.handednessConfidence,
        palm: obs.palm,
        wrist: obs.wrist,
        scale: obs.scale,
        timestamp: timestampMs,
      });
      this.slots.set(created.id, created);
      matchedSlotToObs.set(created.id, obs);
    }

    // Mark unmatched existing slots as missing and expire any already past the window.
    for (const slot of this.slots.values()) {
      if (!matchedSlotToObs.has(slot.id)) {
        slot.trackingState = 'lost';
        if (slot.missedSinceMs === null) {
          slot.missedSinceMs = timestampMs;
        }
        if (timestampMs - slot.lastTimestamp > this.reacquisitionWindowMs) {
          this.slots.delete(slot.id);
          lostIds.push(slot.id);
        }
      }
    }

    const hands: TrackedHand[] = [];
    for (const [id, obs] of matchedSlotToObs) {
      const slot = this.slots.get(id);
      if (!slot) continue;

      const dtMs = timestampMs - slot.lastTimestamp;
      if (dtMs > 0 && slot.missedSinceMs === null) {
        const dtSec = dtMs / 1000;
        slot.velocity = {
          x: clamp((obs.palm.x - slot.lastPalm.x) / dtSec, -4, 4),
          y: clamp((obs.palm.y - slot.lastPalm.y) / dtSec, -4, 4),
        };
      } else {
        slot.velocity = { x: 0, y: 0 };
      }

      if (slot.missedSinceMs !== null) {
        // Reset filters on reacquisition so no line bridges across a tracking gap.
        slot.palmFilter.reset();
        slot.indexFilter.reset();
        slot.thumbFilter.reset();
        slot.pinchFilter.reset();
        slot.ratioFilter.reset();
      }

      slot.missedSinceMs = null;
      slot.trackingState = 'active';
      slot.lastPalm = { ...obs.palm };
      slot.lastWrist = { ...obs.wrist };
      slot.lastPalmScale = obs.scale;
      slot.lastTimestamp = timestampMs;
      if (obs.handednessConfidence > slot.handednessConfidence * 0.85) {
        slot.handedness = obs.handedness;
        slot.handednessConfidence = obs.handednessConfidence;
      }

      const filteredPalm = slot.palmFilter.filter(obs.palm, timestampMs);
      const filteredIndex = slot.indexFilter.filter(obs.indexTip, timestampMs);
      const filteredThumb = slot.thumbFilter.filter(obs.thumbTip, timestampMs);
      const filteredPinch = slot.pinchFilter.filter(obs.pinchMid, timestampMs);

      hands.push({
        id: slot.id,
        handedness: slot.handedness,
        handednessConfidence: slot.handednessConfidence,
        landmarks: obs.landmarks,
        palmCenter: filteredPalm,
        palmScale: obs.scale,
        pinchPoint: filteredPinch,
        indexTip: filteredIndex,
        thumbTip: filteredThumb,
        rawPinchRatio: obs.rawPinchRatio,
        timestamp: timestampMs,
        trackingState: 'active',
      });
    }

    return { hands, lostIds, ambiguousIds };
  }

  reset(): void {
    this.slots.clear();
  }
}
