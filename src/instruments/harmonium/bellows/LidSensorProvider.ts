import type {
  LidAngleSample,
  LidAvailability,
  LidSensorProvider,
} from '@/instruments/harmonium/types';
import { clamp } from '@/utils/math';

interface NativeLidBridge {
  getAvailability: () => Promise<LidAvailability> | LidAvailability;
  start: () => Promise<void> | void;
  stop: () => void;
  onSample?: (cb: (sample: LidAngleSample) => void) => () => void;
}

declare global {
  interface Window {
    __AIRSTRINGS_LID_BRIDGE__?: NativeLidBridge;
  }
}

function getNativeBridge(): NativeLidBridge | undefined {
  return (globalThis as { __AIRSTRINGS_LID_BRIDGE__?: NativeLidBridge })
    .__AIRSTRINGS_LID_BRIDGE__;
}

/**
 * Honest platform-independent lid sensor provider.
 * Uses the optional native macOS WKWebView bridge ONLY when genuinely present.
 * Never fabricates hardware availability or angle readings from screen/orientation APIs.
 */
export class NativeBridgeLidProvider implements LidSensorProvider {
  private readonly listeners = new Set<(sample: LidAngleSample) => void>();
  private unsubNative: (() => void) | null = null;

  async getAvailability(): Promise<LidAvailability> {
    const nav = (globalThis as { navigator?: { userAgent?: string } }).navigator;
    if (!nav) {
      return {
        status: 'unsupported-platform',
        message: 'Lid angle sensor is only supported inside the optional macOS companion app.',
      };
    }

    const bridge = getNativeBridge();
    if (!bridge) {
      const isMac = /Macintosh|Mac OS X/i.test(nav.userAgent ?? '');
      return {
        status: isMac ? 'native-unavailable' : 'unsupported-platform',
        message: isMac
          ? 'Standard browsers do not expose MacBook hinge angle directly. Run the optional macOS companion app (native/macos/) for genuine lid sensing, or use Automatic / Keyboard / Virtual bellows.'
          : 'Physical lid angle sensing is unavailable on this platform. Use Automatic, Keyboard, or Virtual bellows.',
      };
    }

    try {
      return await bridge.getAvailability();
    } catch (err) {
      return {
        status: 'error',
        message: err instanceof Error ? err.message : 'Unable to query native lid sensor.',
      };
    }
  }

  async start(): Promise<void> {
    const bridge = getNativeBridge();
    if (!bridge) {
      throw new Error('Native lid bridge is not available.');
    }
    await bridge.start();
    if (bridge.onSample && !this.unsubNative) {
      this.unsubNative = bridge.onSample((sample) => {
        for (const fn of this.listeners) fn(sample);
      });
    }
  }

  stop(): void {
    const bridge = getNativeBridge();
    bridge?.stop();
    if (this.unsubNative) {
      this.unsubNative();
      this.unsubNative = null;
    }
  }

  subscribe(callback: (sample: LidAngleSample) => void): () => void {
    this.listeners.add(callback);
    return () => this.listeners.delete(callback);
  }
}

export interface LidMapperConfig {
  deadZoneDegPerSec: number;
  maxDegPerSec: number;
  maxPumpPerSample: number;
  staleTimeoutMs: number;
  maxJumpDegrees: number;
  reverseDirection: boolean;
  sensitivity: number;
}

export const DEFAULT_LID_MAPPER_CONFIG: LidMapperConfig = {
  deadZoneDegPerSec: 1.8,
  maxDegPerSec: 65,
  maxPumpPerSample: 0.45,
  staleTimeoutMs: 450,
  maxJumpDegrees: 35,
  reverseDirection: false,
  sensitivity: 1.0,
};

/**
 * Converts validated lid angle samples into bounded directional bellows airflow.
 * - Stationary lid produces zero new air.
 * - Stale, invalid, or wake-from-sleep jumps reset safely without blowing out pressure.
 */
export class LidMovementMapper {
  private config: LidMapperConfig;
  private lastAngle: number | null = null;
  private filteredAngle: number | null = null;
  private lastTimestampMs: number | null = null;
  private interruptionCount = 0;

  constructor(config: Partial<LidMapperConfig> = {}) {
    this.config = { ...DEFAULT_LID_MAPPER_CONFIG, ...config };
  }

  setConfig(patch: Partial<LidMapperConfig>): void {
    this.config = { ...this.config, ...patch };
  }

  getInterruptions(): number {
    return this.interruptionCount;
  }

  getLastAngle(): number | null {
    return this.filteredAngle;
  }

  processSample(sample: LidAngleSample): {
    valid: boolean;
    pumpAmount: number;
    direction: -1 | 0 | 1;
    angleDegrees: number | null;
    angularVelocityDegPerSec: number;
  } {
    if (
      !Number.isFinite(sample.angleDegrees) ||
      !Number.isFinite(sample.timestamp) ||
      sample.angleDegrees < 0 ||
      sample.angleDegrees > 180
    ) {
      this.interruptionCount += 1;
      this.reset();
      return { valid: false, pumpAmount: 0, direction: 0, angleDegrees: null, angularVelocityDegPerSec: 0 };
    }

    // Smooth angle slightly to remove sensor quantization jitter.
    const smooth =
      this.filteredAngle === null
        ? sample.angleDegrees
        : this.filteredAngle + (sample.angleDegrees - this.filteredAngle) * 0.35;

    if (this.lastTimestampMs === null || this.lastAngle === null) {
      this.filteredAngle = smooth;
      this.lastAngle = smooth;
      this.lastTimestampMs = sample.timestamp;
      return { valid: true, pumpAmount: 0, direction: 0, angleDegrees: smooth, angularVelocityDegPerSec: 0 };
    }

    const dtMs = sample.timestamp - this.lastTimestampMs;
    const rawDelta = smooth - this.lastAngle;

    // Detect sleep/resume stale gap, backwards timestamp, or implausible hinge jump.
    if (dtMs <= 0 || dtMs > this.config.staleTimeoutMs || Math.abs(rawDelta) > this.config.maxJumpDegrees) {
      this.interruptionCount += 1;
      this.filteredAngle = smooth;
      this.lastAngle = smooth;
      this.lastTimestampMs = sample.timestamp;
      return { valid: false, pumpAmount: 0, direction: 0, angleDegrees: smooth, angularVelocityDegPerSec: 0 };
    }

    const dtSec = dtMs / 1000;
    const velocity = rawDelta / dtSec;
    this.filteredAngle = smooth;
    this.lastAngle = smooth;
    this.lastTimestampMs = sample.timestamp;

    const absVel = Math.abs(velocity);
    if (absVel < this.config.deadZoneDegPerSec) {
      return { valid: true, pumpAmount: 0, direction: 0, angleDegrees: smooth, angularVelocityDegPerSec: 0 };
    }

    const effectiveVel = this.config.reverseDirection ? -velocity : velocity;
    const direction: -1 | 1 = effectiveVel < 0 ? 1 : -1;
    const normSpeed = clamp(
      (Math.min(absVel, this.config.maxDegPerSec) - this.config.deadZoneDegPerSec) /
        Math.max(1, this.config.maxDegPerSec - this.config.deadZoneDegPerSec),
      0,
      1,
    );

    // Subtle hinge movements in the pumping direction supply air.
    const pumpAmount =
      direction === 1
        ? clamp(normSpeed * 0.28 * this.config.sensitivity, 0, this.config.maxPumpPerSample)
        : clamp(normSpeed * 0.08 * this.config.sensitivity, 0, this.config.maxPumpPerSample * 0.4);

    return {
      valid: true,
      pumpAmount,
      direction,
      angleDegrees: smooth,
      angularVelocityDegPerSec: velocity,
    };
  }

  reset(): void {
    this.lastAngle = null;
    this.filteredAngle = null;
    this.lastTimestampMs = null;
  }
}
