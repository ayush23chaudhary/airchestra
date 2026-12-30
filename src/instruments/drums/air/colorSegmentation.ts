/**
 * Deterministic RGB <-> HSV colour segmentation, marker calibration, connected-components
 * clustering, morphological noise cleanup, and multi-factor two-stick association.
 *
 * Pure TypeScript operating directly on RGBA pixel buffers (`Uint8ClampedArray` / `Uint8Array`)
 * with ZERO DOM or external WASM dependencies — runs identically inside Web Workers and Vitest.
 */

import type { MarkerCalibrationReport, MarkerColorProfile } from '@/instruments/drums/air/types';
import type { Vector2 } from '@/types';
import { clamp } from '@/utils/math';

export const DEFAULT_MARKER_PROFILES: Record<'left' | 'right', MarkerColorProfile> = {
  left: {
    id: 'left',
    label: 'Left Tip (Lime)',
    hexPreview: '#58E66B',
    hue: 128,
    hueTolerance: 22,
    satMin: 0.36,
    satMax: 1.0,
    valMin: 0.25,
    valMax: 1.0,
    expectedAreaNorm: 0.0022,
    qualityScore: 0.7,
    calibrated: false,
  },
  right: {
    id: 'right',
    label: 'Right Tip (Magenta)',
    hexPreview: '#F059A8',
    hue: 328,
    hueTolerance: 22,
    satMin: 0.36,
    satMax: 1.0,
    valMin: 0.25,
    valMax: 1.0,
    expectedAreaNorm: 0.0022,
    qualityScore: 0.7,
    calibrated: false,
  },
};

export interface HsvPixel {
  /** Hue in degrees [0..360). */
  h: number;
  /** Saturation [0..1]. */
  s: number;
  /** Value / brightness [0..1]. */
  v: number;
}

export function rgbToHsv(r: number, g: number, b: number): HsvPixel {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;

  let h = 0;
  if (d > 1e-6) {
    if (max === rn) {
      h = 60 * (((gn - bn) / d) % 6);
    } else if (max === gn) {
      h = 60 * ((bn - rn) / d + 2);
    } else {
      h = 60 * ((rn - gn) / d + 4);
    }
    if (h < 0) h += 360;
  }

  const s = max <= 1e-6 ? 0 : d / max;
  return { h, s, v: max };
}

export function hsvToHex(h: number, s: number, v: number): string {
  const c = v * s;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r1: number;
  let g1: number;
  let b1: number;
  if (hp < 1) [r1, g1, b1] = [c, x, 0];
  else if (hp < 2) [r1, g1, b1] = [x, c, 0];
  else if (hp < 3) [r1, g1, b1] = [0, c, x];
  else if (hp < 4) [r1, g1, b1] = [0, x, c];
  else if (hp < 5) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];
  const m = v - c;
  const toHex = (n: number) =>
    Math.round(clamp((n + m) * 255, 0, 255))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r1)}${toHex(g1)}${toHex(b1)}`;
}

/** Shortest angular distance between two hues on the 0..360° circle (handles red wraparound). */
export function hueDistanceDeg(a: number, b: number): number {
  const diff = Math.abs((((a - b) % 360) + 360) % 360);
  return diff > 180 ? 360 - diff : diff;
}

/** Circular mean of hue angles in degrees [0..360). */
export function circularMeanHue(hues: readonly number[]): number {
  if (hues.length === 0) return 0;
  let sinSum = 0;
  let cosSum = 0;
  for (let i = 0; i < hues.length; i++) {
    const rad = (hues[i]! * Math.PI) / 180;
    sinSum += Math.sin(rad);
    cosSum += Math.cos(rad);
  }
  let mean = (Math.atan2(sinSum, cosSum) * 180) / Math.PI;
  if (mean < 0) mean += 360;
  return mean;
}

export function matchesMarkerColor(hsv: HsvPixel, profile: MarkerColorProfile): boolean {
  return (
    hueDistanceDeg(hsv.h, profile.hue) <= profile.hueTolerance &&
    hsv.s >= profile.satMin &&
    hsv.s <= profile.satMax &&
    hsv.v >= profile.valMin &&
    hsv.v <= profile.valMax
  );
}

/**
 * Calibrates a marker colour profile from pixels inside a circular sampling ROI
 * while checking background separation, glare, lighting, marker size, and colour similarity.
 */
export function calibrateMarkerPatch(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  id: 'left' | 'right',
  roiCenter: Vector2,
  roiRadiusNorm = 0.055,
  otherProfile?: MarkerColorProfile,
): MarkerCalibrationReport {
  const cx = roiCenter.x * width;
  const cy = roiCenter.y * height;
  const rPx = Math.max(4, roiRadiusNorm * Math.min(width, height));
  const rSq = rPx * rPx;

  const targetHues: number[] = [];
  const targetSats: number[] = [];
  const targetVals: number[] = [];
  let glareCount = 0;
  let roiTotal = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy <= rSq) {
        roiTotal += 1;
        const hsv = rgbToHsv(rgba[idx]!, rgba[idx + 1]!, rgba[idx + 2]!);
        if (hsv.v > 0.96 && hsv.s < 0.14) glareCount += 1;
        if (hsv.s >= 0.28 && hsv.v >= 0.20) {
          targetHues.push(hsv.h);
          targetSats.push(hsv.s);
          targetVals.push(hsv.v);
        }
      }
    }
  }

  const warnings: string[] = [];
  const glareRatio = roiTotal > 0 ? glareCount / roiTotal : 0;
  const meanVal =
    targetVals.length > 0 ? targetVals.reduce((a, b) => a + b, 0) / targetVals.length : 0;
  const meanSat =
    targetSats.length > 0 ? targetSats.reduce((a, b) => a + b, 0) / targetSats.length : 0;
  const hue = circularMeanHue(targetHues);

  let hueSpreadSum = 0;
  for (let i = 0; i < targetHues.length; i++) {
    const d = hueDistanceDeg(targetHues[i]!, hue);
    hueSpreadSum += d * d;
  }
  const hueStd = targetHues.length > 0 ? Math.sqrt(hueSpreadSum / targetHues.length) : 90;
  const satMin = clamp(meanSat - 0.34, 0.18, 0.75);
  const valMin = clamp(meanVal - 0.38, 0.14, 0.65);
  const hueTolerance = clamp(Math.round(Math.max(14, hueStd * 2.2)), 14, 34);
  const expectedAreaNorm =
    width * height > 0 ? clamp(targetHues.length / (width * height), 0.0004, 0.08) : 0.002;

  const profile: MarkerColorProfile = {
    id,
    label: id === 'left' ? 'Left Tip (Custom)' : 'Right Tip (Custom)',
    hexPreview: hsvToHex(hue, clamp(meanSat, 0.45, 1), clamp(meanVal, 0.45, 1)),
    hue,
    hueTolerance,
    satMin,
    satMax: 1.0,
    valMin,
    valMax: 1.0,
    expectedAreaNorm,
    qualityScore: 0,
    calibrated: false,
  };

  // Evaluate background conflict outside the sampling circle (subsampled for speed)
  let bgTotal = 0;
  let bgMatch = 0;
  const outerRSq = rSq * 2.4;
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy <= outerRSq) continue;
      bgTotal += 1;
      const idx = (y * width + x) * 4;
      const hsv = rgbToHsv(rgba[idx]!, rgba[idx + 1]!, rgba[idx + 2]!);
      if (matchesMarkerColor(hsv, profile)) bgMatch += 1;
    }
  }

  const bgConflictFrac = bgTotal > 0 ? bgMatch / bgTotal : 0;
  const backgroundSeparation = clamp(1 - bgConflictFrac * 5, 0, 1);
  const lowLight = meanVal < 0.24 || targetVals.length < 4;
  const tooSmall = roiTotal > 0 && targetHues.length / roiTotal < 0.12;
  const backgroundConflict = bgConflictFrac > 0.06;

  if (targetHues.length < 8) {
    warnings.push('Not enough saturated marker pixels detected inside the ring. Move closer or use brighter matte tape.');
  }
  if (lowLight) {
    warnings.push('Lighting is too dim inside the target ring. Add front lighting.');
  }
  if (glareRatio > 0.28) {
    warnings.push('Excessive glare detected. Angle the tape slightly away from direct light.');
  }
  if (tooSmall) {
    warnings.push('Marker appears too small. Move closer or wrap a slightly wider band of tape.');
  }
  if (backgroundConflict) {
    warnings.push('Background contains similar colours. Pick a higher-contrast tape colour or clear background clutter.');
  }
  if (otherProfile && hueDistanceDeg(profile.hue, otherProfile.hue) < 38) {
    warnings.push('Both stick colours are too similar. Choose colours further apart on the colour wheel.');
  }

  const qualityScore = clamp(
    (tooSmall ? 0.3 : 1) *
      (lowLight ? 0.45 : 1) *
      (1 - clamp(glareRatio, 0, 0.7)) *
      (0.35 + backgroundSeparation * 0.65) *
      clamp(1 - hueStd / 60, 0.25, 1),
    0,
    1,
  );
  const accepted =
    targetHues.length >= 8 &&
    !lowLight &&
    (!otherProfile || hueDistanceDeg(profile.hue, otherProfile.hue) >= 28);

  profile.qualityScore = qualityScore;
  profile.calibrated = accepted;

  return {
    profile,
    backgroundSeparation,
    glareRatio,
    lowLight,
    tooSmall,
    backgroundConflict,
    warnings,
    accepted,
  };
}

export interface ColorBlobCandidate {
  centroid: Vector2;
  areaNorm: number;
  widthNorm: number;
  heightNorm: number;
  fillFactor: number;
  aspectRatio: number;
  meanColorScore: number;
  totalScore: number;
}

export interface ColorDetectionResult {
  left: ColorBlobCandidate | null;
  right: ColorBlobCandidate | null;
  avgBrightness: number;
  lowLight: boolean;
  backgroundConflict: boolean;
  blobCountLeft: number;
  blobCountRight: number;
}

export interface ColorDetectOptions {
  /** Optional predicted prior normalized position for each stick to prioritize continuity & ROI. */
  prevLeft?: Vector2 | null;
  prevRight?: Vector2 | null;
  prevVelLeft?: Vector2 | null;
  prevVelRight?: Vector2 | null;
  /** Optional predicted hand proximity points (from MediaPipe if hybrid mode enabled). */
  handHintLeft?: Vector2 | null;
  handHintRight?: Vector2 | null;
  /** Search radius in normalized viewport coords when previous position is high confidence. */
  roiRadiusNorm?: number;
  dtSec?: number;
  /** Mirror X coordinate inside detector so returned centroids match viewport orientation once. */
  mirror?: boolean;
}

/** Light 3×3 erosion (removes isolated single-pixel sensor noise) into a caller-provided mask. */
function erodeMask(
  src: Uint8Array,
  dst: Uint8Array,
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): void {
  for (let y = y0; y < y1; y++) {
    const rowOff = y * width;
    for (let x = x0; x < x1; x++) {
      if (src[rowOff + x] === 0) {
        dst[rowOff + x] = 0;
        continue;
      }
      if (x <= 0 || y <= 0 || x >= width - 1 || y >= height - 1) {
        dst[rowOff + x] = src[rowOff + x]!;
        continue;
      }
      const neighbors =
        src[rowOff + x - 1]! +
        src[rowOff + x + 1]! +
        src[rowOff - width + x]! +
        src[rowOff + width + x]!;
      dst[rowOff + x] = neighbors >= 2 ? 1 : 0;
    }
  }
}

interface RawBlob {
  pixelCount: number;
  sumX: number;
  sumY: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  sumMatch: number;
}

function findBestBlob(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  profile: MarkerColorProfile,
  prior: Vector2 | null | undefined,
  priorVel: Vector2 | null | undefined,
  handHint: Vector2 | null | undefined,
  roiRadiusNorm: number | undefined,
  dtSec: number,
  maskBuf: Uint8Array,
  cleanBuf: Uint8Array,
  visitedBuf: Uint8Array,
  queueBuf: Int32Array,
  avoidCentroid?: Vector2 | null,
): { best: ColorBlobCandidate | null; count: number; totalMatchFrac: number } {
  const totalPixels = width * height;
  if (totalPixels === 0) return { best: null, count: 0, totalMatchFrac: 0 };

  let x0 = 0;
  let y0 = 0;
  let x1 = width;
  let y1 = height;
  if (prior && roiRadiusNorm && roiRadiusNorm > 0 && roiRadiusNorm < 0.9) {
    const predX = clamp(prior.x + (priorVel?.x ?? 0) * dtSec, 0, 1);
    const predY = clamp(prior.y + (priorVel?.y ?? 0) * dtSec, 0, 1);
    const rx = Math.ceil(roiRadiusNorm * width);
    const ry = Math.ceil(roiRadiusNorm * height);
    x0 = Math.max(0, Math.floor(predX * width) - rx);
    x1 = Math.min(width, Math.ceil(predX * width) + rx);
    y0 = Math.max(0, Math.floor(predY * height) - ry);
    y1 = Math.min(height, Math.ceil(predY * height) + ry);
  }

  // Segment inside ROI bounds
  let matchCount = 0;
  let roiCount = 0;
  for (let y = y0; y < y1; y++) {
    const rowOff = y * width;
    for (let x = x0; x < x1; x++) {
      roiCount += 1;
      const idx = (rowOff + x) * 4;
      const hsv = rgbToHsv(rgba[idx]!, rgba[idx + 1]!, rgba[idx + 2]!);
      if (matchesMarkerColor(hsv, profile)) {
        maskBuf[rowOff + x] = 1;
        matchCount += 1;
      } else {
        maskBuf[rowOff + x] = 0;
      }
      visitedBuf[rowOff + x] = 0;
    }
  }

  erodeMask(maskBuf, cleanBuf, width, height, x0, y0, x1, y1);

  const minPixels = Math.max(5, Math.floor(totalPixels * 0.00018));
  const maxPixels = Math.floor(totalPixels * 0.16);
  const blobs: RawBlob[] = [];

  for (let y = y0; y < y1; y++) {
    const rowOff = y * width;
    for (let x = x0; x < x1; x++) {
      const start = rowOff + x;
      if (cleanBuf[start] === 0 || visitedBuf[start] !== 0) continue;

      let qHead = 0;
      let qTail = 0;
      queueBuf[qTail++] = start;
      visitedBuf[start] = 1;

      let count = 0;
      let sumX = 0;
      let sumY = 0;
      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      let sumMatch = 0;

      while (qHead < qTail && qTail < queueBuf.length - 4) {
        const cur = queueBuf[qHead++]!;
        const cy = Math.floor(cur / width);
        const cx = cur - cy * width;
        count += 1;
        sumX += cx;
        sumY += cy;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        const pIdx = cur * 4;
        const hsv = rgbToHsv(rgba[pIdx]!, rgba[pIdx + 1]!, rgba[pIdx + 2]!);
        const hueScore = 1 - hueDistanceDeg(hsv.h, profile.hue) / Math.max(1, profile.hueTolerance);
        sumMatch += clamp(hueScore * 0.7 + hsv.s * 0.3, 0, 1);

        // 4-connected neighbors within ROI
        if (cx > x0 && cleanBuf[cur - 1] === 1 && visitedBuf[cur - 1] === 0) {
          visitedBuf[cur - 1] = 1;
          queueBuf[qTail++] = cur - 1;
        }
        if (cx + 1 < x1 && cleanBuf[cur + 1] === 1 && visitedBuf[cur + 1] === 0) {
          visitedBuf[cur + 1] = 1;
          queueBuf[qTail++] = cur + 1;
        }
        if (cy > y0 && cleanBuf[cur - width] === 1 && visitedBuf[cur - width] === 0) {
          visitedBuf[cur - width] = 1;
          queueBuf[qTail++] = cur - width;
        }
        if (cy + 1 < y1 && cleanBuf[cur + width] === 1 && visitedBuf[cur + width] === 0) {
          visitedBuf[cur + width] = 1;
          queueBuf[qTail++] = cur + width;
        }
      }

      if (count >= minPixels && count <= maxPixels) {
        blobs.push({ pixelCount: count, sumX, sumY, minX, maxX, minY, maxY, sumMatch });
      }
    }
  }

  let best: ColorBlobCandidate | null = null;
  const pred = prior
    ? {
        x: clamp(prior.x + (priorVel?.x ?? 0) * dtSec, 0, 1),
        y: clamp(prior.y + (priorVel?.y ?? 0) * dtSec, 0, 1),
      }
    : null;

  for (const b of blobs) {
    const cx = b.sumX / b.pixelCount / width;
    const cy = b.sumY / b.pixelCount / height;
    const areaNorm = b.pixelCount / totalPixels;
    const boxW = Math.max(1, b.maxX - b.minX + 1);
    const boxH = Math.max(1, b.maxY - b.minY + 1);
    const fillFactor = clamp(b.pixelCount / (boxW * boxH), 0, 1);
    const aspectRatio = boxW >= boxH ? boxW / boxH : boxH / boxW;
    const meanColorScore = b.sumMatch / b.pixelCount;

    // Shape score prefers compact tape bands / circles (rejects long background stripes)
    const shapeScore = clamp(fillFactor * 0.7 + (1 / Math.max(1, aspectRatio * 0.5)) * 0.3, 0, 1);
    const sizeRatio = Math.abs(Math.log((areaNorm + 1e-6) / (profile.expectedAreaNorm + 1e-6)));
    const sizeScore = clamp(1 - sizeRatio / 2.2, 0.15, 1);

    // Continuity score favors staying near predicted stick position
    let continuityScore = 0.65;
    if (pred) {
      const dist = Math.hypot(cx - pred.x, cy - pred.y);
      continuityScore = clamp(1 - dist / 0.45, 0, 1);
    }

    let handScore = 0.5;
    if (handHint) {
      const hd = Math.hypot(cx - handHint.x, cy - handHint.y);
      handScore = clamp(1 - hd / 0.55, 0, 1);
    }

    // Small penalty if colliding directly with the opposite stick's already-picked centroid
    let overlapPenalty = 0;
    if (avoidCentroid && Math.hypot(cx - avoidCentroid.x, cy - avoidCentroid.y) < 0.03) {
      overlapPenalty = 0.12;
    }

    const totalScore =
      meanColorScore * 0.34 +
      continuityScore * 0.3 +
      shapeScore * 0.16 +
      sizeScore * 0.12 +
      handScore * 0.08 -
      overlapPenalty;

    const candidate: ColorBlobCandidate = {
      centroid: { x: cx, y: cy },
      areaNorm,
      widthNorm: boxW / width,
      heightNorm: boxH / height,
      fillFactor,
      aspectRatio,
      meanColorScore,
      totalScore: clamp(totalScore, 0, 1),
    };

    if (!best || candidate.totalScore > best.totalScore) {
      best = candidate;
    }
  }

  return {
    best,
    count: blobs.length,
    totalMatchFrac: roiCount > 0 ? matchCount / roiCount : 0,
  };
}

/**
 * Reusable scratch buffers for zero-allocation steady-state worker frame processing.
 */
export class ColorStickSegmenter {
  private maskBuf = new Uint8Array(0);
  private cleanBuf = new Uint8Array(0);
  private visitedBuf = new Uint8Array(0);
  private queueBuf = new Int32Array(0);

  private ensureCapacity(size: number): void {
    if (this.maskBuf.length >= size) return;
    this.maskBuf = new Uint8Array(size);
    this.cleanBuf = new Uint8Array(size);
    this.visitedBuf = new Uint8Array(size);
    this.queueBuf = new Int32Array(size);
  }

  detect(
    rgba: Uint8ClampedArray | Uint8Array,
    width: number,
    height: number,
    leftProfile: MarkerColorProfile,
    rightProfile: MarkerColorProfile,
    options: ColorDetectOptions = {},
  ): ColorDetectionResult {
    const size = width * height;
    this.ensureCapacity(size);

    // Quick brightness estimate (subsampled)
    let lumSum = 0;
    let lumCount = 0;
    const step = Math.max(4, Math.floor(size / 800));
    for (let i = 0; i < size; i += step) {
      const idx = i * 4;
      lumSum += (rgba[idx]! * 0.299 + rgba[idx + 1]! * 0.587 + rgba[idx + 2]! * 0.114) / 255;
      lumCount += 1;
    }
    const avgBrightness = lumCount > 0 ? lumSum / lumCount : 0;
    const lowLight = avgBrightness < 0.14;

    const dtSec = clamp(options.dtSec ?? 0.033, 0, 0.2);
    const leftRes = findBestBlob(
      rgba,
      width,
      height,
      leftProfile,
      options.prevLeft ? (options.mirror ? { x: 1 - options.prevLeft.x, y: options.prevLeft.y } : options.prevLeft) : null,
      options.prevVelLeft ? (options.mirror ? { x: -options.prevVelLeft.x, y: options.prevVelLeft.y } : options.prevVelLeft) : null,
      options.handHintLeft ? (options.mirror ? { x: 1 - options.handHintLeft.x, y: options.handHintLeft.y } : options.handHintLeft) : null,
      options.roiRadiusNorm,
      dtSec,
      this.maskBuf,
      this.cleanBuf,
      this.visitedBuf,
      this.queueBuf,
      null,
    );

    // Widen search to full frame automatically if ROI search missed
    const finalLeftRes =
      leftRes.best === null && options.roiRadiusNorm && options.roiRadiusNorm < 0.9
        ? findBestBlob(
            rgba,
            width,
            height,
            leftProfile,
            options.prevLeft ? (options.mirror ? { x: 1 - options.prevLeft.x, y: options.prevLeft.y } : options.prevLeft) : null,
            options.prevVelLeft ? (options.mirror ? { x: -options.prevVelLeft.x, y: options.prevVelLeft.y } : options.prevVelLeft) : null,
            options.handHintLeft ? (options.mirror ? { x: 1 - options.handHintLeft.x, y: options.handHintLeft.y } : options.handHintLeft) : null,
            undefined,
            dtSec,
            this.maskBuf,
            this.cleanBuf,
            this.visitedBuf,
            this.queueBuf,
            null,
          )
        : leftRes;

    const rightRes = findBestBlob(
      rgba,
      width,
      height,
      rightProfile,
      options.prevRight ? (options.mirror ? { x: 1 - options.prevRight.x, y: options.prevRight.y } : options.prevRight) : null,
      options.prevVelRight ? (options.mirror ? { x: -options.prevVelRight.x, y: options.prevVelRight.y } : options.prevVelRight) : null,
      options.handHintRight ? (options.mirror ? { x: 1 - options.handHintRight.x, y: options.handHintRight.y } : options.handHintRight) : null,
      options.roiRadiusNorm,
      dtSec,
      this.maskBuf,
      this.cleanBuf,
      this.visitedBuf,
      this.queueBuf,
      finalLeftRes.best?.centroid ?? null,
    );

    const finalRightRes =
      rightRes.best === null && options.roiRadiusNorm && options.roiRadiusNorm < 0.9
        ? findBestBlob(
            rgba,
            width,
            height,
            rightProfile,
            options.prevRight ? (options.mirror ? { x: 1 - options.prevRight.x, y: options.prevRight.y } : options.prevRight) : null,
            options.prevVelRight ? (options.mirror ? { x: -options.prevVelRight.x, y: options.prevVelRight.y } : options.prevVelRight) : null,
            options.handHintRight ? (options.mirror ? { x: 1 - options.handHintRight.x, y: options.handHintRight.y } : options.handHintRight) : null,
            undefined,
            dtSec,
            this.maskBuf,
            this.cleanBuf,
            this.visitedBuf,
            this.queueBuf,
            finalLeftRes.best?.centroid ?? null,
          )
        : rightRes;

    const mapOut = (cand: ColorBlobCandidate | null): ColorBlobCandidate | null => {
      if (!cand) return null;
      return options.mirror
        ? { ...cand, centroid: { x: 1 - cand.centroid.x, y: cand.centroid.y } }
        : cand;
    };

    const backgroundConflict =
      finalLeftRes.totalMatchFrac > 0.14 || finalRightRes.totalMatchFrac > 0.14;

    return {
      left: mapOut(finalLeftRes.best),
      right: mapOut(finalRightRes.best),
      avgBrightness,
      lowLight,
      backgroundConflict,
      blobCountLeft: finalLeftRes.count,
      blobCountRight: finalRightRes.count,
    };
  }
}
