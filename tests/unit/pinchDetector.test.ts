import { describe, expect, it } from 'vitest';
import { GestureCalibration } from '@/engines/gesture/GestureCalibration';
import { GestureEngine } from '@/engines/gesture/GestureEngine';
import { PinchDetector } from '@/engines/gesture/PinchDetector';
import { HandIdentityTracker } from '@/engines/tracking/HandIdentityTracker';
import { buildSyntheticHand } from '@/testing/gestureReplay';

describe('PinchDetector & GestureEngine', () => {
  it('confirms pinch only after temporal confirmation and enforces release hysteresis', () => {
    const det = new PinchDetector({
      activationRatio: 0.25,
      releaseRatio: 0.4,
      confirmMs: 50,
      releaseConfirmMs: 40,
    });

    // Brief noisy dip returning to open hand must NOT activate pinch
    expect(det.update(0.2, 0.14, 0).transitioned).toBeNull();
    expect(det.update(0.7, 0.14, 20).transitioned).toBeNull();
    expect(det.getState()).toBe('OPEN');

    // Sustained pinch across multiple frames triggers started once
    det.update(0.18, 0.14, 100);
    det.update(0.18, 0.14, 140);
    det.update(0.18, 0.14, 180);
    det.update(0.18, 0.14, 230);
    expect(det.getState()).toBe('PINCHED');

    // Hovering between activation (0.25) and release (0.40) stays PINCHED
    expect(det.update(0.33, 0.14, 280).transitioned).toBeNull();
    expect(det.getState()).toBe('PINCHED');

    // Sustained release triggers ended exactly once
    const relEvents = [
      det.update(0.65, 0.14, 340).transitioned,
      det.update(0.65, 0.14, 400).transitioned,
      det.update(0.65, 0.14, 460).transitioned,
    ];
    expect(relEvents.filter((t) => t === 'ended')).toHaveLength(1);
  });

  it('remains consistent across variable FPS (15, 30, 60, 120 FPS)', () => {
    for (const fps of [15, 30, 60, 120]) {
      const det = new PinchDetector({ confirmMs: 55, releaseConfirmMs: 45 });
      const dt = 1000 / fps;
      let starts = 0;
      let ends = 0;
      for (let t = 0; t <= 400; t += dt) {
        const ratio = t < 150 ? 0.15 : 0.65;
        const r = det.update(ratio, 0.15, t);
        if (r.transitioned === 'started') starts += 1;
        if (r.transitioned === 'ended') ends += 1;
      }
      expect(starts).toBe(1);
      expect(ends).toBe(1);
    }
  });

  it('emits PINCH_CANCELLED (never PINCH_ENDED) when tracking disappears mid-pinch', () => {
    const tracker = new HandIdentityTracker({ reacquisitionWindowMs: 100 });
    const gesture = new GestureEngine({ confirmMs: 30 });
    const events: string[] = [];
    gesture.onEvent((e) => events.push(e.type));

    const f1 = tracker.update([buildSyntheticHand(0.4, 0.5, { pinchRatio: 0.12 })], 0);
    gesture.processFrame(f1.hands, f1.lostIds, f1.ambiguousIds, 0);
    const f2 = tracker.update([buildSyntheticHand(0.4, 0.5, { pinchRatio: 0.12 })], 50);
    gesture.processFrame(f2.hands, f2.lostIds, f2.ambiguousIds, 50);
    expect(events).toContain('PINCH_STARTED');

    const fLost = tracker.update([], 200);
    gesture.processFrame(fLost.hands, fLost.lostIds, fLost.ambiguousIds, 200);
    expect(events).toContain('PINCH_CANCELLED');
    expect(events).not.toContain('PINCH_ENDED');
  });

  it('calibrates thresholds from well-separated samples and rejects inconclusive data', () => {
    const cal = new GestureCalibration();
    for (let i = 0; i < 8; i++) {
      cal.recordOpen(0.78 + i * 0.01);
      cal.recordClosed(0.14 + i * 0.005);
    }
    const ok = cal.finalize();
    expect(ok.success).toBe(true);
    expect(ok.releaseRatio).toBeGreaterThan(ok.activationRatio);

    const bad = new GestureCalibration();
    for (let i = 0; i < 6; i++) {
      bad.recordOpen(0.35);
      bad.recordClosed(0.3);
    }
    expect(bad.finalize().success).toBe(false);
  });
});
