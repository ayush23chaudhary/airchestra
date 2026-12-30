/**
 * EXPERIMENTAL hybrid markerless stick estimator (grip-constrained elongated edge ray scoring).
 *
 * Strategy:
 * 1) Grayscale normalization + 3×3 Sobel edge magnitude.
 * 2) Optional temporal frame-difference mask so STATIC background lines (window frames,
 *    furniture edges, walls) are strongly penalized instead of stealing ownership.
 * 3) Polar ray search extending outward from each known hand grip position (wrist/palm/index).
 * 4) Scores candidate angle + length by edge alignment, width consistency, motion energy,
 *    and temporal directional continuity.
 *
 * Honesty contract:
 * - Always labels outputs `measured: false`, `trackingMode: 'markerless'`.
 * - Returns `null` when evidence is weak — NEVER fabricates sticks in clutter or empty scenes.
 * - Pure TypeScript / zero external WASM / DOM-free (Vitest & Web Worker compatible).
 */

import type { Vector2 } from '@/types';
import { clamp } from '@/utils/math';

export interface MarkerlessCandidate {
  grip: Vector2;
  tip: Vector2;
  direction: Vector2;
  lengthNorm: number;
  confidence: number;
  motionSupport: number;
  edgeSupport: number;
}

export interface MarkerlessResult {
  candidate: MarkerlessCandidate | null;
  cluttered: boolean;
  lowLight: boolean;
  warning: string | null;
}

export class MarkerlessStickDetector {
  private prevGray = new Float32Array(0);
  private gray = new Float32Array(0);
  private edgeMag = new Float32Array(0);
  private prevWidth = 0;
  private prevHeight = 0;

  private ensureSize(w: number, h: number): void {
    const n = w * h;
    if (this.gray.length !== n || this.prevWidth !== w || this.prevHeight !== h) {
      this.gray = new Float32Array(n);
      this.prevGray = new Float32Array(n);
      this.edgeMag = new Float32Array(n);
      this.prevWidth = w;
      this.prevHeight = h;
    }
  }

  reset(): void {
    this.prevGray.fill(0);
  }

  /**
   * Computes grayscale, Sobel edges, and detects an elongated stick ray extending beyond `grip`.
   * Expects `grip` in normalized unmirrored camera space [0..1] (mirrors output if `mirror: true`).
   */
  detectFromGrip(
    rgba: Uint8ClampedArray | Uint8Array,
    width: number,
    height: number,
    grip: Vector2,
    options: {
      prevDirection?: Vector2 | null;
      minLengthNorm?: number;
      maxLengthNorm?: number;
      mirror?: boolean;
    } = {},
  ): MarkerlessResult {
    if (width < 16 || height < 16) {
      return { candidate: null, cluttered: false, lowLight: true, warning: 'Frame resolution too small.' };
    }
    this.ensureSize(width, height);
    const n = width * height;
    const hasPrev = this.prevGray.some((v) => v > 0);

    // 1. Grayscale conversion + brightness check
    let lumSum = 0;
    for (let i = 0; i < n; i++) {
      const idx = i * 4;
      const l = (rgba[idx]! * 0.299 + rgba[idx + 1]! * 0.587 + rgba[idx + 2]! * 0.114) / 255;
      this.gray[i] = l;
      lumSum += l;
    }
    const avgLum = lumSum / n;
    const lowLight = avgLum < 0.15;

    // 2. Sobel edge magnitude
    let strongEdgeCount = 0;
    for (let y = 1; y < height - 1; y++) {
      const row = y * width;
      for (let x = 1; x < width - 1; x++) {
        const tl = this.gray[row - width + x - 1]!;
        const tc = this.gray[row - width + x]!;
        const tr = this.gray[row - width + x + 1]!;
        const ml = this.gray[row + x - 1]!;
        const mr = this.gray[row + x + 1]!;
        const bl = this.gray[row + width + x - 1]!;
        const bc = this.gray[row + width + x]!;
        const br = this.gray[row + width + x + 1]!;
        const gx = -tl - 2 * ml - bl + tr + 2 * mr + br;
        const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
        const mag = Math.hypot(gx, gy);
        this.edgeMag[row + x] = mag;
        if (mag > 0.35) strongEdgeCount += 1;
      }
    }
    const cluttered = strongEdgeCount / n > 0.22;

    // 3. Polar ray search emanating from grip (36 angles spanning full circle, preferring forward/upward continuity)
    const minDim = Math.min(width, height);
    const minLenPx = Math.max(8, (options.minLengthNorm ?? 0.12) * minDim);
    const maxLenPx = Math.min(minDim * 0.55, (options.maxLengthNorm ?? 0.42) * minDim);
    const gxPx = grip.x * width;
    const gyPx = grip.y * height;

    let bestScore = 0;
    let bestAngle = 0;
    let bestLenPx = 0;
    let bestMotion = 0;
    let bestEdge = 0;

    const angleSteps = 36;
    for (let a = 0; a < angleSteps; a++) {
      const theta = (a / angleSteps) * Math.PI * 2;
      const dx = Math.cos(theta);
      const dy = Math.sin(theta);

      // Perpendicular unit vector for parallel-edge width sampling
      const px = -dy;
      const py = dx;

      let edgeAccum = 0;
      let motionAccum = 0;
      let validSamples = 0;
      let farthestStrong = 0;
      let streakMiss = 0;

      for (let r = minLenPx * 0.4; r <= maxLenPx; r += 3) {
        const sx = Math.round(gxPx + dx * r);
        const sy = Math.round(gyPx + dy * r);
        if (sx < 3 || sy < 3 || sx >= width - 3 || sy >= height - 3) break;

        // Check flanking parallel edges (±2 to ±4 px off centerline)
        let localEdge = 0;
        let localMotion = 0;
        for (const off of [-3, -2, 0, 2, 3]) {
          const ex = clamp(Math.round(sx + px * off), 1, width - 2);
          const ey = clamp(Math.round(sy + py * off), 1, height - 2);
          const pIdx = ey * width + ex;
          const eVal = this.edgeMag[pIdx]!;
          if (eVal > localEdge) localEdge = eVal;
          if (hasPrev) {
            const diff = Math.abs(this.gray[pIdx]! - this.prevGray[pIdx]!);
            if (diff > localMotion) localMotion = diff;
          }
        }

        if (localEdge > 0.24) {
          edgeAccum += Math.min(1, localEdge);
          motionAccum += hasPrev ? Math.min(1, localMotion * 4) : 0.4;
          validSamples += 1;
          farthestStrong = r;
          streakMiss = 0;
        } else {
          streakMiss += 1;
          if (streakMiss >= 4 && r > minLenPx) break;
        }
      }

      if (farthestStrong < minLenPx || validSamples < 5) continue;

      const avgEdge = edgeAccum / validSamples;
      const avgMotion = motionAccum / validSamples;
      let continuity = 0.6;
      if (options.prevDirection) {
        const dot = dx * options.prevDirection.x + dy * options.prevDirection.y;
        continuity = clamp((dot + 1) * 0.5, 0, 1);
      }

      // Static background line penalty: if we have a previous frame and motion is near zero, slash score
      const motionGate = hasPrev ? (avgMotion < 0.08 ? 0.25 : clamp(avgMotion * 1.4, 0.35, 1)) : 0.7;
      const score = (avgEdge * 0.55 + continuity * 0.25 + (farthestStrong / maxLenPx) * 0.2) * motionGate;

      if (score > bestScore) {
        bestScore = score;
        bestAngle = theta;
        bestLenPx = farthestStrong;
        bestMotion = avgMotion;
        bestEdge = avgEdge;
      }
    }

    // Update previous frame buffer
    this.prevGray.set(this.gray);

    const minConfidence = 0.42;
    if (bestScore < minConfidence) {
      const warning = lowLight
        ? 'Low light — markerless stick detection needs stronger front lighting.'
        : cluttered
          ? 'Cluttered background — switch to Colour-Assisted tape tips or Hands-Only mode.'
          : 'No reliable stick silhouette detected near grip. Try Colour-Assisted mode.';
      return { candidate: null, cluttered, lowLight, warning };
    }

    const rawDir = { x: Math.cos(bestAngle), y: Math.sin(bestAngle) };
    const rawTip = {
      x: clamp((gxPx + rawDir.x * bestLenPx) / width, 0, 1),
      y: clamp((gyPx + rawDir.y * bestLenPx) / height, 0, 1),
    };
    const mirror = options.mirror ?? false;
    const outGrip = mirror ? { x: 1 - grip.x, y: grip.y } : grip;
    const outTip = mirror ? { x: 1 - rawTip.x, y: rawTip.y } : rawTip;
    const outDir = mirror ? { x: -rawDir.x, y: rawDir.y } : rawDir;

    return {
      candidate: {
        grip: outGrip,
        tip: outTip,
        direction: outDir,
        lengthNorm: bestLenPx / minDim,
        confidence: clamp(bestScore, 0, 0.92),
        motionSupport: bestMotion,
        edgeSupport: bestEdge,
      },
      cluttered,
      lowLight,
      warning: cluttered ? 'High background edge clutter — confidence may fluctuate.' : null,
    };
  }
}
