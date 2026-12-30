import { describe, expect, it } from 'vitest';
import { StringInteractionEngine } from '@/engines/interaction/StringInteractionEngine';
import {
  createSingleStringInstrument,
  createVirtualHarpInstrument,
} from '@/instruments/InstrumentModel';
import { generateReplayTrajectory } from '@/testing/replay';
import type { PluckEvent, TrackingPoint } from '@/types';

function makePoint(
  x: number,
  y: number,
  timestamp: number,
  source: TrackingPoint['source'] = 'camera',
  trackingId = 'hand-0',
): TrackingPoint {
  return { x, y, timestamp, source, trackingId };
}

describe('StringInteractionEngine (Multi-String)', () => {
  it('emits exactly one pluck on a single-string crossing', () => {
    const inst = createSingleStringInstrument();
    const engine = new StringInteractionEngine(inst.strings);
    const events: PluckEvent[] = [];
    engine.onPluck((e) => events.push(e));

    [0.3, 0.4, 0.55, 0.7].forEach((x, i) => engine.processPoint(makePoint(x, 0.5, i * 16)));
    expect(events).toHaveLength(1);
    expect(events[0]!.direction).toBe(-1);
  });

  it('orders multi-string crossings in a single frame strictly by movement fraction t even with unsorted strings', () => {
    const harp = createVirtualHarpInstrument({ stringCount: 6 });
    const shuffled = [
      harp.strings[4]!,
      harp.strings[1]!,
      harp.strings[5]!,
      harp.strings[0]!,
      harp.strings[3]!,
      harp.strings[2]!,
    ];
    const engine = new StringInteractionEngine(shuffled);

    // Cross all 6 strings left -> right in a single high-speed replay frame.
    engine.processPoint(makePoint(0.05, 0.5, 0, 'replay', 'r0'));
    const ltr = engine.processPoint(makePoint(0.95, 0.5, 16, 'replay', 'r0'));
    expect(ltr.map((e) => e.stringId)).toEqual([
      'harp-0',
      'harp-1',
      'harp-2',
      'harp-3',
      'harp-4',
      'harp-5',
    ]);

    // Reverse sweep right -> left in a single frame.
    engine.processPoint(makePoint(0.95, 0.5, 60, 'replay', 'r0'));
    const rtl = engine.processPoint(makePoint(0.05, 0.5, 76, 'replay', 'r0'));
    expect(rtl.map((e) => e.stringId)).toEqual([
      'harp-5',
      'harp-4',
      'harp-3',
      'harp-2',
      'harp-1',
      'harp-0',
    ]);
  });

  it('handles full 16-string rapid deterministic sweeps without missing or duplicating events', () => {
    const harp = createVirtualHarpInstrument({ stringCount: 16 });
    const engine = new StringInteractionEngine(harp.strings);
    const traj = generateReplayTrajectory({ scenario: 'rapid-strum', fps: 30, seed: 7 });

    const emitted: PluckEvent[] = [];
    for (const pt of traj) {
      emitted.push(...engine.processPoint(pt));
    }
    expect(emitted).toHaveLength(16 * 3);
  });

  it('suppresses stationary fingertip and small jitter around a string', () => {
    const inst = createSingleStringInstrument();
    const engine = new StringInteractionEngine(inst.strings);
    const jitter = generateReplayTrajectory({ scenario: 'jitter-on-string', fps: 60, seed: 99 });
    let count = 0;
    for (const pt of jitter) {
      count += engine.processPoint(pt).length;
    }
    expect(count).toBe(1);
  });

  it('tracks independent per-pointer rearming state', () => {
    const inst = createSingleStringInstrument();
    const engine = new StringInteractionEngine(inst.strings);

    // Pointer A crosses and stops close (WAITING_FOR_CLEARANCE)
    engine.processPoint(makePoint(0.45, 0.5, 0, 'touch', 'touch-1'));
    const a = engine.processPoint(makePoint(0.504, 0.5, 16, 'touch', 'touch-1'));
    expect(a).toHaveLength(1);

    // Pointer B is independent and must still trigger cleanly.
    engine.processPoint(makePoint(0.4, 0.5, 16, 'touch', 'touch-2'));
    const b = engine.processPoint(makePoint(0.6, 0.5, 32, 'touch', 'touch-2'));
    expect(b).toHaveLength(1);
  });

  it('does not pluck on tracking loss, long gaps, or source switches', () => {
    const inst = createSingleStringInstrument();
    const engine = new StringInteractionEngine(inst.strings);
    const loss = generateReplayTrajectory({ scenario: 'tracking-loss-reacquire', fps: 30 });
    let count = 0;
    for (const pt of loss) count += engine.processPoint(pt).length;
    expect(count).toBe(0);

    engine.processPoint(makePoint(0.3, 0.5, 1000, 'camera', 'h0'));
    const switched = engine.processPoint(makePoint(0.7, 0.5, 1016, 'mouse', 'h0'));
    expect(switched).toHaveLength(0);
  });
});
