import type { Vector2 } from '@/types';

export interface ViewportRect {
  width: number;
  height: number;
}

export interface VideoFitMetrics {
  /** Width of the scaled video frame in CSS pixels before cropping. */
  renderedWidth: number;
  /** Height of the scaled video frame in CSS pixels before cropping. */
  renderedHeight: number;
  /** Horizontal crop offset in CSS pixels (positive when video is wider than viewport). */
  offsetX: number;
  /** Vertical crop offset in CSS pixels (positive when video is taller than viewport). */
  offsetY: number;
}

/**
 * Computes exact layout metrics for a video rendered with CSS `object-fit: cover`
 * inside a container of size `viewport`.
 */
export function computeObjectCoverMetrics(
  sourceWidth: number,
  sourceHeight: number,
  viewportWidth: number,
  viewportHeight: number,
): VideoFitMetrics {
  if (
    !Number.isFinite(sourceWidth) ||
    !Number.isFinite(sourceHeight) ||
    !Number.isFinite(viewportWidth) ||
    !Number.isFinite(viewportHeight) ||
    sourceWidth <= 0 ||
    sourceHeight <= 0 ||
    viewportWidth <= 0 ||
    viewportHeight <= 0
  ) {
    return {
      renderedWidth: Math.max(0, viewportWidth),
      renderedHeight: Math.max(0, viewportHeight),
      offsetX: 0,
      offsetY: 0,
    };
  }

  const sourceAspect = sourceWidth / sourceHeight;
  const viewportAspect = viewportWidth / viewportHeight;

  let renderedWidth: number;
  let renderedHeight: number;

  if (sourceAspect > viewportAspect) {
    // Video is wider than viewport: match height and crop horizontally.
    renderedHeight = viewportHeight;
    renderedWidth = viewportHeight * sourceAspect;
  } else {
    // Video is taller than viewport: match width and crop vertically.
    renderedWidth = viewportWidth;
    renderedHeight = viewportWidth / sourceAspect;
  }

  return {
    renderedWidth,
    renderedHeight,
    offsetX: (renderedWidth - viewportWidth) * 0.5,
    offsetY: (renderedHeight - viewportHeight) * 0.5,
  };
}

/**
 * Authoritative transform: converts an unmirrored normalized camera coordinate [0..1]
 * (as returned by MediaPipe HandLandmarker) into normalized interaction viewport
 * coordinates [0..1], accounting for `object-fit: cover` cropping and horizontal
 * mirroring EXACTLY ONCE.
 */
export function cameraToViewport(
  cameraPoint: Vector2,
  sourceWidth: number,
  sourceHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  mirror: boolean,
): Vector2 {
  const safeX = Number.isFinite(cameraPoint.x) ? cameraPoint.x : 0.5;
  const safeY = Number.isFinite(cameraPoint.y) ? cameraPoint.y : 0.5;

  // Apply mirroring exactly once in camera-normalized space so crop symmetry matches
  // CSS `transform: scaleX(-1)` on an `object-fit: cover` video element.
  const u = mirror ? 1 - safeX : safeX;
  const v = safeY;

  if (viewportWidth <= 0 || viewportHeight <= 0) {
    return { x: u, y: v };
  }

  const fit = computeObjectCoverMetrics(sourceWidth, sourceHeight, viewportWidth, viewportHeight);
  const px = u * fit.renderedWidth - fit.offsetX;
  const py = v * fit.renderedHeight - fit.offsetY;

  return {
    x: px / viewportWidth,
    y: py / viewportHeight,
  };
}

/**
 * Converts normalized interaction viewport coordinates [0..1] into CSS display pixels.
 */
export function viewportToDisplay(point: Vector2, viewportWidth: number, viewportHeight: number): Vector2 {
  return {
    x: point.x * viewportWidth,
    y: point.y * viewportHeight,
  };
}

/**
 * Converts CSS display pixel coordinates (e.g., from PointerEvent relative to canvas rect)
 * into normalized interaction viewport coordinates [0..1].
 */
export function displayToViewport(point: Vector2, viewportWidth: number, viewportHeight: number): Vector2 {
  if (viewportWidth <= 0 || viewportHeight <= 0) {
    return { x: 0, y: 0 };
  }
  return {
    x: point.x / viewportWidth,
    y: point.y / viewportHeight,
  };
}

/**
 * Converts CSS display pixel coordinates to backing-store physical pixels for a given DPR.
 */
export function displayToBackingPixels(point: Vector2, devicePixelRatio: number): Vector2 {
  const dpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  return {
    x: point.x * dpr,
    y: point.y * dpr,
  };
}
