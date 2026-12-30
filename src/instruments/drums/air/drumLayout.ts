/**
 * Normalized adaptive drum layout model, kit presets, left-handed mirroring,
 * overlap/reachability warnings, location-based articulation resolution,
 * and Place-by-Striking robust median aggregation.
 *
 * Pure TypeScript / DOM-free (Vitest & Web Worker safe).
 */

import type { DrumPieceId } from '@/instruments/drums/drumSpecs';
import type {
  DrumArticulation,
  DrumLayoutPresetId,
  DrumPad,
} from '@/instruments/drums/air/types';
import type { Vector2 } from '@/types';
import { clamp } from '@/utils/math';

function makePad(cfg: {
  id: string;
  name: string;
  pieceId: DrumPieceId;
  center: Vector2;
  radiusX: number;
  radiusY: number;
  color: string;
  articulation?: DrumArticulation;
  rotation?: number;
  innerZoneRatio?: number;
  enabled?: boolean;
}): DrumPad {
  const rot = cfg.rotation ?? 0;
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  // Horizontal finite strike plane across the upper/mid playable surface
  const halfSpan = cfg.radiusX * 0.96;
  const strikeSurface = {
    start: { x: cfg.center.x - halfSpan * cos, y: cfg.center.y - halfSpan * sin },
    end: { x: cfg.center.x + halfSpan * cos, y: cfg.center.y + halfSpan * sin },
  };
  // Normal points UP (from which intentional downward strokes arrive)
  const strikeNormal = { x: sin, y: -cos };
  const defaultArticulation: DrumArticulation =
    cfg.pieceId === 'hihat-open'
      ? 'open'
      : cfg.pieceId === 'hihat-closed'
        ? 'closed'
        : cfg.pieceId === 'crash' || cfg.pieceId === 'ride'
          ? 'bow'
          : 'center';

  return {
    id: cfg.id,
    name: cfg.name,
    pieceId: cfg.pieceId,
    articulation: cfg.articulation ?? defaultArticulation,
    center: { ...cfg.center },
    radiusX: cfg.radiusX,
    radiusY: cfg.radiusY,
    rotation: rot,
    strikeNormal,
    strikeSurface,
    strikeDepthOffset: 0,
    recoveryDepth: cfg.radiusY * 1.15,
    gain: 1.0,
    enabled: cfg.enabled ?? true,
    color: cfg.color,
    innerZoneRatio: cfg.innerZoneRatio ?? 0.45,
  };
}

/** Rebuilds a pad's strike surface & normal whenever center, size, or rotation changes. */
export function refreshPadGeometry(pad: DrumPad): DrumPad {
  const cos = Math.cos(pad.rotation);
  const sin = Math.sin(pad.rotation);
  const halfSpan = pad.radiusX * 0.98;
  const depthOff = pad.strikeDepthOffset ?? 0;
  const cx = pad.center.x + sin * depthOff;
  const cy = pad.center.y - cos * depthOff;
  return {
    ...pad,
    strikeSurface: {
      start: { x: cx - halfSpan * cos, y: cy - halfSpan * sin },
      end: { x: cx + halfSpan * cos, y: cy + halfSpan * sin },
    },
    strikeNormal: { x: sin, y: -cos },
    recoveryDepth: pad.recoveryDepth ?? pad.radiusY * 1.15,
  };
}

export function createDrumLayoutPreset(presetId: DrumLayoutPresetId): DrumPad[] {
  switch (presetId) {
    case 'starter':
      // Three large ergonomic targets (Snare, Hi-Hat, Tom) for immediate first hits
      return [
        makePad({ id: 'hihat', name: 'Hi-Hat', pieceId: 'hihat-closed', center: { x: 0.22, y: 0.58 }, radiusX: 0.13, radiusY: 0.068, color: '#DDB77A' }),
        makePad({ id: 'snare', name: 'Snare', pieceId: 'snare', center: { x: 0.5, y: 0.68 }, radiusX: 0.135, radiusY: 0.082, color: '#E8E2D6' }),
        makePad({ id: 'tom-mid', name: 'Tom', pieceId: 'tom-mid', center: { x: 0.78, y: 0.58 }, radiusX: 0.13, radiusY: 0.08, color: '#72D9C2' }),
      ];

    case 'beginner':
      // Four large, comfortably separated strike targets for first-time players
      return [
        makePad({ id: 'hihat', name: 'Hi-Hat', pieceId: 'hihat-closed', center: { x: 0.2, y: 0.56 }, radiusX: 0.11, radiusY: 0.06, color: '#DDB77A' }),
        makePad({ id: 'snare', name: 'Snare', pieceId: 'snare', center: { x: 0.41, y: 0.68 }, radiusX: 0.11, radiusY: 0.07, color: '#E8E2D6' }),
        makePad({ id: 'tom-mid', name: 'Tom', pieceId: 'tom-mid', center: { x: 0.62, y: 0.6 }, radiusX: 0.11, radiusY: 0.07, color: '#72D9C2' }),
        makePad({ id: 'crash', name: 'Crash', pieceId: 'crash', center: { x: 0.82, y: 0.52 }, radiusX: 0.11, radiusY: 0.055, color: '#E9A36B' }),
      ];

    case 'compact':
      return [
        makePad({ id: 'hihat', name: 'Hi-Hat', pieceId: 'hihat-closed', center: { x: 0.22, y: 0.58 }, radiusX: 0.09, radiusY: 0.05, color: '#DDB77A' }),
        makePad({ id: 'snare', name: 'Snare', pieceId: 'snare', center: { x: 0.39, y: 0.72 }, radiusX: 0.095, radiusY: 0.06, color: '#E8E2D6' }),
        makePad({ id: 'tom-high', name: 'High Tom', pieceId: 'tom-high', center: { x: 0.48, y: 0.52 }, radiusX: 0.08, radiusY: 0.05, color: '#72D9C2' }),
        makePad({ id: 'tom-floor', name: 'Floor Tom', pieceId: 'tom-floor', center: { x: 0.68, y: 0.72 }, radiusX: 0.095, radiusY: 0.06, color: '#82AEE6' }),
        makePad({ id: 'crash', name: 'Crash', pieceId: 'crash', center: { x: 0.74, y: 0.48 }, radiusX: 0.095, radiusY: 0.048, color: '#E9A36B' }),
      ];

    case 'jazz':
      return [
        makePad({ id: 'hihat', name: 'Hi-Hat', pieceId: 'hihat-closed', center: { x: 0.18, y: 0.58 }, radiusX: 0.088, radiusY: 0.048, color: '#DDB77A' }),
        makePad({ id: 'snare', name: 'Snare', pieceId: 'snare', center: { x: 0.36, y: 0.72 }, radiusX: 0.095, radiusY: 0.06, color: '#E8E2D6' }),
        makePad({ id: 'tom-high', name: 'Rack Tom', pieceId: 'tom-high', center: { x: 0.48, y: 0.52 }, radiusX: 0.078, radiusY: 0.05, color: '#A995EF' }),
        makePad({ id: 'ride', name: 'Ride', pieceId: 'ride', center: { x: 0.74, y: 0.5 }, radiusX: 0.115, radiusY: 0.058, color: '#DDB77A' }),
        makePad({ id: 'tom-floor', name: 'Floor Tom', pieceId: 'tom-floor', center: { x: 0.72, y: 0.74 }, radiusX: 0.092, radiusY: 0.06, color: '#72D9C2' }),
      ];

    case 'electronic':
      return [
        makePad({ id: 'hihat', name: 'Hat', pieceId: 'hihat-closed', center: { x: 0.18, y: 0.62 }, radiusX: 0.09, radiusY: 0.055, color: '#72D9C2' }),
        makePad({ id: 'snare', name: 'Snare', pieceId: 'snare', center: { x: 0.36, y: 0.62 }, radiusX: 0.09, radiusY: 0.055, color: '#A995EF' }),
        makePad({ id: 'tom-high', name: 'Tom 1', pieceId: 'tom-high', center: { x: 0.54, y: 0.62 }, radiusX: 0.09, radiusY: 0.055, color: '#DDB77A' }),
        makePad({ id: 'tom-mid', name: 'Tom 2', pieceId: 'tom-mid', center: { x: 0.72, y: 0.62 }, radiusX: 0.09, radiusY: 0.055, color: '#E9A36B' }),
        makePad({ id: 'crash', name: 'FX Crash', pieceId: 'crash', center: { x: 0.87, y: 0.46 }, radiusX: 0.085, radiusY: 0.048, color: '#E47878' }),
        makePad({ id: 'rimshot', name: 'Rim', pieceId: 'rimshot', center: { x: 0.27, y: 0.44 }, radiusX: 0.08, radiusY: 0.045, color: '#72D9C2' }),
      ];

    case 'rock':
    case 'acoustic':
    case 'custom':
    default:
      // Full ergonomic acoustic kit (kick is primarily triggered via pedal/Space/pad, shown visually low center)
      return [
        makePad({ id: 'crash', name: 'Crash', pieceId: 'crash', center: { x: 0.17, y: 0.37 }, radiusX: 0.092, radiusY: 0.046, color: '#E9A36B' }),
        makePad({ id: 'hihat', name: 'Hi-Hat', pieceId: 'hihat-closed', center: { x: 0.16, y: 0.62 }, radiusX: 0.086, radiusY: 0.046, color: '#DDB77A' }),
        makePad({ id: 'snare', name: 'Snare', pieceId: 'snare', center: { x: 0.34, y: 0.74 }, radiusX: 0.092, radiusY: 0.058, color: '#EDE7DC' }),
        makePad({ id: 'tom-high', name: 'High Tom', pieceId: 'tom-high', center: { x: 0.42, y: 0.49 }, radiusX: 0.076, radiusY: 0.05, color: '#72D9C2' }),
        makePad({ id: 'tom-mid', name: 'Mid Tom', pieceId: 'tom-mid', center: { x: 0.6, y: 0.49 }, radiusX: 0.08, radiusY: 0.052, color: '#82AEE6' }),
        makePad({ id: 'ride', name: 'Ride', pieceId: 'ride', center: { x: 0.83, y: 0.41 }, radiusX: 0.1, radiusY: 0.05, color: '#DDB77A' }),
        makePad({ id: 'tom-floor', name: 'Floor Tom', pieceId: 'tom-floor', center: { x: 0.76, y: 0.72 }, radiusX: 0.094, radiusY: 0.06, color: '#A995EF' }),
        makePad({ id: 'kick', name: 'Kick', pieceId: 'kick', center: { x: 0.51, y: 0.84 }, radiusX: 0.088, radiusY: 0.072, color: '#4B505C', enabled: true }),
      ];
  }
}

export function mirrorDrumLayout(pads: readonly DrumPad[]): DrumPad[] {
  return pads.map((p) =>
    refreshPadGeometry({
      ...p,
      center: { x: 1 - p.center.x, y: p.center.y },
      rotation: -p.rotation,
    }),
  );
}

export function scaleAndShiftDrumLayout(
  pads: readonly DrumPad[],
  globalScale: number,
  verticalOffset: number,
): DrumPad[] {
  const s = clamp(globalScale, 0.65, 1.35);
  const dy = clamp(verticalOffset, -0.25, 0.25);
  return pads.map((p) => {
    const cx = clamp(0.5 + (p.center.x - 0.5) * s, 0.09, 0.91);
    const cy = clamp(0.6 + (p.center.y - 0.6) * s + dy, 0.18, 0.9);
    return refreshPadGeometry({
      ...p,
      center: { x: cx, y: cy },
      radiusX: clamp(p.radiusX * s, 0.045, 0.18),
      radiusY: clamp(p.radiusY * s, 0.032, 0.13),
    });
  });
}

/** Detects overlapping horizontal strike surfaces or unreachable edge pads. */
export function validateDrumLayout(pads: readonly DrumPad[]): string[] {
  const warnings: string[] = [];
  const active = pads.filter((p) => p.enabled);
  for (let i = 0; i < active.length; i++) {
    const a = active[i]!;
    if (a.center.x < 0.07 || a.center.x > 0.93 || a.center.y < 0.15 || a.center.y > 0.93) {
      warnings.push(`${a.name} is very close to the viewport edge and may be hard to strike.`);
    }
    for (let j = i + 1; j < active.length; j++) {
      const b = active[j]!;
      const dx = Math.abs(a.center.x - b.center.x);
      const dy = Math.abs(a.center.y - b.center.y);
      if (dx < (a.radiusX + b.radiusX) * 0.72 && dy < (a.radiusY + b.radiusY) * 0.95) {
        warnings.push(`${a.name} and ${b.name} overlap closely — consider separating them.`);
      }
    }
  }
  return warnings;
}

/** Resolves meaningful location-based articulation for supported drum pieces. */
export function resolveArticulationFromImpact(
  pad: DrumPad,
  localRadius: number,
  hiHatOpen: boolean,
): DrumArticulation {
  if (pad.pieceId === 'hihat-closed' || pad.pieceId === 'hihat-open') {
    return hiHatOpen ? 'open' : 'closed';
  }
  if (pad.pieceId === 'snare') {
    if (localRadius >= 0.86) return 'rimshot';
    if (localRadius >= 0.58) return 'edge';
    return 'center';
  }
  if (pad.pieceId === 'crash' || pad.pieceId === 'ride') {
    if (localRadius <= 0.34) return 'bell';
    if (localRadius >= 0.78) return 'edge';
    return 'bow';
  }
  if (pad.pieceId === 'tom-high' || pad.pieceId === 'tom-mid' || pad.pieceId === 'tom-floor') {
    return localRadius >= 0.65 ? 'edge' : 'center';
  }
  return pad.articulation;
}

function median(vals: readonly number[]): number {
  if (vals.length === 0) return 0;
  const sorted = [...vals].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) * 0.5;
}

/**
 * Place-by-Striking aggregator: collects downward-to-rebound turning points and
 * robustly computes the median preferred pad position while rejecting outliers.
 */
export class PlaceByStrikingAggregator {
  private readonly points: Vector2[] = [];
  private readonly normals: Vector2[] = [];

  addStrikePoint(point: Vector2, incomingDirection?: Vector2): void {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return;
    this.points.push({ x: clamp(point.x, 0.08, 0.92), y: clamp(point.y, 0.16, 0.88) });
    if (incomingDirection && Math.hypot(incomingDirection.x, incomingDirection.y) > 0.01) {
      const len = Math.hypot(incomingDirection.x, incomingDirection.y);
      // Normal opposes incoming movement
      this.normals.push({ x: -incomingDirection.x / len, y: -incomingDirection.y / len });
    }
  }

  getCount(): number {
    return this.points.length;
  }

  estimate(): { center: Vector2; normal: Vector2; acceptedCount: number } | null {
    if (this.points.length === 0) return null;
    const mx = median(this.points.map((p) => p.x));
    const my = median(this.points.map((p) => p.y));
    // Reject obvious outliers further than 0.25 normalized units from median
    const inliers = this.points.filter((p) => Math.hypot(p.x - mx, p.y - my) <= 0.25);
    const use = inliers.length > 0 ? inliers : this.points;
    const cx = median(use.map((p) => p.x));
    const cy = median(use.map((p) => p.y));

    let nx = 0;
    let ny = -1;
    if (this.normals.length > 0) {
      nx = median(this.normals.map((n) => n.x));
      ny = median(this.normals.map((n) => n.y));
      const len = Math.hypot(nx, ny) || 1;
      nx /= len;
      ny /= len;
    }

    return {
      center: { x: cx, y: cy },
      normal: { x: nx, y: ny },
      acceptedCount: use.length,
    };
  }

  reset(): void {
    this.points.length = 0;
    this.normals.length = 0;
  }
}
