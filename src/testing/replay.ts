import type { TrackingPoint } from '@/types';

/** Deterministic xorshift32 PRNG for reproducible replay & benchmarks. */
export function createSeededRng(seed = 0x51a7c3d1): () => number {
  let state = seed | 0;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return ((state >>> 0) % 1_000_000) / 1_000_000;
  };
}

export type ReplayScenarioId =
  | 'slow-ltr-sweep'
  | 'fast-ltr-sweep'
  | 'fast-rtl-sweep'
  | 'diagonal-sweep'
  | 'rapid-strum'
  | 'stationary'
  | 'jitter-on-string'
  | 'tracking-loss-reacquire'
  | 'variable-fps-sweep';

export interface ReplayOptions {
  scenario: ReplayScenarioId;
  fps: number;
  seed?: number;
  trackingId?: string;
}

/**
 * Generates deterministic timestamped TrackingPoint trajectories independent of webcam access.
 */
export function generateReplayTrajectory(options: ReplayOptions): TrackingPoint[] {
  const { scenario, fps, seed = 42, trackingId = 'replay-0' } = options;
  const dtMs = 1000 / Math.max(1, fps);
  const rng = createSeededRng(seed);
  const points: TrackingPoint[] = [];

  const push = (x: number, y: number, timestamp: number) => {
    points.push({ x, y, timestamp, source: 'replay', trackingId });
  };

  switch (scenario) {
    case 'slow-ltr-sweep': {
      const durationMs = 1200;
      const frames = Math.max(2, Math.round(durationMs / dtMs));
      for (let i = 0; i <= frames; i++) {
        const u = i / frames;
        push(0.02 + u * 0.96, 0.5, i * dtMs);
      }
      break;
    }

    case 'fast-ltr-sweep': {
      const durationMs = 140;
      const frames = Math.max(2, Math.round(durationMs / dtMs));
      for (let i = 0; i <= frames; i++) {
        const u = i / frames;
        push(0.02 + u * 0.96, 0.5, i * dtMs);
      }
      break;
    }

    case 'fast-rtl-sweep': {
      const durationMs = 140;
      const frames = Math.max(2, Math.round(durationMs / dtMs));
      for (let i = 0; i <= frames; i++) {
        const u = i / frames;
        push(0.98 - u * 0.96, 0.5, i * dtMs);
      }
      break;
    }

    case 'diagonal-sweep': {
      const durationMs = 420;
      const frames = Math.max(2, Math.round(durationMs / dtMs));
      for (let i = 0; i <= frames; i++) {
        const u = i / frames;
        push(0.02 + u * 0.96, 0.36 + u * 0.3, i * dtMs);
      }
      break;
    }

    case 'rapid-strum': {
      // 3 back-and-forth full sweeps with generous clearance outside edges.
      let t = 0;
      const legFrames = Math.max(2, Math.round(180 / dtMs));
      for (let leg = 0; leg < 3; leg++) {
        const ltr = leg % 2 === 0;
        for (let i = 0; i <= legFrames; i++) {
          const u = i / legFrames;
          push(ltr ? 0.02 + u * 0.96 : 0.98 - u * 0.96, 0.5, t);
          t += dtMs;
        }
        t += 55;
      }
      break;
    }

    case 'stationary': {
      for (let i = 0; i < 40; i++) {
        push(0.5, 0.5, i * dtMs);
      }
      break;
    }

    case 'jitter-on-string': {
      // Start clear left, cross slightly onto string, then jitter tightly (+/- 0.0025).
      push(0.42, 0.5, 0);
      push(0.502, 0.5, dtMs);
      for (let i = 2; i < 40; i++) {
        const jitter = (rng() - 0.5) * 0.005;
        push(0.5 + jitter, 0.5, i * dtMs);
      }
      break;
    }

    case 'tracking-loss-reacquire': {
      push(0.04, 0.5, 0);
      push(0.05, 0.5, dtMs);
      // Long 500ms disappearance and reappearance on far opposite side -> 0 plucks.
      push(0.96, 0.5, dtMs + 500);
      push(0.97, 0.5, dtMs * 2 + 500);
      break;
    }

    case 'variable-fps-sweep': {
      let t = 0;
      let x = 0.02;
      while (x < 0.98) {
        const step = 0.04 + rng() * 0.14;
        const dt = dtMs * (0.65 + rng() * 0.9);
        push(Math.min(0.98, x), 0.5, t);
        x += step;
        t += dt;
      }
      push(0.98, 0.5, t);
      break;
    }
  }

  return points;
}
