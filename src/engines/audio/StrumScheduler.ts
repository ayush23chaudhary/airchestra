import { DEFAULT_AUDIO_CONFIG } from '@/config/defaults';
import type { PluckEvent } from '@/types';

export interface ScheduledPluck {
  event: PluckEvent;
  /** Scheduled playback timestamp in AudioContext seconds. */
  audioTimeSec: number;
  /** Non-negative delay from current AudioContext time in milliseconds. */
  delayMs: number;
}

export interface StrumSchedulerOptions {
  /** Maximum additional reconstruction window (ms) for multi-string crossings in a single frame. */
  maxReconstructionWindowMs?: number;
  /** Minimum lookahead (ms) ahead of audioNowSec to avoid scheduling in the past. */
  lookaheadMs?: number;
}

/**
 * Pure temporal strum scheduler mapping historical crossing timestamps (performance.now ms)
 * into bounded, chronologically ordered AudioContext playback times (seconds).
 *
 * Guarantees:
 * - Never schedules in the past (>= audioNowSec + lookahead).
 * - Preserves relative order of all crossings in a batch.
 * - Preserves relative inter-string spacing, smoothly compressed if the historical span
 *   exceeds `maxReconstructionWindowMs` so latency remains bounded and drift-free.
 * - Does not use setTimeout.
 */
export class StrumScheduler {
  private readonly maxWindowMs: number;
  private readonly lookaheadMs: number;
  private lastScheduledAudioSec = 0;
  private totalScheduled = 0;
  private lastDelayMs = 0;

  constructor(options: StrumSchedulerOptions = {}) {
    this.maxWindowMs =
      options.maxReconstructionWindowMs ?? DEFAULT_AUDIO_CONFIG.maxStrumReconstructionWindowMs;
    this.lookaheadMs = options.lookaheadMs ?? DEFAULT_AUDIO_CONFIG.schedulingLookaheadMs;
  }

  get stats(): { totalScheduled: number; lastDelayMs: number } {
    return {
      totalScheduled: this.totalScheduled,
      lastDelayMs: this.lastDelayMs,
    };
  }

  scheduleBatch(events: readonly PluckEvent[], audioNowSec: number): ScheduledPluck[] {
    if (events.length === 0 || !Number.isFinite(audioNowSec)) return [];

    // Ensure ascending order by historical crossing timestamp.
    const ordered =
      events.length === 1
        ? events
        : [...events].sort((a, b) => a.timestamp - b.timestamp);

    const earliestMs = ordered[0]!.timestamp;
    const latestMs = ordered[ordered.length - 1]!.timestamp;
    const spanMs = Math.max(0, latestMs - earliestMs);

    // Compress historical span only when it exceeds our bounded latency budget.
    const timeScale = spanMs > this.maxWindowMs && spanMs > 0 ? this.maxWindowMs / spanMs : 1;

    const minStartSec = audioNowSec + this.lookaheadMs / 1000;
    const baseAudioSec = Math.max(minStartSec, this.lastScheduledAudioSec + 0.0005);
    const out: ScheduledPluck[] = [];

    for (let i = 0; i < ordered.length; i++) {
      const event = ordered[i]!;
      const relMs = Math.max(0, (event.timestamp - earliestMs) * timeScale);
      const audioTimeSec = baseAudioSec + relMs / 1000;
      const delayMs = Math.max(0, (audioTimeSec - audioNowSec) * 1000);

      out.push({ event, audioTimeSec, delayMs });
      this.totalScheduled += 1;
      this.lastScheduledAudioSec = audioTimeSec;
      this.lastDelayMs = delayMs;
    }

    // Prevent drift when idle: if we only scheduled close to now, reset floor on next batch.
    if (this.lastScheduledAudioSec - audioNowSec > 0.25) {
      this.lastScheduledAudioSec = audioNowSec;
    }

    return out;
  }

  reset(): void {
    this.lastScheduledAudioSec = 0;
    this.lastDelayMs = 0;
  }
}
