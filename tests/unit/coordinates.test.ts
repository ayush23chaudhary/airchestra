import { describe, expect, it } from 'vitest';
import {
  cameraToViewport,
  computeObjectCoverMetrics,
  displayToBackingPixels,
  displayToViewport,
  viewportToDisplay,
} from '@/utils/coordinates';

describe('coordinates', () => {
  it('mirrors camera X coordinate exactly once when mirror is enabled', () => {
    const mapped = cameraToViewport({ x: 0.25, y: 0.4 }, 1280, 720, 1280, 720, true);
    expect(mapped.x).toBeCloseTo(0.75, 5);
    expect(mapped.y).toBeCloseTo(0.4, 5);

    const unmirrored = cameraToViewport({ x: 0.25, y: 0.4 }, 1280, 720, 1280, 720, false);
    expect(unmirrored.x).toBeCloseTo(0.25, 5);
    expect(unmirrored.y).toBeCloseTo(0.4, 5);
  });

  it('accounts for horizontal object-fit: cover cropping when video is wider than viewport', () => {
    // 16:9 camera (1280x720) inside a square 720x720 viewport
    const fit = computeObjectCoverMetrics(1280, 720, 720, 720);
    expect(fit.renderedWidth).toBeCloseTo(1280, 3);
    expect(fit.renderedHeight).toBeCloseTo(720, 3);
    expect(fit.offsetX).toBeCloseTo(280, 3);
    expect(fit.offsetY).toBeCloseTo(0, 3);

    // Center stays at center (0.5, 0.5)
    const center = cameraToViewport({ x: 0.5, y: 0.5 }, 1280, 720, 720, 720, true);
    expect(center.x).toBeCloseTo(0.5, 5);
    expect(center.y).toBeCloseTo(0.5, 5);

    // Left edge of visible square crop is at mirrored u = 280 / 1280 = 0.21875
    const leftEdge = cameraToViewport({ x: 1 - 280 / 1280, y: 0.5 }, 1280, 720, 720, 720, true);
    expect(leftEdge.x).toBeCloseTo(0, 4);
  });

  it('accounts for vertical object-fit: cover cropping when viewport is wider than video', () => {
    // 4:3 camera (640x480) inside 16:9 viewport (1280x720)
    const fit = computeObjectCoverMetrics(640, 480, 1280, 720);
    expect(fit.renderedWidth).toBeCloseTo(1280, 3);
    expect(fit.renderedHeight).toBeCloseTo(960, 3);
    expect(fit.offsetX).toBeCloseTo(0, 3);
    expect(fit.offsetY).toBeCloseTo(120, 3);

    const center = cameraToViewport({ x: 0.5, y: 0.5 }, 640, 480, 1280, 720, false);
    expect(center.x).toBeCloseTo(0.5, 5);
    expect(center.y).toBeCloseTo(0.5, 5);
  });

  it('round-trips viewportToDisplay and displayToViewport accurately', () => {
    const vp = { x: 0.37, y: 0.62 };
    const px = viewportToDisplay(vp, 1440, 900);
    const back = displayToViewport(px, 1440, 900);
    expect(back.x).toBeCloseTo(vp.x, 6);
    expect(back.y).toBeCloseTo(vp.y, 6);
  });

  it('scales CSS pixels by devicePixelRatio safely', () => {
    const backing = displayToBackingPixels({ x: 100, y: 200 }, 2);
    expect(backing).toEqual({ x: 200, y: 400 });
    expect(displayToBackingPixels({ x: 100, y: 200 }, 0)).toEqual({ x: 100, y: 200 });
  });
});
