import type { StringDefinition, Vector2 } from '@/types';
import { clamp, distance, isFiniteVector } from '@/utils/math';

export const MAX_CUSTOM_STRINGS = 24;
export const MIN_STRING_LENGTH = 0.08;
export const MAX_STRING_LENGTH = 1.25;
export const DUPLICATE_ENDPOINT_TOLERANCE = 0.025;
export const VIEWPORT_PADDING = 0.03;

export interface GeometryValidationResult {
  valid: boolean;
  length: number;
  reason?: string;
}

export function clampToViewport(pt: Vector2, pad = VIEWPORT_PADDING): Vector2 {
  return {
    x: clamp(pt.x, pad, 1 - pad),
    y: clamp(pt.y, pad, 1 - pad),
  };
}

/**
 * Validates candidate string endpoints against bounds, length limits, string cap,
 * and near-identical (including reversed) duplicates.
 * Intersecting strings are explicitly permitted by design.
 */
export function validateStringGeometry(
  start: Vector2,
  end: Vector2,
  existingStrings: readonly Pick<StringDefinition, 'id' | 'start' | 'end'>[],
  options: {
    ignoreId?: string;
    maxStrings?: number;
    minLength?: number;
    maxLength?: number;
    duplicateTolerance?: number;
  } = {},
): GeometryValidationResult {
  if (!isFiniteVector(start) || !isFiniteVector(end)) {
    return { valid: false, length: 0, reason: 'Invalid coordinates' };
  }

  const maxStrings = options.maxStrings ?? MAX_CUSTOM_STRINGS;
  if (
    !options.ignoreId &&
    existingStrings.length >= maxStrings
  ) {
    return {
      valid: false,
      length: distance(start, end),
      reason: `Maximum ${maxStrings} strings reached`,
    };
  }

  const len = distance(start, end);
  const minLength = options.minLength ?? MIN_STRING_LENGTH;
  const maxLength = options.maxLength ?? MAX_STRING_LENGTH;

  if (len < minLength) {
    return { valid: false, length: len, reason: 'Stretch further to place string' };
  }
  if (len > maxLength) {
    return { valid: false, length: len, reason: 'String exceeds maximum length' };
  }

  const dupTol = options.duplicateTolerance ?? DUPLICATE_ENDPOINT_TOLERANCE;
  for (let i = 0; i < existingStrings.length; i++) {
    const s = existingStrings[i]!;
    if (options.ignoreId && s.id === options.ignoreId) continue;
    const sameOrder = distance(start, s.start) < dupTol && distance(end, s.end) < dupTol;
    const reversedOrder = distance(start, s.end) < dupTol && distance(end, s.start) < dupTol;
    if (sameOrder || reversedOrder) {
      return { valid: false, length: len, reason: 'Duplicate string already exists' };
    }
  }

  return { valid: true, length: len };
}

export type HitTarget =
  | { kind: 'endpoint'; stringId: string; endpoint: 'start' | 'end'; distance: number }
  | { kind: 'body'; stringId: string; u: number; distance: number };

/**
 * Computes exact point-to-segment distance and parameter u in [0..1].
 */
export function pointToSegment(
  point: Vector2,
  start: Vector2,
  end: Vector2,
): { u: number; distance: number; closest: Vector2 } {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-10) {
    return { u: 0, distance: distance(point, start), closest: { ...start } };
  }
  const u = clamp(((point.x - start.x) * dx + (point.y - start.y) * dy) / lenSq, 0, 1);
  const closest = { x: start.x + u * dx, y: start.y + u * dy };
  return { u, distance: distance(point, closest), closest };
}

/**
 * Deterministic hit test for Edit mode.
 * Gives priority to endpoints inside `endpointRadius`, otherwise returns nearest body hit.
 */
export function hitTestStrings(
  point: Vector2,
  strings: readonly StringDefinition[],
  options: { endpointRadius?: number; bodyRadius?: number; selectedId?: string | null } = {},
): HitTarget | null {
  if (!isFiniteVector(point)) return null;
  const endpointRadius = options.endpointRadius ?? 0.04;
  const bodyRadius = options.bodyRadius ?? 0.032;

  let bestEndpoint: Extract<HitTarget, { kind: 'endpoint' }> | null = null;
  let bestBody: Extract<HitTarget, { kind: 'body' }> | null = null;

  for (let i = 0; i < strings.length; i++) {
    const s = strings[i]!;
    if (!s.enabled) continue;

    // Tiny tie-breaker bonus favors already-selected string when overlapping.
    const bias = s.id === options.selectedId ? -0.004 : 0;

    const dStart = distance(point, s.start);
    if (dStart <= endpointRadius) {
      const score = dStart + bias;
      if (!bestEndpoint || score < bestEndpoint.distance) {
        bestEndpoint = { kind: 'endpoint', stringId: s.id, endpoint: 'start', distance: dStart };
      }
    }

    const dEnd = distance(point, s.end);
    if (dEnd <= endpointRadius) {
      const score = dEnd + bias;
      if (!bestEndpoint || score < bestEndpoint.distance) {
        bestEndpoint = { kind: 'endpoint', stringId: s.id, endpoint: 'end', distance: dEnd };
      }
    }

    const seg = pointToSegment(point, s.start, s.end);
    if (seg.distance <= bodyRadius) {
      const score = seg.distance + bias;
      if (!bestBody || score < bestBody.distance) {
        bestBody = { kind: 'body', stringId: s.id, u: seg.u, distance: seg.distance };
      }
    }
  }

  return bestEndpoint ?? bestBody;
}

/**
 * Translates both endpoints by (dx, dy) while clamping within viewport bounds
 * and strictly preserving relative separation and string orientation.
 */
export function translateStringWithinBounds(
  start: Vector2,
  end: Vector2,
  delta: Vector2,
  pad = VIEWPORT_PADDING,
): { start: Vector2; end: Vector2 } {
  const minX = Math.min(start.x, end.x);
  const maxX = Math.max(start.x, end.x);
  const minY = Math.min(start.y, end.y);
  const maxY = Math.max(start.y, end.y);

  const clampedDx = clamp(delta.x, pad - minX, 1 - pad - maxX);
  const clampedDy = clamp(delta.y, pad - minY, 1 - pad - maxY);

  return {
    start: { x: start.x + clampedDx, y: start.y + clampedDy },
    end: { x: end.x + clampedDx, y: end.y + clampedDy },
  };
}
