import { DEFAULT_INTERACTION_CONFIG } from '@/config/defaults';
import type { SegmentIntersection, StringDefinition, Vector2 } from '@/types';
import { clamp, isFiniteVector } from '@/utils/math';

const EPSILON = 1e-9;

/**
 * Signed perpendicular distance from `point` to the line through `start -> end`,
 * using the unit normal `(-dy / L, dx / L)`.
 */
export function signedDistanceToString(
  point: Vector2,
  str: Pick<StringDefinition, 'start' | 'end'>,
): number {
  const dx = str.end.x - str.start.x;
  const dy = str.end.y - str.start.y;
  const len = Math.hypot(dx, dy);
  if (len <= EPSILON) return Number.POSITIVE_INFINITY;
  const nx = -dy / len;
  const ny = dx / len;
  return (point.x - str.start.x) * nx + (point.y - str.start.y) * ny;
}

/**
 * Closest point projection onto finite segment `start -> end`.
 */
export function closestPointOnString(
  point: Vector2,
  str: Pick<StringDefinition, 'start' | 'end'>,
): { u: number; distance: number; closest: Vector2 } {
  const dx = str.end.x - str.start.x;
  const dy = str.end.y - str.start.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= EPSILON) {
    return {
      u: 0,
      distance: Math.hypot(point.x - str.start.x, point.y - str.start.y),
      closest: { x: str.start.x, y: str.start.y },
    };
  }
  const u = clamp(((point.x - str.start.x) * dx + (point.y - str.start.y) * dy) / lenSq, 0, 1);
  const closest = {
    x: str.start.x + u * dx,
    y: str.start.y + u * dy,
  };
  return {
    u,
    distance: Math.hypot(point.x - closest.x, point.y - closest.y),
    closest,
  };
}

export interface CrossingOptions {
  endpointTolerance?: number;
  maxReferenceSpeed?: number;
  minVelocity?: number;
  sensitivity?: number;
  /** Viewport width / height aspect ratio for isotropic velocity measurement. */
  aspectRatio?: number;
}

/**
 * Continuous finite segment-to-segment intersection between:
 *   Movement: P(t) = prev + t * (curr - prev),  t in [0, 1]
 *   String:   S(u) = start + u * (end - start), u in [0, 1]
 *
 * Returns null for invalid coordinates, zero-length segments, zero/negative dt,
 * parallel/collinear segments, or intersections outside finite bounds.
 */
export function detectSegmentStringCrossing(
  prev: Vector2,
  prevTimestampMs: number,
  curr: Vector2,
  currTimestampMs: number,
  str: Pick<StringDefinition, 'start' | 'end'>,
  options: CrossingOptions = {},
): SegmentIntersection | null {
  if (
    !isFiniteVector(prev) ||
    !isFiniteVector(curr) ||
    !isFiniteVector(str.start) ||
    !isFiniteVector(str.end) ||
    !Number.isFinite(prevTimestampMs) ||
    !Number.isFinite(currTimestampMs)
  ) {
    return null;
  }

  const dtMs = currTimestampMs - prevTimestampMs;
  if (dtMs <= 0) return null;

  const endpointTolerance = options.endpointTolerance ?? 0.002;
  const maxReferenceSpeed =
    options.maxReferenceSpeed ?? DEFAULT_INTERACTION_CONFIG.maxReferenceSpeed;
  const minVelocity = options.minVelocity ?? DEFAULT_INTERACTION_CONFIG.minVelocity;
  const sensitivity =
    options.sensitivity !== undefined && Number.isFinite(options.sensitivity) && options.sensitivity > 0
      ? options.sensitivity
      : 1;
  const aspect =
    options.aspectRatio !== undefined && Number.isFinite(options.aspectRatio) && options.aspectRatio > 0
      ? options.aspectRatio
      : 1;

  // String vector S = end - start
  const sx = str.end.x - str.start.x;
  const sy = str.end.y - str.start.y;
  const stringLen = Math.hypot(sx, sy);
  if (stringLen <= EPSILON) return null;

  // Movement vector M = curr - prev
  const mx = curr.x - prev.x;
  const my = curr.y - prev.y;
  const moveLen = Math.hypot(mx, my);
  if (moveLen <= EPSILON) return null;

  // 2D cross product M x S
  const denom = mx * sy - my * sx;
  const absDenom = Math.abs(denom);
  // Nearly-parallel / collinear tolerance relative to segment lengths.
  if (absDenom <= EPSILON * Math.max(1, moveLen * stringLen)) {
    return null;
  }

  const qpx = str.start.x - prev.x;
  const qpy = str.start.y - prev.y;

  // t along movement P0 -> P1; u along string S0 -> S1
  const t = (qpx * sy - qpy * sx) / denom;
  const u = (qpx * my - qpy * mx) / denom;

  if (t < -EPSILON || t > 1 + EPSILON) return null;
  if (u < -endpointTolerance || u > 1 + endpointTolerance) return null;

  // String unit normal in normalized coords
  const nx = -sy / stringLen;
  const ny = sx / stringLen;
  const dPrev = (prev.x - str.start.x) * nx + (prev.y - str.start.y) * ny;
  const dCurr = (curr.x - str.start.x) * nx + (curr.y - str.start.y) * ny;
  const deltaNormal = dCurr - dPrev;
  if (Math.abs(deltaNormal) <= EPSILON) return null;

  const direction: -1 | 1 = deltaNormal >= 0 ? 1 : -1;

  // Aspect-corrected perpendicular speed so horizontal and vertical strings respond consistently.
  const scaledNx = nx * aspect;
  const scaledNy = ny;
  const scaledNormalLen = Math.hypot(scaledNx, scaledNy) || 1;
  const aspectDelta =
    ((curr.x - prev.x) * aspect * (scaledNx / scaledNormalLen)) +
    ((curr.y - prev.y) * (scaledNy / scaledNormalLen));
  const perpendicularSpeed = Math.abs(aspectDelta) / (dtMs / 1000);

  const clampedT = clamp(t, 0, 1);
  const clampedU = clamp(u, 0, 1);

  // Expressive nonlinear response curve: soft low-velocity plucks, controlled high-velocity peak.
  const rawNorm = clamp(
    (perpendicularSpeed - minVelocity * 0.5) /
      Math.max(EPSILON, maxReferenceSpeed - minVelocity * 0.5),
    0,
    1,
  );
  const curved = Math.pow(rawNorm, 0.72) * sensitivity;
  const intensity = clamp(curved, 0.08, 1.0);

  return {
    moveT: clampedT,
    stringU: clampedU,
    point: {
      x: str.start.x + clampedU * sx,
      y: str.start.y + clampedU * sy,
    },
    direction,
    timestamp: prevTimestampMs + clampedT * dtMs,
    perpendicularSpeed,
    intensity,
  };
}
