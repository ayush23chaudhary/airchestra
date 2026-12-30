/**
 * Pure Air Mallet strike detector for Xylophone webcam hand tracking.
 * Prevents horizontal-sweep false triggers by requiring:
 * - Downward vertical velocity exceeding a configurable threshold
 * - Entry into a valid bar strike zone
 * - Independent per-hand spatial rearming (must rise above the bar before striking again)
 * - Clean cancellation on tracking loss
 */

export interface MalletBarZone {
  id: string;
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

export interface MalletSample {
  handId: string;
  x: number;
  y: number;
  timestampMs: number;
}

interface HandMalletState {
  x: number;
  y: number;
  timestampMs: number;
  armed: boolean;
  lastBarId: string | null;
}

export interface MalletStrikeEvent {
  handId: string;
  barId: string;
  velocity: number;
  timestampMs: number;
}

export class AirMalletDetector {
  private readonly hands = new Map<string, HandMalletState>();
  private readonly downwardVelocityThreshold: number;
  private readonly rearmClearanceY: number;

  constructor(options?: { downwardVelocityThreshold?: number; rearmClearanceY?: number }) {
    // Normalized viewport units per second (positive Y = downward)
    this.downwardVelocityThreshold = options?.downwardVelocityThreshold ?? 0.65;
    this.rearmClearanceY = options?.rearmClearanceY ?? 0.06;
  }

  processSample(
    sample: MalletSample,
    bars: readonly MalletBarZone[],
  ): MalletStrikeEvent | null {
    const prev = this.hands.get(sample.handId);
    if (!prev) {
      this.hands.set(sample.handId, {
        x: sample.x,
        y: sample.y,
        timestampMs: sample.timestampMs,
        armed: true,
        lastBarId: null,
      });
      return null;
    }

    const dtSec = (sample.timestampMs - prev.timestampMs) / 1000;
    if (dtSec <= 0 || dtSec > 0.5) {
      // Stale sample or invalid timestamp — reset safely without striking
      prev.x = sample.x;
      prev.y = sample.y;
      prev.timestampMs = sample.timestampMs;
      prev.armed = true;
      return null;
    }

    const vy = (sample.y - prev.y) / dtSec;
    const hitBar = bars.find(
      (b) =>
        sample.x >= b.xMin &&
        sample.x <= b.xMax &&
        sample.y >= b.yMin &&
        sample.y <= b.yMax,
    );

    // Rearm once the hand rises above the bar zone
    if (!prev.armed) {
      const refBar = bars.find((b) => b.id === prev.lastBarId);
      const cleared = refBar
        ? sample.y < refBar.yMin - this.rearmClearanceY
        : !hitBar;
      if (cleared) {
        prev.armed = true;
        prev.lastBarId = null;
      }
    }

    let strike: MalletStrikeEvent | null = null;
    if (prev.armed && hitBar && vy >= this.downwardVelocityThreshold) {
      prev.armed = false;
      prev.lastBarId = hitBar.id;
      const normVel = Math.max(0.2, Math.min(1, vy / 2.5));
      strike = {
        handId: sample.handId,
        barId: hitBar.id,
        velocity: normVel,
        timestampMs: sample.timestampMs,
      };
    }

    prev.x = sample.x;
    prev.y = sample.y;
    prev.timestampMs = sample.timestampMs;
    return strike;
  }

  onTrackingLost(handId: string): void {
    this.hands.delete(handId);
  }

  reset(): void {
    this.hands.clear();
  }
}
