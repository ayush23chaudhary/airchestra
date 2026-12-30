import { describe, expect, it } from 'vitest';
import {
  computePalmScale,
  HandIdentityTracker,
} from '@/engines/tracking/HandIdentityTracker';
import { buildSyntheticHand } from '@/testing/gestureReplay';

describe('HandIdentityTracker', () => {
  it('assigns persistent IDs to two hands even when detection result order swaps', () => {
    const tracker = new HandIdentityTracker();
    const hLeft = buildSyntheticHand(0.25, 0.5, { handedness: 'left' });
    const hRight = buildSyntheticHand(0.75, 0.5, { handedness: 'right' });

    const f1 = tracker.update([hLeft, hRight], 0);
    expect(f1.hands).toHaveLength(2);
    const idAtLeft = f1.hands.find((h) => h.palmCenter.x < 0.5)!.id;
    const idAtRight = f1.hands.find((h) => h.palmCenter.x > 0.5)!.id;
    expect(idAtLeft).not.toBe(idAtRight);

    // Swap result array order on next frame!
    const f2 = tracker.update(
      [
        buildSyntheticHand(0.76, 0.5, { handedness: 'right' }),
        buildSyntheticHand(0.24, 0.5, { handedness: 'left' }),
      ],
      33,
    );
    expect(f2.hands.find((h) => h.palmCenter.x < 0.5)!.id).toBe(idAtLeft);
    expect(f2.hands.find((h) => h.palmCenter.x > 0.5)!.id).toBe(idAtRight);
  });

  it('flags ambiguous assignments when two identical hands overlap instead of swapping ownership', () => {
    const tracker = new HandIdentityTracker({ ambiguityMargin: 0.05 });
    tracker.update(
      [
        buildSyntheticHand(0.35, 0.5, { handedness: 'unknown' }),
        buildSyntheticHand(0.65, 0.5, { handedness: 'unknown' }),
      ],
      0,
    );

    // Both hands arrive nearly at the exact same spot
    const f2 = tracker.update(
      [
        buildSyntheticHand(0.5, 0.5, { handedness: 'unknown' }),
        buildSyntheticHand(0.502, 0.5, { handedness: 'unknown' }),
      ],
      33,
    );
    expect(f2.ambiguousIds.length).toBe(2);
    expect(f2.hands).toHaveLength(0);
  });

  it('maintains independent slots across temporary tracking loss and reacquisition', () => {
    const tracker = new HandIdentityTracker({ reacquisitionWindowMs: 300 });
    const f1 = tracker.update([buildSyntheticHand(0.3, 0.5, { handedness: 'left' })], 0);
    const id = f1.hands[0]!.id;

    const fLost = tracker.update([], 100);
    expect(fLost.hands).toHaveLength(0);
    expect(fLost.lostIds).toHaveLength(0); // still within 300ms window

    const fReacq = tracker.update([buildSyntheticHand(0.32, 0.5, { handedness: 'left' })], 200);
    expect(fReacq.hands[0]!.id).toBe(id);

    // Beyond reacquisition window -> emitted as lost
    const fGone = tracker.update([], 650);
    expect(fGone.lostIds).toContain(id);
  });

  it('rejects degenerate palm scale values', () => {
    const tiny = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
    expect(computePalmScale(tiny)).toBeNull();
  });
});
