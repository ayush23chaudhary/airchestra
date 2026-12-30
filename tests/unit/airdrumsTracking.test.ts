import { describe, expect, it } from 'vitest';
import {
  calibrateMarkerPatch,
  circularMeanHue,
  ColorStickSegmenter,
  DEFAULT_MARKER_PROFILES,
  hsvToHex,
  hueDistanceDeg,
  rgbToHsv,
} from '@/instruments/drums/air/colorSegmentation';
import { MarkerlessStickDetector } from '@/instruments/drums/air/markerlessDetector';
import { StickTemporalTracker } from '@/instruments/drums/air/stickFilter';
import type { MarkerColorProfile } from '@/instruments/drums/air/types';

function createBuffer(w: number, h: number, r = 30, g = 34, b = 42): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    buf[i * 4] = r;
    buf[i * 4 + 1] = g;
    buf[i * 4 + 2] = b;
    buf[i * 4 + 3] = 255;
  }
  return buf;
}

function paintDisc(
  buf: Uint8ClampedArray,
  w: number,
  h: number,
  cxNorm: number,
  cyNorm: number,
  radiusPx: number,
  r: number,
  g: number,
  b: number,
): void {
  const cx = cxNorm * w;
  const cy = cyNorm * h;
  const r2 = radiusPx * radiusPx;
  for (let y = Math.max(0, Math.floor(cy - radiusPx)); y <= Math.min(h - 1, Math.ceil(cy + radiusPx)); y++) {
    for (let x = Math.max(0, Math.floor(cx - radiusPx)); x <= Math.min(w - 1, Math.ceil(cx + radiusPx)); x++) {
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy <= r2) {
        const idx = (y * w + x) * 4;
        buf[idx] = r;
        buf[idx + 1] = g;
        buf[idx + 2] = b;
      }
    }
  }
}

function paintLine(
  buf: Uint8ClampedArray,
  w: number,
  h: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  halfWidth: number,
  r: number,
  g: number,
  b: number,
): void {
  const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const px = x0 + (x1 - x0) * t;
    const py = y0 + (y1 - y0) * t;
    for (let oy = -halfWidth; oy <= halfWidth; oy++) {
      for (let ox = -halfWidth; ox <= halfWidth; ox++) {
        const x = Math.round(px + ox);
        const y = Math.round(py + oy);
        if (x >= 0 && y >= 0 && x < w && y < h) {
          const idx = (y * w + x) * 4;
          buf[idx] = r;
          buf[idx + 1] = g;
          buf[idx + 2] = b;
        }
      }
    }
  }
}

describe('AirDrums colour math & calibration', () => {
  it('handles RGB/HSV conversion and red hue wraparound accurately', () => {
    const green = rgbToHsv(40, 220, 70);
    expect(green.h).toBeGreaterThan(120);
    expect(green.h).toBeLessThan(140);
    expect(green.s).toBeGreaterThan(0.75);
    expect(hsvToHex(128, 0.7, 0.9)).toMatch(/^#[0-9a-f]{6}$/);

    expect(hueDistanceDeg(355, 5)).toBeCloseTo(10, 4);
    expect(hueDistanceDeg(2, 358)).toBeCloseTo(4, 4);
    const mean = circularMeanHue([354, 358, 2, 6]);
    expect(hueDistanceDeg(mean, 0)).toBeLessThan(1.5);
  });

  it('accepts a clean high-contrast marker patch inside sampling ROI', () => {
    const w = 160;
    const h = 90;
    const frame = createBuffer(w, h, 28, 32, 40);
    paintDisc(frame, w, h, 0.5, 0.5, 7, 72, 232, 92);

    const report = calibrateMarkerPatch(frame, w, h, 'left', { x: 0.5, y: 0.5 }, 0.08);
    expect(report.accepted).toBe(true);
    expect(report.lowLight).toBe(false);
    expect(report.backgroundConflict).toBe(false);
    expect(report.glareRatio).toBeLessThan(0.05);
    expect(hueDistanceDeg(report.profile.hue, 128)).toBeLessThan(10);
  });

  it('warns on low light, glare, too-small marker, background clutter, and similar colours', () => {
    const w = 160;
    const h = 90;

    // Low light / empty
    const dark = createBuffer(w, h, 10, 10, 12);
    const darkReport = calibrateMarkerPatch(dark, w, h, 'left', { x: 0.5, y: 0.5 }, 0.08);
    expect(darkReport.accepted).toBe(false);
    expect(darkReport.lowLight).toBe(true);
    expect(darkReport.warnings.length).toBeGreaterThan(0);

    // Glare
    const glare = createBuffer(w, h, 25, 28, 36);
    paintDisc(glare, w, h, 0.5, 0.5, 8, 255, 255, 255);
    const glareReport = calibrateMarkerPatch(glare, w, h, 'left', { x: 0.5, y: 0.5 }, 0.08);
    expect(glareReport.glareRatio).toBeGreaterThan(0.28);
    expect(glareReport.warnings.some((s) => s.toLowerCase().includes('glare'))).toBe(true);

    // Too small marker
    const tiny = createBuffer(w, h, 25, 28, 36);
    paintDisc(tiny, w, h, 0.5, 0.5, 1.5, 60, 230, 80);
    const tinyReport = calibrateMarkerPatch(tiny, w, h, 'left', { x: 0.5, y: 0.5 }, 0.14);
    expect(tinyReport.tooSmall).toBe(true);

    // Background conflict (green background behind green tape)
    const clutter = createBuffer(w, h, 65, 210, 85);
    const clutterReport = calibrateMarkerPatch(clutter, w, h, 'left', { x: 0.5, y: 0.5 }, 0.08);
    expect(clutterReport.backgroundConflict).toBe(true);

    // Two colours too similar
    const greenBg = createBuffer(w, h, 30, 32, 38);
    paintDisc(greenBg, w, h, 0.5, 0.5, 7, 75, 232, 95);
    const similar = calibrateMarkerPatch(
      greenBg,
      w,
      h,
      'right',
      { x: 0.5, y: 0.5 },
      0.08,
      DEFAULT_MARKER_PROFILES.left,
    );
    expect(similar.accepted).toBe(false);
    expect(similar.warnings.some((s) => s.toLowerCase().includes('similar'))).toBe(true);
  });

  it('supports red tape crossing the 0/360 hue wraparound', () => {
    const w = 160;
    const h = 90;
    const frame = createBuffer(w, h, 28, 32, 42);
    paintDisc(frame, w, h, 0.5, 0.5, 7, 235, 32, 48);
    const report = calibrateMarkerPatch(frame, w, h, 'right', { x: 0.5, y: 0.5 }, 0.08);
    expect(report.accepted).toBe(true);
    expect(hueDistanceDeg(report.profile.hue, 355)).toBeLessThan(15);
  });
});

describe('ColorStickSegmenter', () => {
  it('tracks two distinct colours accurately and reports null when absent', () => {
    const seg = new ColorStickSegmenter();
    const w = 192;
    const h = 108;

    const empty = createBuffer(w, h, 40, 44, 52);
    const emptyRes = seg.detect(empty, w, h, DEFAULT_MARKER_PROFILES.left, DEFAULT_MARKER_PROFILES.right);
    expect(emptyRes.left).toBeNull();
    expect(emptyRes.right).toBeNull();

    const frame = createBuffer(w, h, 40, 44, 52);
    paintDisc(frame, w, h, 0.3, 0.45, 5, 75, 235, 98); // lime
    paintDisc(frame, w, h, 0.72, 0.62, 5, 240, 82, 165); // magenta

    const res = seg.detect(frame, w, h, DEFAULT_MARKER_PROFILES.left, DEFAULT_MARKER_PROFILES.right);
    expect(res.left).not.toBeNull();
    expect(res.right).not.toBeNull();
    expect(Math.abs(res.left!.centroid.x - 0.3)).toBeLessThan(0.03);
    expect(Math.abs(res.left!.centroid.y - 0.45)).toBeLessThan(0.03);
    expect(Math.abs(res.right!.centroid.x - 0.72)).toBeLessThan(0.03);
    expect(Math.abs(res.right!.centroid.y - 0.62)).toBeLessThan(0.03);
  });

  it('tracks red hue wraparound markers cleanly', () => {
    const seg = new ColorStickSegmenter();
    const w = 192;
    const h = 108;
    const redProfile: MarkerColorProfile = {
      ...DEFAULT_MARKER_PROFILES.right,
      hue: 358,
      hueTolerance: 18,
    };
    const frame = createBuffer(w, h, 34, 38, 46);
    paintDisc(frame, w, h, 0.65, 0.4, 5, 242, 34, 42);
    const res = seg.detect(frame, w, h, DEFAULT_MARKER_PROFILES.left, redProfile);
    expect(res.right).not.toBeNull();
    expect(Math.abs(res.right!.centroid.x - 0.65)).toBeLessThan(0.03);
  });

  it('prefers continuity near predicted stick position over a larger distracting blob', () => {
    const seg = new ColorStickSegmenter();
    const w = 192;
    const h = 108;
    const frame = createBuffer(w, h, 38, 42, 50);
    // Intended small lime marker near previous location (0.28, 0.5)
    paintDisc(frame, w, h, 0.28, 0.5, 5, 75, 235, 98);
    // Distractor huge lime patch on opposite side
    paintDisc(frame, w, h, 0.82, 0.35, 11, 75, 235, 98);

    const res = seg.detect(frame, w, h, DEFAULT_MARKER_PROFILES.left, DEFAULT_MARKER_PROFILES.right, {
      prevLeft: { x: 0.27, y: 0.49 },
      roiRadiusNorm: 0.16,
    });
    expect(res.left).not.toBeNull();
    expect(res.left!.centroid.x).toBeLessThan(0.45);
  });

  it('recovers via full-frame fallback if ROI search misses a fast movement', () => {
    const seg = new ColorStickSegmenter();
    const w = 192;
    const h = 108;
    const frame = createBuffer(w, h, 38, 42, 50);
    paintDisc(frame, w, h, 0.78, 0.3, 5, 75, 235, 98);

    const res = seg.detect(frame, w, h, DEFAULT_MARKER_PROFILES.left, DEFAULT_MARKER_PROFILES.right, {
      prevLeft: { x: 0.15, y: 0.8 },
      roiRadiusNorm: 0.12,
    });
    expect(res.left).not.toBeNull();
    expect(Math.abs(res.left!.centroid.x - 0.78)).toBeLessThan(0.04);
  });

  it('handles overlapping markers without crashing or losing both sticks', () => {
    const seg = new ColorStickSegmenter();
    const w = 192;
    const h = 108;
    const frame = createBuffer(w, h, 38, 42, 50);
    paintDisc(frame, w, h, 0.5, 0.5, 6, 75, 235, 98);
    paintDisc(frame, w, h, 0.52, 0.5, 5, 240, 82, 165);
    const res = seg.detect(frame, w, h, DEFAULT_MARKER_PROFILES.left, DEFAULT_MARKER_PROFILES.right);
    expect(res.right).not.toBeNull();
    expect(Math.abs(res.right!.centroid.x - 0.52)).toBeLessThan(0.05);
  });
});

describe('MarkerlessStickDetector (Experimental)', () => {
  it('returns null in empty/dark frames and penalizes static background lines', () => {
    const det = new MarkerlessStickDetector();
    const w = 160;
    const h = 90;

    // Dark empty frame
    const dark = createBuffer(w, h, 10, 10, 12);
    const darkRes = det.detectFromGrip(dark, w, h, { x: 0.5, y: 0.75 });
    expect(darkRes.candidate).toBeNull();
    expect(darkRes.lowLight).toBe(true);

    // Static background vertical edge repeated over two identical frames -> motionGate suppresses it
    const staticScene = createBuffer(w, h, 70, 72, 76);
    paintLine(staticScene, w, h, 80, 65, 80, 22, 2, 240, 240, 240);
    det.detectFromGrip(staticScene, w, h, { x: 0.5, y: 0.72 });
    const secondStatic = det.detectFromGrip(staticScene, w, h, { x: 0.5, y: 0.72 });
    expect(secondStatic.candidate).toBeNull();
  });

  it('estimates a moving elongated stick extending outward from the grip', () => {
    const det = new MarkerlessStickDetector();
    const w = 160;
    const h = 90;
    const f1 = createBuffer(w, h, 65, 68, 72);
    paintLine(f1, w, h, 80, 70, 96, 28, 2, 245, 245, 245);
    det.detectFromGrip(f1, w, h, { x: 0.5, y: 0.78 });

    const f2 = createBuffer(w, h, 65, 68, 72);
    paintLine(f2, w, h, 80, 70, 114, 34, 2, 245, 245, 245);
    const res = det.detectFromGrip(f2, w, h, { x: 0.5, y: 0.78 });
    expect(res.candidate).not.toBeNull();
    expect(res.candidate!.motionSupport).toBeGreaterThan(0.1);
    expect(res.candidate!.tip.y).toBeLessThan(0.6);
  });
});

describe('StickTemporalTracker', () => {
  it('provides dual tip/smoothedTip, rejects implausible jumps, and marks occlusion as unmeasured', () => {
    const tracker = new StickTemporalTracker({ maxJumpNorm: 0.35, occlusionCoastMs: 120, staleResetMs: 240 });

    const s1 = tracker.update(
      'left',
      { tip: { x: 0.4, y: 0.5 }, confidence: 0.9, trackingMode: 'color-assisted', measured: true },
      0,
    );
    expect(s1?.measured).toBe(true);
    expect(s1?.occluded).toBe(false);

    // Implausible low-confidence jump gets rejected
    const jump = tracker.update(
      'left',
      { tip: { x: 0.95, y: 0.1 }, confidence: 0.5, trackingMode: 'color-assisted', measured: true },
      16,
    );
    expect(jump).toBeNull();

    // Missing frame coasts briefly with occluded=true, measured=false
    const coast = tracker.update('left', null, 50);
    expect(coast).not.toBeNull();
    expect(coast?.occluded).toBe(true);
    expect(coast?.measured).toBe(false);

    // After stale gap returns null cleanly
    const expired = tracker.update('left', null, 400);
    expect(expired).toBeNull();
  });
});
