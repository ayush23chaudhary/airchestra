import { describe, expect, it } from 'vitest';
import { OneEuroFilter1D, OneEuroFilter2D } from '@/engines/tracking/OneEuroFilter';
import { TrackingStabilizer } from '@/engines/tracking/TrackingStabilizer';

describe('OneEuroFilter', () => {
  it('reduces stationary jitter while preserving signal', () => {
    const filter = new OneEuroFilter1D({ minCutoff: 1.0, beta: 0.05, dCutoff: 1.0 });
    const noisy = [0.5, 0.51, 0.49, 0.512, 0.488, 0.509, 0.492];
    const outputs = noisy.map((v, i) => filter.filter(v, i * 16));

    const maxDeviationRaw = Math.max(...noisy.map((v) => Math.abs(v - 0.5)));
    const maxDeviationFiltered = Math.max(...outputs.map((v) => Math.abs(v - 0.5)));
    expect(maxDeviationFiltered).toBeLessThan(maxDeviationRaw);
  });

  it('handles zero elapsed time and invalid timestamps safely', () => {
    const filter = new OneEuroFilter1D({ minCutoff: 1.4, beta: 0.08, dCutoff: 1.0 });
    expect(filter.filter(0.5, 100)).toBe(0.5);
    expect(filter.filter(0.8, 100)).toBe(0.5); // dt === 0 returns previous filtered value
    expect(filter.filter(NaN, 116)).toBe(0.5);
    expect(filter.filter(0.9, NaN)).toBe(0.5);
  });

  it('resets state cleanly', () => {
    const filter = new OneEuroFilter2D({ minCutoff: 1.0, beta: 0.0, dCutoff: 1.0 });
    filter.filter({ x: 0.1, y: 0.1 }, 0);
    filter.filter({ x: 0.1, y: 0.1 }, 16);
    filter.reset();
    // After reset, the first new sample should pass straight through without lag.
    expect(filter.filter({ x: 0.9, y: 0.8 }, 100)).toEqual({ x: 0.9, y: 0.8 });
  });
});

describe('TrackingStabilizer', () => {
  it('flags resetOccurred on long tracking gaps and source changes', () => {
    const stabilizer = new TrackingStabilizer({ maxTrackingGapMs: 200 });
    const a = stabilizer.process({ x: 0.2, y: 0.5, timestamp: 0, source: 'camera', trackingId: 'h0' });
    expect(a.valid).toBe(true);
    expect(a.resetOccurred).toBe(false);

    const afterGap = stabilizer.process({ x: 0.8, y: 0.5, timestamp: 400, source: 'camera', trackingId: 'h0' });
    expect(afterGap.resetOccurred).toBe(true);

    const afterSourceSwitch = stabilizer.process({ x: 0.5, y: 0.5, timestamp: 416, source: 'mouse', trackingId: 'm1' });
    expect(afterSourceSwitch.resetOccurred).toBe(true);
  });

  it('returns invalid for null or NaN input', () => {
    const stabilizer = new TrackingStabilizer();
    expect(stabilizer.process(null).valid).toBe(false);
    expect(
      stabilizer.process({ x: NaN, y: 0.5, timestamp: 16, source: 'camera', trackingId: 'h0' }).valid,
    ).toBe(false);
  });
});
