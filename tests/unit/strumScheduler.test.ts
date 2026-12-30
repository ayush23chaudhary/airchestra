import { describe, expect, it } from 'vitest';
import { StrumScheduler } from '@/engines/audio/StrumScheduler';
import type { PluckEvent } from '@/types';

function makePluck(id: string, timestamp: number): PluckEvent {
  return {
    stringId: id,
    timestamp,
    midiNote: 60,
    label: 'C4',
    frequencyHz: 261.63,
    velocity: 0.7,
    gain: 1,
    damping: 2.2,
    position: 0.5,
    moveFractionT: 0.5,
    direction: -1,
    source: 'replay',
    trackingId: 'r0',
  };
}

describe('StrumScheduler', () => {
  it('preserves order and relative spacing within reconstruction window', () => {
    const scheduler = new StrumScheduler({ maxReconstructionWindowMs: 42, lookaheadMs: 2.5 });
    const batch = [makePluck('s3', 120), makePluck('s1', 100), makePluck('s2', 110)];
    const scheduled = scheduler.scheduleBatch(batch, 1.0);

    expect(scheduled.map((s) => s.event.stringId)).toEqual(['s1', 's2', 's3']);
    expect(scheduled[0]!.audioTimeSec).toBeGreaterThanOrEqual(1.0025);
    expect(scheduled[1]!.audioTimeSec - scheduled[0]!.audioTimeSec).toBeCloseTo(0.01, 5);
    expect(scheduled[2]!.audioTimeSec - scheduled[1]!.audioTimeSec).toBeCloseTo(0.01, 5);
  });

  it('compresses excessively wide spans to bound latency while preserving order', () => {
    const scheduler = new StrumScheduler({ maxReconstructionWindowMs: 40, lookaheadMs: 2 });
    const batch = [makePluck('s1', 0), makePluck('s2', 100), makePluck('s3', 200)];
    const scheduled = scheduler.scheduleBatch(batch, 5.0);

    expect(scheduled.map((s) => s.event.stringId)).toEqual(['s1', 's2', 's3']);
    const spanMs = (scheduled[2]!.audioTimeSec - scheduled[0]!.audioTimeSec) * 1000;
    expect(spanMs).toBeCloseTo(40, 3);
  });

  it('never schedules in the past and avoids drift on reset', () => {
    const scheduler = new StrumScheduler({ lookaheadMs: 3 });
    const s1 = scheduler.scheduleBatch([makePluck('a', 10)], 2.0);
    expect(s1[0]!.audioTimeSec).toBeGreaterThanOrEqual(2.003);
    expect(s1[0]!.delayMs).toBeGreaterThanOrEqual(3);

    scheduler.reset();
    const s2 = scheduler.scheduleBatch([makePluck('b', 10)], 2.0);
    expect(s2[0]!.audioTimeSec).toBeCloseTo(2.003, 4);
  });
});
