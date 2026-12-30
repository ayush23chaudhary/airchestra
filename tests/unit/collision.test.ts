import { describe, expect, it } from 'vitest';
import {
  closestPointOnString,
  detectSegmentStringCrossing,
  signedDistanceToString,
} from '@/engines/interaction/collision';
import type { StringDefinition } from '@/types';

const verticalString: StringDefinition = {
  id: 's1',
  start: { x: 0.5, y: 0.18 },
  end: { x: 0.5, y: 0.82 },
  midiNote: 57,
  label: 'A3',
  damping: 2.2,
  gain: 1,
  thickness: 2,
  color: '#5DE4FF',
  enabled: true,
  muted: false,
};

const diagonalString: StringDefinition = {
  ...verticalString,
  id: 's-diag',
  start: { x: 0.2, y: 0.2 },
  end: { x: 0.8, y: 0.8 },
};

describe('detectSegmentStringCrossing', () => {
  it('detects left-to-right crossing on a vertical string', () => {
    const hit = detectSegmentStringCrossing({ x: 0.4, y: 0.5 }, 100, { x: 0.6, y: 0.5 }, 116, verticalString);
    expect(hit).not.toBeNull();
    expect(hit!.moveT).toBeCloseTo(0.5, 4);
    expect(hit!.stringU).toBeCloseTo(0.5, 4);
    expect(hit!.timestamp).toBeCloseTo(108, 4);
    expect(hit!.point.x).toBeCloseTo(0.5, 4);
    expect(hit!.point.y).toBeCloseTo(0.5, 4);
    expect(hit!.direction).toBe(-1);
  });

  it('detects right-to-left crossing with opposite direction', () => {
    const hit = detectSegmentStringCrossing({ x: 0.6, y: 0.5 }, 100, { x: 0.4, y: 0.5 }, 116, verticalString);
    expect(hit).not.toBeNull();
    expect(hit!.direction).toBe(1);
    expect(hit!.stringU).toBeCloseTo(0.5, 4);
  });

  it('detects high-speed single-frame crossing where neither endpoint is near the string', () => {
    const hit = detectSegmentStringCrossing({ x: 0.05, y: 0.34 }, 0, { x: 0.95, y: 0.34 }, 16, verticalString);
    expect(hit).not.toBeNull();
    expect(hit!.stringU).toBeCloseTo((0.34 - 0.18) / (0.82 - 0.18), 4);
    expect(hit!.intensity).toBeGreaterThan(0.8);
  });

  it('ignores parallel and collinear movement', () => {
    expect(detectSegmentStringCrossing({ x: 0.4, y: 0.2 }, 0, { x: 0.4, y: 0.8 }, 100, verticalString)).toBeNull();
    expect(detectSegmentStringCrossing({ x: 0.5, y: 0.25 }, 0, { x: 0.5, y: 0.75 }, 100, verticalString)).toBeNull();
  });

  it('ignores crossings outside string endpoints', () => {
    expect(detectSegmentStringCrossing({ x: 0.4, y: 0.1 }, 0, { x: 0.6, y: 0.1 }, 16, verticalString)).toBeNull();
    expect(detectSegmentStringCrossing({ x: 0.4, y: 0.9 }, 0, { x: 0.6, y: 0.9 }, 16, verticalString)).toBeNull();
  });

  it('ignores zero-length movement, zero/negative dt, and invalid numbers', () => {
    expect(detectSegmentStringCrossing({ x: 0.5, y: 0.5 }, 0, { x: 0.5, y: 0.5 }, 16, verticalString)).toBeNull();
    expect(detectSegmentStringCrossing({ x: 0.4, y: 0.5 }, 100, { x: 0.6, y: 0.5 }, 100, verticalString)).toBeNull();
    expect(detectSegmentStringCrossing({ x: 0.4, y: 0.5 }, 120, { x: 0.6, y: 0.5 }, 100, verticalString)).toBeNull();
    expect(detectSegmentStringCrossing({ x: NaN, y: 0.5 }, 0, { x: 0.6, y: 0.5 }, 16, verticalString)).toBeNull();
    expect(detectSegmentStringCrossing({ x: 0.4, y: 0.5 }, 0, { x: Infinity, y: 0.5 }, 16, verticalString)).toBeNull();
  });

  it('detects crossing on a diagonally oriented string and computes exact position', () => {
    const hit = detectSegmentStringCrossing({ x: 0.2, y: 0.5 }, 0, { x: 0.5, y: 0.2 }, 50, diagonalString);
    expect(hit).not.toBeNull();
    expect(hit!.point.x).toBeCloseTo(0.35, 4);
    expect(hit!.point.y).toBeCloseTo(0.35, 4);
    expect(hit!.stringU).toBeCloseTo(0.25, 4);
  });

  it('normalizes velocity with aspect ratio awareness', () => {
    const slow = detectSegmentStringCrossing({ x: 0.48, y: 0.5 }, 0, { x: 0.52, y: 0.5 }, 200, verticalString);
    const fast = detectSegmentStringCrossing({ x: 0.35, y: 0.5 }, 0, { x: 0.65, y: 0.5 }, 50, verticalString);
    expect(fast!.intensity).toBeGreaterThan(slow!.intensity);

    const wide = detectSegmentStringCrossing(
      { x: 0.4, y: 0.5 },
      0,
      { x: 0.6, y: 0.5 },
      100,
      verticalString,
      { aspectRatio: 16 / 9 },
    );
    const square = detectSegmentStringCrossing(
      { x: 0.4, y: 0.5 },
      0,
      { x: 0.6, y: 0.5 },
      100,
      verticalString,
      { aspectRatio: 1 },
    );
    expect(wide!.perpendicularSpeed).toBeGreaterThan(square!.perpendicularSpeed);
  });

  it('computes signed distance and closest point on segment', () => {
    expect(signedDistanceToString({ x: 0.4, y: 0.5 }, verticalString)).toBeCloseTo(0.1, 4);
    expect(signedDistanceToString({ x: 0.6, y: 0.5 }, verticalString)).toBeCloseTo(-0.1, 4);
    const closest = closestPointOnString({ x: 0.5, y: 0.95 }, verticalString);
    expect(closest.u).toBe(1);
    expect(closest.distance).toBeCloseTo(0.13, 4);
  });
});
