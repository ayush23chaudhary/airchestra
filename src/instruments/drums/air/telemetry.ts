/**
 * Bounded real-time latency instrumentation, percentile tracking, and
 * explainable Strike Inspector for AirDrums (Checkpoint 7.1).
 *
 * Strictly DOM-free (Vitest & benchmark compatible).
 * IMPORTANT: Tracks browser/JS timestamps only — NEVER claims physical camera
 * exposure or OS/Bluetooth audio output latency from these numbers alone.
 */

import type { Vector2 } from '@/types';

export type RejectionReason =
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
  | 'invalid-transform';

export type StrikeDetectorKind =
  | 'crossing'
  | 'reversal-recovery'
  | 'predictive'
  | 'surface-fusion'
  | 'keyboard'
  | 'pointer';

export interface StrikeInspectorEntry {
  id: number;
  timestampMs: number;
  frameId: number | null;
  stickId: string;
  strokeId: number;
  candidateDrum: string | null;
  confidence: number;
  incomingVelocity: number;
  maxDownwardDisplacement: number;
  impactPoint: Vector2;
  detector: StrikeDetectorKind;
  armed: boolean;
  accepted: boolean;
  rejectionReason: RejectionReason | null;
  processingMs: number;
  detail?: string;
}

export class RingBuffer<T> {
  private readonly buf: Array<T | undefined>;
  private writeIdx = 0;
  private count = 0;

  constructor(capacity: number) {
    this.buf = new Array<T | undefined>(Math.max(1, capacity));
  }

  push(item: T): void {
    this.buf[this.writeIdx] = item;
    this.writeIdx = (this.writeIdx + 1) % this.buf.length;
    if (this.count < this.buf.length) this.count += 1;
  }

  toArray(): T[] {
    const out: T[] = [];
    const start = (this.writeIdx - this.count + this.buf.length) % this.buf.length;
    for (let i = 0; i < this.count; i++) {
      const val = this.buf[(start + i) % this.buf.length];
      if (val !== undefined) out.push(val);
    }
    return out;
  }

  get size(): number {
    return this.count;
  }

  clear(): void {
    this.writeIdx = 0;
    this.count = 0;
    this.buf.fill(undefined);
  }
}

export function computePercentile(values: readonly number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((p / 100) * sorted.length)));
  return sorted[idx] ?? 0;
}

export interface PercentileStats {
  p50: number;
  p90: number;
  p95: number;
  p99: number;
  samples: number;
}

export function summarizeDistribution(values: readonly number[]): PercentileStats {
  return {
    p50: computePercentile(values, 50),
    p90: computePercentile(values, 90),
    p95: computePercentile(values, 95),
    p99: computePercentile(values, 99),
    samples: values.length,
  };
}

export interface FrameTimingRecord {
  frameId: number;
  frameAvailMs: number;
  procStartMs: number;
  procDoneMs: number;
  rawTipMs: number;
  filterDoneMs: number;
  strikeClassMs: number;
  dispatchMs: number | null;
  audioSchedMs: number | null;
  renderMs: number | null;
}

export interface LatencySnapshot {
  processingMs: PercentileStats;
  frameAgeMs: PercentileStats;
  filterMs: PercentileStats;
  strikeMs: PercentileStats;
  dispatchMs: PercentileStats;
  droppedFrames: number;
  inferenceFps: number;
  renderFps: number;
  audioBaseLatencyMs: number | null;
  audioOutputLatencyMs: number | null;
  audioSampleRate: number | null;
}

export class LatencyTracker {
  private nextFrameId = 1;
  private readonly records = new RingBuffer<FrameTimingRecord>(180);
  private readonly procDurations = new RingBuffer<number>(180);
  private readonly frameAges = new RingBuffer<number>(180);
  private readonly filterDurations = new RingBuffer<number>(180);
  private readonly strikeDurations = new RingBuffer<number>(180);
  private readonly dispatchDurations = new RingBuffer<number>(180);
  private readonly infIntervals = new RingBuffer<number>(60);
  private readonly renderIntervals = new RingBuffer<number>(60);
  private lastInfDoneMs: number | null = null;
  private lastRenderMs: number | null = null;
  private droppedFrames = 0;

  allocateFrameId(): number {
    return this.nextFrameId++;
  }

  recordDroppedFrame(): void {
    this.droppedFrames += 1;
  }

  recordRenderTick(nowMs: number): void {
    if (this.lastRenderMs !== null) {
      const dt = nowMs - this.lastRenderMs;
      if (dt > 0 && dt < 1000) this.renderIntervals.push(dt);
    }
    this.lastRenderMs = nowMs;
  }

  recordFrame(rec: FrameTimingRecord): void {
    this.records.push(rec);
    const proc = Math.max(0, rec.procDoneMs - rec.procStartMs);
    const age = Math.max(0, (rec.dispatchMs ?? rec.strikeClassMs) - rec.frameAvailMs);
    const filt = Math.max(0, rec.filterDoneMs - rec.rawTipMs);
    const strike = Math.max(0, rec.strikeClassMs - rec.filterDoneMs);
    this.procDurations.push(proc);
    this.frameAges.push(age);
    this.filterDurations.push(filt);
    this.strikeDurations.push(strike);
    if (rec.audioSchedMs !== null && rec.dispatchMs !== null) {
      this.dispatchDurations.push(Math.max(0, rec.audioSchedMs - rec.dispatchMs));
    }
    if (this.lastInfDoneMs !== null) {
      const dt = rec.procDoneMs - this.lastInfDoneMs;
      if (dt > 0 && dt < 1000) this.infIntervals.push(dt);
    }
    this.lastInfDoneMs = rec.procDoneMs;
  }

  getSnapshot(audioInfo?: {
    baseLatencyMs: number | null;
    outputLatencyMs: number | null;
    sampleRate: number | null;
  }): LatencySnapshot {
    const avgOf = (vals: number[]) =>
      vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
    const infAvg = avgOf(this.infIntervals.toArray());
    const renAvg = avgOf(this.renderIntervals.toArray());
    return {
      processingMs: summarizeDistribution(this.procDurations.toArray()),
      frameAgeMs: summarizeDistribution(this.frameAges.toArray()),
      filterMs: summarizeDistribution(this.filterDurations.toArray()),
      strikeMs: summarizeDistribution(this.strikeDurations.toArray()),
      dispatchMs: summarizeDistribution(this.dispatchDurations.toArray()),
      droppedFrames: this.droppedFrames,
      inferenceFps: infAvg > 0 ? 1000 / infAvg : 0,
      renderFps: renAvg > 0 ? 1000 / renAvg : 0,
      audioBaseLatencyMs: audioInfo?.baseLatencyMs ?? null,
      audioOutputLatencyMs: audioInfo?.outputLatencyMs ?? null,
      audioSampleRate: audioInfo?.sampleRate ?? null,
    };
  }

  reset(): void {
    this.records.clear();
    this.procDurations.clear();
    this.frameAges.clear();
    this.filterDurations.clear();
    this.strikeDurations.clear();
    this.dispatchDurations.clear();
    this.infIntervals.clear();
    this.renderIntervals.clear();
    this.lastInfDoneMs = null;
    this.lastRenderMs = null;
    this.droppedFrames = 0;
  }
}

export class StrikeInspector {
  private readonly entries = new RingBuffer<StrikeInspectorEntry>(240);
  private nextId = 1;
  private lastRejection: RejectionReason | null = null;
  private lastAcceptedDrum: string | null = null;

  record(entry: Omit<StrikeInspectorEntry, 'id'>): StrikeInspectorEntry {
    const full: StrikeInspectorEntry = { id: this.nextId++, ...entry };
    this.entries.push(full);
    if (full.accepted && full.candidateDrum) {
      this.lastAcceptedDrum = full.candidateDrum;
    } else if (!full.accepted && full.rejectionReason) {
      this.lastRejection = full.rejectionReason;
    }
    return full;
  }

  getRecent(limit = 40): StrikeInspectorEntry[] {
    const all = this.entries.toArray();
    return limit >= all.length ? all : all.slice(all.length - limit);
  }

  getLastRejection(): RejectionReason | null {
    return this.lastRejection;
  }

  getLastAcceptedDrum(): string | null {
    return this.lastAcceptedDrum;
  }

  getRejectionCounts(): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const e of this.entries.toArray()) {
      if (!e.accepted && e.rejectionReason) {
        counts[e.rejectionReason] = (counts[e.rejectionReason] ?? 0) + 1;
      }
    }
    return counts;
  }

  /** Safe JSON export containing numeric strike telemetry only (zero images/audio). */
  exportJson(): string {
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        schemaVersion: 1,
        note: 'Event-only diagnostic telemetry; contains no webcam frames or microphone recordings.',
        rejectionCounts: this.getRejectionCounts(),
        entries: this.entries.toArray(),
      },
      null,
      2,
    );
  }

  clear(): void {
    this.entries.clear();
    this.lastRejection = null;
    this.lastAcceptedDrum = null;
  }
}
