import { DEFAULT_INTERACTION_CONFIG } from '@/config/defaults';
import {
  closestPointOnString,
  detectSegmentStringCrossing,
  signedDistanceToString,
} from '@/engines/interaction/collision';
import { DEFAULT_REFERENCE_FREQUENCY_HZ, midiToFrequency } from '@/music/theory';
import type {
  InteractionDiagnostics,
  PluckEvent,
  SegmentIntersection,
  StringDefinition,
  StringInteractionStatus,
  StringRearmState,
  TrackingPoint,
} from '@/types';
import { distance, isFiniteVector } from '@/utils/math';

export interface InteractionEngineOptions {
  rearmDistance?: number;
  hysteresisBand?: number;
  approachDistance?: number;
  minTimeGuardMs?: number;
  maxReferenceSpeed?: number;
  minVelocity?: number;
  maxTrackingGapMs?: number;
  maxJumpDistance?: number;
  sensitivity?: number;
  referenceFrequencyHz?: number;
  aspectRatio?: number;
}

interface PointerStringState {
  rearmState: StringRearmState;
  lastSide: -1 | 0 | 1;
  lastPluckTimestamp: number;
  lastPluckDirection: -1 | 1 | 0;
  signedDistance: number;
  distanceToString: number;
}

interface CandidateCrossing {
  str: StringDefinition;
  intersection: SegmentIntersection;
  absEndDist: number;
  effectiveRearm: number;
  state: PointerStringState;
}

type PluckListener = (event: PluckEvent) => void;

/**
 * Multi-string continuous collision & independent per-(string, pointer) rearming engine.
 *
 * Key guarantees:
 * 1. Evaluates all enabled, unmuted strings for every movement segment P0 -> P1.
 * 2. Sorts all valid intersections by ascending movement fraction `t` so event ordering
 *    always matches actual physical direction of motion regardless of string array order.
 * 3. Maintains independent spatial rearming state per (stringId, trackingId) with
 *    spacing-aware thresholds so narrow 12- and 16-string harps remain responsive.
 * 4. Clears stale history on tracking loss, gaps, source changes, or instrument replacement.
 */
export class StringInteractionEngine {
  private readonly strings = new Map<string, StringDefinition>();
  /** Local minimum distance to neighboring string (used to scale hysteresis safely). */
  private readonly localSpacing = new Map<string, number>();
  /** Previous valid point tracked independently per `trackingId`. */
  private readonly prevPoints = new Map<string, TrackingPoint>();
  /** Per-string, per-pointer interaction state: key = `${trackingId}::${stringId}`. */
  private readonly states = new Map<string, PointerStringState>();
  private readonly listeners = new Set<PluckListener>();
  private readonly candidatesBuffer: CandidateCrossing[] = [];

  private readonly baseRearmDistance: number;
  private readonly baseHysteresisBand: number;
  private readonly approachDistance: number;
  private readonly minTimeGuardMs: number;
  private readonly maxReferenceSpeed: number;
  private readonly minVelocity: number;
  private readonly maxTrackingGapMs: number;
  private readonly maxJumpDistance: number;
  private sensitivity: number;
  private referenceFrequencyHz: number;
  private aspectRatio: number;

  // Diagnostics counters
  private pluckCount = 0;
  private lastChecksPerSample = 0;
  private validIntersections = 0;
  private suppressedDuplicates = 0;
  private lastStrumStringCount = 0;
  private lastStrumDirection: -1 | 0 | 1 = 0;
  private lastStrumDurationMs = 0;
  private lastNearestStringId: string | null = null;
  private lastNearestDistance = Number.POSITIVE_INFINITY;
  private lastNearestRearmState: StringRearmState = 'READY';

  constructor(initialStrings: readonly StringDefinition[] = [], options: InteractionEngineOptions = {}) {
    this.baseRearmDistance = options.rearmDistance ?? DEFAULT_INTERACTION_CONFIG.rearmDistance;
    this.baseHysteresisBand = options.hysteresisBand ?? DEFAULT_INTERACTION_CONFIG.hysteresisBand;
    this.approachDistance = options.approachDistance ?? DEFAULT_INTERACTION_CONFIG.approachDistance;
    this.minTimeGuardMs = options.minTimeGuardMs ?? DEFAULT_INTERACTION_CONFIG.minTimeGuardMs;
    this.maxReferenceSpeed =
      options.maxReferenceSpeed ?? DEFAULT_INTERACTION_CONFIG.maxReferenceSpeed;
    this.minVelocity = options.minVelocity ?? DEFAULT_INTERACTION_CONFIG.minVelocity;
    this.maxTrackingGapMs = options.maxTrackingGapMs ?? DEFAULT_INTERACTION_CONFIG.maxTrackingGapMs;
    this.maxJumpDistance = options.maxJumpDistance ?? DEFAULT_INTERACTION_CONFIG.maxJumpDistance;
    this.sensitivity = options.sensitivity ?? 1.0;
    this.referenceFrequencyHz = options.referenceFrequencyHz ?? DEFAULT_REFERENCE_FREQUENCY_HZ;
    this.aspectRatio = options.aspectRatio ?? 1.0;

    this.replaceStrings(initialStrings);
  }

  onPluck(listener: PluckListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  setSensitivity(value: number): void {
    if (Number.isFinite(value) && value > 0) {
      this.sensitivity = value;
    }
  }

  setAspectRatio(ratio: number): void {
    if (Number.isFinite(ratio) && ratio > 0) {
      this.aspectRatio = ratio;
    }
  }

  setReferenceFrequency(freqHz: number): void {
    if (Number.isFinite(freqHz) && freqHz >= 400 && freqHz <= 480) {
      this.referenceFrequencyHz = freqHz;
    }
  }

  replaceStrings(strings: readonly StringDefinition[]): void {
    this.strings.clear();
    this.states.clear();
    this.prevPoints.clear();
    for (const s of strings) {
      this.strings.set(s.id, { ...s, start: { ...s.start }, end: { ...s.end } });
    }
    this.recomputeLocalSpacing();
  }

  updateString(id: string, patch: Partial<Omit<StringDefinition, 'id'>>): void {
    const existing = this.strings.get(id);
    if (!existing) return;
    this.strings.set(id, {
      ...existing,
      ...patch,
      start: patch.start ? { ...patch.start } : existing.start,
      end: patch.end ? { ...patch.end } : existing.end,
    });
    if (patch.start || patch.end) {
      this.recomputeLocalSpacing();
    }
  }

  getStrings(): readonly StringDefinition[] {
    return Array.from(this.strings.values());
  }

  getString(id: string): StringDefinition | undefined {
    return this.strings.get(id);
  }

  private recomputeLocalSpacing(): void {
    this.localSpacing.clear();
    const list = Array.from(this.strings.values());
    if (list.length <= 1) return;

    for (let i = 0; i < list.length; i++) {
      const a = list[i]!;
      const amidX = (a.start.x + a.end.x) * 0.5;
      const amidY = (a.start.y + a.end.y) * 0.5;
      let minDist = Number.POSITIVE_INFINITY;
      for (let j = 0; j < list.length; j++) {
        if (i === j) continue;
        const b = list[j]!;
        const bmidX = (b.start.x + b.end.x) * 0.5;
        const bmidY = (b.start.y + b.end.y) * 0.5;
        const d = Math.hypot(bmidX - amidX, bmidY - amidY);
        if (d > 1e-5 && d < minDist) {
          minDist = d;
        }
      }
      if (Number.isFinite(minDist)) {
        this.localSpacing.set(a.id, minDist);
      }
    }
  }

  private getThresholdsForString(stringId: string): {
    rearmDistance: number;
    hysteresisBand: number;
  } {
    const spacing = this.localSpacing.get(stringId);
    if (spacing === undefined) {
      return {
        rearmDistance: this.baseRearmDistance,
        hysteresisBand: this.baseHysteresisBand,
      };
    }
    // Never let rearming distance exceed 36% of local neighbor spacing so rapid sweeps
    // and narrow 16-string harps can always rearm between adjacent strings.
    const rearmDistance = Math.min(this.baseRearmDistance, spacing * 0.36);
    const hysteresisBand = Math.min(this.baseHysteresisBand, rearmDistance * 0.45);
    return { rearmDistance, hysteresisBand };
  }

  private stateKey(trackingId: string, stringId: string): string {
    return `${trackingId}::${stringId}`;
  }

  private getOrCreateState(trackingId: string, stringId: string): PointerStringState {
    const key = this.stateKey(trackingId, stringId);
    let st = this.states.get(key);
    if (!st) {
      st = {
        rearmState: 'READY',
        lastSide: 0,
        lastPluckTimestamp: Number.NEGATIVE_INFINITY,
        lastPluckDirection: 0,
        signedDistance: Number.POSITIVE_INFINITY,
        distanceToString: Number.POSITIVE_INFINITY,
      };
      this.states.set(key, st);
    }
    return st;
  }

  getStringStatus(id: string, trackingId?: string): StringInteractionStatus | null {
    if (trackingId) {
      const st = this.states.get(this.stateKey(trackingId, id));
      if (!st) return null;
      return {
        stringId: id,
        rearmState: st.rearmState,
        lastSide: st.lastSide,
        distanceToString: st.distanceToString,
        signedDistance: st.signedDistance,
        lastPluckTimestamp: st.lastPluckTimestamp,
      };
    }

    // Aggregate closest active pointer status for UI/diagnostics.
    let best: PointerStringState | null = null;
    const suffix = `::${id}`;
    for (const [key, st] of this.states) {
      if (key.endsWith(suffix)) {
        if (!best || st.distanceToString < best.distanceToString) {
          best = st;
        }
      }
    }
    if (!best) return null;
    return {
      stringId: id,
      rearmState: best.rearmState,
      lastSide: best.lastSide,
      distanceToString: best.distanceToString,
      signedDistance: best.signedDistance,
      lastPluckTimestamp: best.lastPluckTimestamp,
    };
  }

  getDiagnostics(): InteractionDiagnostics {
    return {
      checksPerSample: this.lastChecksPerSample,
      validIntersections: this.validIntersections,
      suppressedDuplicates: this.suppressedDuplicates,
      totalPlucks: this.pluckCount,
      lastStrumStringCount: this.lastStrumStringCount,
      lastStrumDirection: this.lastStrumDirection,
      lastStrumDurationMs: this.lastStrumDurationMs,
      nearestStringId: this.lastNearestStringId,
      nearestDistance: this.lastNearestDistance,
      nearestRearmState: this.lastNearestRearmState,
    };
  }

  get totalPlucks(): number {
    return this.pluckCount;
  }

  notifyTrackingLost(trackingId?: string): void {
    if (trackingId) {
      this.prevPoints.delete(trackingId);
      const prefix = `${trackingId}::`;
      for (const key of this.states.keys()) {
        if (key.startsWith(prefix)) {
          this.states.delete(key);
        }
      }
      return;
    }
    this.prevPoints.clear();
  }

  reset(): void {
    this.prevPoints.clear();
    this.states.clear();
    this.pluckCount = 0;
    this.lastChecksPerSample = 0;
    this.validIntersections = 0;
    this.suppressedDuplicates = 0;
    this.lastStrumStringCount = 0;
    this.lastStrumDirection = 0;
    this.lastStrumDurationMs = 0;
    this.lastNearestStringId = null;
    this.lastNearestDistance = Number.POSITIVE_INFINITY;
    this.lastNearestRearmState = 'READY';
  }

  /**
   * Processes one tracking point and emits all valid PluckEvents in strict
   * ascending order of movement fraction `t` along P0 -> P1.
   */
  processPoint(point: TrackingPoint | null): PluckEvent[] {
    if (!point || !isFiniteVector(point) || !Number.isFinite(point.timestamp)) {
      this.prevPoints.clear();
      return [];
    }

    const prev = this.prevPoints.get(point.trackingId);
    if (!prev) {
      this.prevPoints.set(point.trackingId, { ...point });
      this.updateStatesWithoutPluck(point);
      return [];
    }

    const dtMs = point.timestamp - prev.timestamp;
    const discontinuity =
      prev.source !== point.source ||
      dtMs <= 0 ||
      dtMs > this.maxTrackingGapMs ||
      (point.source === 'camera' && distance(prev, point) > this.maxJumpDistance);

    if (discontinuity) {
      // Clear stale tracking state across source switch or gap.
      if (prev.source !== point.source) {
        this.notifyTrackingLost(point.trackingId);
      }
      this.prevPoints.set(point.trackingId, { ...point });
      this.updateStatesWithoutPluck(point);
      return [];
    }

    const candidates = this.candidatesBuffer;
    candidates.length = 0;
    let checks = 0;

    let nearestId: string | null = null;
    let nearestDist = Number.POSITIVE_INFINITY;
    let nearestState: StringRearmState = 'READY';

    for (const str of this.strings.values()) {
      if (!str.enabled) continue;
      checks += 1;

      const st = this.getOrCreateState(point.trackingId, str.id);
      const { rearmDistance, hysteresisBand } = this.getThresholdsForString(str.id);

      const signedDist = signedDistanceToString(point, str);
      const absSignedDist = Math.abs(signedDist);
      const closest = closestPointOnString(point, str);
      st.signedDistance = signedDist;
      st.distanceToString = closest.distance;

      if (closest.distance < nearestDist) {
        nearestDist = closest.distance;
        nearestId = str.id;
        nearestState = st.rearmState;
      }

      // Advance spatial rearming state machine before testing crossing.
      if (st.rearmState === 'WAITING_FOR_CLEARANCE' || st.rearmState === 'TRIGGERED') {
        if (absSignedDist >= rearmDistance) {
          st.rearmState = 'REARMED';
        }
      } else if (st.rearmState === 'READY' || st.rearmState === 'REARMED') {
        if (closest.distance <= this.approachDistance) {
          st.rearmState = 'APPROACHING';
        }
      } else if (st.rearmState === 'APPROACHING') {
        if (closest.distance > this.approachDistance * 1.25) {
          st.rearmState = 'READY';
        }
      }

      const currentSide: -1 | 0 | 1 =
        signedDist > hysteresisBand ? 1 : signedDist < -hysteresisBand ? -1 : 0;
      if (currentSide !== 0) {
        st.lastSide = currentSide;
      }

      const intersection = detectSegmentStringCrossing(
        prev,
        prev.timestamp,
        point,
        point.timestamp,
        str,
        {
          maxReferenceSpeed: this.maxReferenceSpeed,
          minVelocity: this.minVelocity,
          sensitivity: this.sensitivity,
          aspectRatio: this.aspectRatio,
        },
      );

      if (!intersection) continue;

      this.validIntersections += 1;

      const eligible =
        st.rearmState === 'READY' ||
        st.rearmState === 'APPROACHING' ||
        st.rearmState === 'REARMED';
      const timeOk = intersection.timestamp - st.lastPluckTimestamp >= this.minTimeGuardMs;

      if (!str.muted && eligible && timeOk) {
        candidates.push({
          str,
          intersection,
          absEndDist: absSignedDist,
          effectiveRearm: rearmDistance,
          state: st,
        });
      } else if (!str.muted) {
        this.suppressedDuplicates += 1;
      }
    }

    this.lastChecksPerSample = checks;
    this.lastNearestStringId = nearestId;
    this.lastNearestDistance = nearestDist;
    this.lastNearestRearmState = nearestState;

    // Sort candidate crossings strictly by ascending movement fraction t.
    if (candidates.length > 1) {
      candidates.sort((a, b) => a.intersection.moveT - b.intersection.moveT);
    }

    const emitted: PluckEvent[] = [];
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i]!;
      const { str, intersection, absEndDist, effectiveRearm, state } = c;
      const frequencyHz = midiToFrequency(str.midiNote, this.referenceFrequencyHz);

      const event: PluckEvent = {
        stringId: str.id,
        timestamp: intersection.timestamp,
        midiNote: str.midiNote,
        label: str.label,
        frequencyHz,
        velocity: intersection.intensity,
        gain: str.gain,
        damping: str.damping,
        position: intersection.stringU,
        moveFractionT: intersection.moveT,
        direction: intersection.direction,
        source: point.source,
        trackingId: point.trackingId,
      };

      state.lastPluckTimestamp = intersection.timestamp;
      state.lastPluckDirection = intersection.direction;
      state.lastSide = intersection.direction;
      // Fast swipe clearing the string within the same frame transitions directly to REARMED.
      state.rearmState =
        absEndDist >= effectiveRearm ? 'REARMED' : 'WAITING_FOR_CLEARANCE';

      this.pluckCount += 1;
      emitted.push(event);
    }

    if (emitted.length > 0) {
      const first = emitted[0]!;
      const last = emitted[emitted.length - 1]!;
      this.lastStrumStringCount = emitted.length;
      this.lastStrumDirection = first.direction;
      this.lastStrumDurationMs = Math.max(0, last.timestamp - first.timestamp);
      for (let i = 0; i < emitted.length; i++) {
        const ev = emitted[i]!;
        for (const listener of this.listeners) {
          listener(ev);
        }
      }
    }

    this.prevPoints.set(point.trackingId, { ...point });
    return emitted;
  }

  private updateStatesWithoutPluck(point: TrackingPoint): void {
    let nearestId: string | null = null;
    let nearestDist = Number.POSITIVE_INFINITY;
    let nearestState: StringRearmState = 'READY';

    for (const str of this.strings.values()) {
      if (!str.enabled) continue;
      const st = this.getOrCreateState(point.trackingId, str.id);
      const { rearmDistance, hysteresisBand } = this.getThresholdsForString(str.id);
      const signedDist = signedDistanceToString(point, str);
      const closest = closestPointOnString(point, str);
      st.signedDistance = signedDist;
      st.distanceToString = closest.distance;
      st.lastSide =
        signedDist > hysteresisBand ? 1 : signedDist < -hysteresisBand ? -1 : 0;
      if (Math.abs(signedDist) >= rearmDistance) {
        st.rearmState = 'READY';
      }
      if (closest.distance < nearestDist) {
        nearestDist = closest.distance;
        nearestId = str.id;
        nearestState = st.rearmState;
      }
    }
    this.lastNearestStringId = nearestId;
    this.lastNearestDistance = nearestDist;
    this.lastNearestRearmState = nearestState;
  }
}
