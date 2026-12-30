/**
 * Reproducible AirDrums Checkpoint 7.1 CPU Benchmark (Node/Vite SSR, synthetic RGBA frames).
 * Compares:
 *   1) Colour segmentation resolutions: 192x108, 256x144, 320x180, 640x360, 640x480
 *   2) Markerless experimental timing
 *   3) Impact filters: raw vs alpha-beta vs one-euro vs kalman (lag & strike recall)
 *   4) Dual strike detector (A crossing only vs A+B reversal recovery) across 15/24/30/60/120 FPS
 *   5) Surface Mode mic OnsetDetector block processing speed
 *
 * NOTE: JS/Node timings exclude webcam exposure, USB transfer, ImageBitmap decode, and OS audio latency.
 */

import { performance } from 'node:perf_hooks';
import { ColorStickSegmenter, DEFAULT_MARKER_PROFILES } from '@/instruments/drums/air/colorSegmentation';
import { createDrumLayoutPreset } from '@/instruments/drums/air/drumLayout';
import { MarkerlessStickDetector } from '@/instruments/drums/air/markerlessDetector';
import { OnsetDetector } from '@/instruments/drums/air/onsetDetector';
import { StickTemporalTracker } from '@/instruments/drums/air/stickFilter';
import { DrumStrikeEngine } from '@/instruments/drums/air/strikeEngine';
import type { ImpactFilterKind } from '@/instruments/drums/air/types';

function percentile(values: number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((p / 100) * sorted.length)));
  return sorted[idx] ?? 0;
}

function makeSyntheticFrame(w: number, h: number, lx: number, ly: number, rx: number, ry: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    buf[i * 4] = 34;
    buf[i * 4 + 1] = 38;
    buf[i * 4 + 2] = 46;
    buf[i * 4 + 3] = 255;
  }
  const paint = (cxN: number, cyN: number, rPx: number, r: number, g: number, b: number) => {
    const cx = cxN * w;
    const cy = cyN * h;
    for (let y = Math.max(0, Math.floor(cy - rPx)); y <= Math.min(h - 1, Math.ceil(cy + rPx)); y++) {
      for (let x = Math.max(0, Math.floor(cx - rPx)); x <= Math.min(w - 1, Math.ceil(cx + rPx)); x++) {
        if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= rPx * rPx) {
          const idx = (y * w + x) * 4;
          buf[idx] = r;
          buf[idx + 1] = g;
          buf[idx + 2] = b;
        }
      }
    }
  };
  paint(lx, ly, Math.max(5, Math.round(w / 44)), 75, 235, 98);
  paint(rx, ry, Math.max(5, Math.round(w / 44)), 240, 82, 165);
  return buf;
}

console.log('=== AirDrums Checkpoint 7.1 Synthetic CPU Benchmark ===');
console.log('Note: JS/Node timings exclude webcam exposure, USB transfer, and OS/Bluetooth audio latency.\n');

const seg = new ColorStickSegmenter();
for (const { label, w, h } of [
  { label: 'Compatibility (192x108)', w: 192, h: 108 },
  { label: 'Balanced (256x144)', w: 256, h: 144 },
  { label: 'High Performance (320x180)', w: 320, h: 180 },
  { label: 'Precision HD (640x360)', w: 640, h: 360 },
  { label: 'Precision VGA (640x480)', w: 640, h: 480 },
]) {
  const frame = makeSyntheticFrame(w, h, 0.34, 0.55, 0.72, 0.45);
  for (let i = 0; i < 6; i++) {
    seg.detect(frame, w, h, DEFAULT_MARKER_PROFILES.left, DEFAULT_MARKER_PROFILES.right);
  }
  const fullTimes: number[] = [];
  const roiTimes: number[] = [];
  for (let i = 0; i < 30; i++) {
    const t0 = performance.now();
    seg.detect(frame, w, h, DEFAULT_MARKER_PROFILES.left, DEFAULT_MARKER_PROFILES.right);
    fullTimes.push(performance.now() - t0);

    const t1 = performance.now();
    seg.detect(frame, w, h, DEFAULT_MARKER_PROFILES.left, DEFAULT_MARKER_PROFILES.right, {
      prevLeft: { x: 0.34, y: 0.55 },
      prevRight: { x: 0.72, y: 0.45 },
      roiRadiusNorm: 0.16,
    });
    roiTimes.push(performance.now() - t1);
  }
  console.log(
    `Colour Seg ${label}: full p50=${percentile(fullTimes, 50).toFixed(2)}ms p95=${percentile(fullTimes, 95).toFixed(2)}ms | ROI p50=${percentile(roiTimes, 50).toFixed(2)}ms p95=${percentile(roiTimes, 95).toFixed(2)}ms`,
  );
}

const det = new MarkerlessStickDetector();
for (const { label, w, h } of [
  { label: '192x108', w: 192, h: 108 },
  { label: '256x144', w: 256, h: 144 },
]) {
  const frame = makeSyntheticFrame(w, h, 0.45, 0.3, 0.65, 0.3);
  for (let i = 0; i < 3; i++) det.detectFromGrip(frame, w, h, { x: 0.5, y: 0.72 });
  const times: number[] = [];
  for (let i = 0; i < 20; i++) {
    const t0 = performance.now();
    det.detectFromGrip(frame, w, h, { x: 0.5, y: 0.72 });
    times.push(performance.now() - t0);
  }
  console.log(`Markerless (Exp.) ${label}: p50=${percentile(times, 50).toFixed(2)}ms p95=${percentile(times, 95).toFixed(2)}ms`);
}

// Compare impact filters on shallow near-boundary strokes (where reversal recovery matters!)
console.log('\n--- Impact Filter Comparison (5 shallow-to-mid strokes, 30 FPS) ---');
const pads = createDrumLayoutPreset('starter');
const snare = pads.find((p) => p.id === 'snare')!;
for (const filterKind of ['raw', 'alpha-beta', 'one-euro', 'kalman'] as ImpactFilterKind[]) {
  const tracker = new StickTemporalTracker({ impactFilter: filterKind });
  const engA = new DrumStrikeEngine({ enableReversalRecovery: false });
  const engAB = new DrumStrikeEngine({ enableReversalRecovery: true });
  let hitsA = 0;
  let hitsAB = 0;
  let lagSum = 0;
  let lagCount = 0;
  for (let t = 0; t <= 2500; t += 1000 / 30) {
    const phase = (t % 500) / 500;
    // Stops right around upper drumhead (-0.015 above center line)
    const y = snare.center.y - 0.095 - Math.cos(phase * Math.PI * 2) * 0.085;
    const s = tracker.update('right', { tip: { x: snare.center.x, y }, confidence: 0.9, trackingMode: 'hands-only', measured: false }, t);
    if (!s) continue;
    lagSum += Math.abs(s.tip.y - y);
    lagCount += 1;
    if (engA.processStick(s, pads)) hitsA += 1;
    if (engAB.processStick(s, pads)) hitsAB += 1;
  }
  console.log(
    `Filter=${filterKind.padEnd(10)} | meanPosLag=${(lagSum / lagCount).toFixed(4)} | crossingOnly=${hitsA}/5 | dual(A+B)=${hitsAB}/5`,
  );
}

// Multi-FPS strike check (starting both sticks cleanly above pad)
console.log('\n--- Multi-FPS Dual Engine Accuracy (expected L=4 R=4, 0 extra) ---');
const hihat = pads.find((p) => p.id === 'hihat')!;
for (const fps of [15, 24, 30, 60, 120]) {
  const dt = 1000 / fps;
  const tracker = new StickTemporalTracker({ impactFilter: 'alpha-beta' });
  const engine = new DrumStrikeEngine({ enableReversalRecovery: true });
  const times: number[] = [];
  let lHits = 0;
  let rHits = 0;
  let extra = 0;
  for (let t = 0; t <= 2000; t += dt) {
    const pL = (t % 500) / 500;
    const pR = (t % 500) / 500;
    const yL = snare.center.y - 0.07 - Math.cos(pL * Math.PI * 2) * 0.12;
    const yR = hihat.center.y - 0.07 - Math.cos(pR * Math.PI * 2) * 0.12;
    const t0 = performance.now();
    const sL = tracker.update('left', { tip: { x: snare.center.x, y: yL }, confidence: 0.9, trackingMode: 'color-assisted', measured: true }, t);
    const sR = tracker.update('right', { tip: { x: hihat.center.x, y: yR }, confidence: 0.9, trackingMode: 'color-assisted', measured: true }, t);
    if (sL) {
      const ev = engine.processStick(sL, pads);
      if (ev) { if (ev.padId === 'snare') lHits += 1; else extra += 1; }
    }
    if (sR) {
      const ev = engine.processStick(sR, pads);
      if (ev) { if (ev.padId === 'hihat') rHits += 1; else extra += 1; }
    }
    times.push(performance.now() - t0);
  }
  console.log(
    `FPS=${String(fps).padStart(3)} | L=${lHits}/4 R=${rHits}/4 extra=${extra} | filt+strike p50=${percentile(times, 50).toFixed(3)}ms p95=${percentile(times, 95).toFixed(3)}ms`,
  );
}

// Surface Mode OnsetDetector block benchmark
const onsetDet = new OnsetDetector();
const block = new Float32Array(128);
const onsetTimes: number[] = [];
for (let i = 0; i < 200; i++) {
  block[0] = i % 25 === 0 ? 0.35 : 0.01;
  const t0 = performance.now();
  onsetDet.processBlock(block, i * 2.66);
  onsetTimes.push(performance.now() - t0);
}
console.log(`\nSurface Mode OnsetDetector (128-sample block): p50=${percentile(onsetTimes, 50).toFixed(4)}ms p95=${percentile(onsetTimes, 95).toFixed(4)}ms`);
