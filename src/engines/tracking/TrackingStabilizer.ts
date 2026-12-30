import { DEFAULT_INTERACTION_CONFIG, DEFAULT_ONE_EURO_CONFIG } from '@/config/defaults';
import { OneEuroFilter2D } from '@/engines/tracking/OneEuroFilter';
import type { InputSource, OneEuroFilterConfig, TrackingPoint, Vector2 } from '@/types';
import { distance, isFiniteVector } from '@/utils/math';

export interface StabilizedSample {
  /** Whether the sample is valid and safe to feed into interaction collision detection. */
  valid: boolean;
  /** Whether tracking state was reset on this sample (do NOT connect previous segment). */
  resetOccurred: boolean;
  /** Stabilized point in normalized viewport coordinates. */
  point: TrackingPoint | null;
  /** Raw unfiltered point in normalized viewport coordinates. */
  rawPoint: Vector2 | null;
  /** Estimated velocity in normalized viewport units per second. */
  velocity: Vector2;
  /** Speed magnitude in normalized viewport units per second. */
  speed: number;
}

export interface TrackingStabilizerOptions {
  filter?: Partial<OneEuroFilterConfig>;
  maxTrackingGapMs?: number;
  maxJumpDistance?: number;
}

/**
 * Stabilizes incoming TrackingPoints using a 2D One Euro Filter while enforcing
 * safe resets across tracking gaps, hand/source switches, and spatial discontinuities.
 */
export class TrackingStabilizer {
  private readonly filter: OneEuroFilter2D;
  private maxTrackingGapMs: number;
  private maxJumpDistance: number;

  private lastSource: InputSource | null = null;
  private lastTrackingId: string | null = null;
  private lastTimestamp: number | null = null;
  private lastFiltered: Vector2 | null = null;

  constructor(options: TrackingStabilizerOptions = {}) {
    this.filter = new OneEuroFilter2D({
      ...DEFAULT_ONE_EURO_CONFIG,
      ...options.filter,
    });
    this.maxTrackingGapMs = options.maxTrackingGapMs ?? DEFAULT_INTERACTION_CONFIG.maxTrackingGapMs;
    this.maxJumpDistance = options.maxJumpDistance ?? DEFAULT_INTERACTION_CONFIG.maxJumpDistance;
  }

  setFilterConfig(config: Partial<OneEuroFilterConfig>): void {
    this.filter.setConfig(config);
  }

  process(input: TrackingPoint | null): StabilizedSample {
    if (!input || !isFiniteVector(input) || !Number.isFinite(input.timestamp)) {
      return {
        valid: false,
        resetOccurred: false,
        point: null,
        rawPoint: null,
        velocity: { x: 0, y: 0 },
        speed: 0,
      };
    }

    const rawPoint: Vector2 = { x: input.x, y: input.y };
    let resetOccurred = false;

    const sourceChanged = this.lastSource !== null && this.lastSource !== input.source;
    const trackingIdChanged = this.lastTrackingId !== null && this.lastTrackingId !== input.trackingId;
    const timeGap =
      this.lastTimestamp !== null ? input.timestamp - this.lastTimestamp : 0;
    const longGap = this.lastTimestamp !== null && (timeGap > this.maxTrackingGapMs || timeGap < 0);
    const jumpTooLarge =
      this.lastFiltered !== null &&
      input.source === 'camera' &&
      distance(this.lastFiltered, rawPoint) > this.maxJumpDistance;

    if (sourceChanged || trackingIdChanged || longGap || jumpTooLarge) {
      this.reset();
      resetOccurred = true;
    }

    // Pointer inputs (mouse/touch) are already crisp; apply light or no lag-inducing filter.
    const filtered =
      input.source === 'mouse' || input.source === 'touch'
        ? rawPoint
        : this.filter.filter(rawPoint, input.timestamp);

    let vx = 0;
    let vy = 0;
    if (!resetOccurred && this.lastFiltered !== null && this.lastTimestamp !== null) {
      const dtMs = input.timestamp - this.lastTimestamp;
      if (dtMs > 0) {
        const dtSec = dtMs / 1000;
        vx = (filtered.x - this.lastFiltered.x) / dtSec;
        vy = (filtered.y - this.lastFiltered.y) / dtSec;
      }
    }

    this.lastSource = input.source;
    this.lastTrackingId = input.trackingId;
    this.lastTimestamp = input.timestamp;
    this.lastFiltered = { x: filtered.x, y: filtered.y };

    return {
      valid: true,
      resetOccurred,
      point: {
        x: filtered.x,
        y: filtered.y,
        timestamp: input.timestamp,
        source: input.source,
        trackingId: input.trackingId,
      },
      rawPoint,
      velocity: { x: vx, y: vy },
      speed: Math.hypot(vx, vy),
    };
  }

  reset(): void {
    this.filter.reset();
    this.lastSource = null;
    this.lastTrackingId = null;
    this.lastTimestamp = null;
    this.lastFiltered = null;
  }
}
