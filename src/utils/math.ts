import type { Vector2 } from '@/types';

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return value < min ? min : value > max ? max : value;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function isFiniteVector(v: Vector2 | null | undefined): v is Vector2 {
  return v != null && Number.isFinite(v.x) && Number.isFinite(v.y);
}

export function distance(a: Vector2, b: Vector2): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function hexStringToNumber(hex: string, fallback = 0xb9f4ff): number {
  if (typeof hex !== 'string') return fallback;
  const cleaned = hex.trim().replace(/^#/, '');
  const parsed = Number.parseInt(cleaned, 16);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/**
 * Fixed-size rolling window supporting average, median (p50), and p95 without unbounded memory.
 */
export class RollingWindow {
  private readonly buffer: Float64Array;
  private readonly scratch: Float64Array;
  private index = 0;
  private count = 0;
  private sum = 0;

  constructor(private readonly capacity: number) {
    if (capacity <= 0) {
      throw new Error('RollingWindow capacity must be positive');
    }
    this.buffer = new Float64Array(capacity);
    this.scratch = new Float64Array(capacity);
  }

  push(value: number): void {
    if (!Number.isFinite(value)) return;
    if (this.count === this.capacity) {
      this.sum -= this.buffer[this.index]!;
    } else {
      this.count += 1;
    }
    this.buffer[this.index] = value;
    this.sum += value;
    this.index = (this.index + 1) % this.capacity;
  }

  get average(): number {
    return this.count === 0 ? 0 : this.sum / this.count;
  }

  get last(): number {
    if (this.count === 0) return 0;
    const prevIdx = (this.index - 1 + this.capacity) % this.capacity;
    return this.buffer[prevIdx] ?? 0;
  }

  percentile(p: number): number {
    if (this.count === 0) return 0;
    const view = this.scratch.subarray(0, this.count);
    for (let i = 0; i < this.count; i++) {
      view[i] = this.buffer[i]!;
    }
    view.sort();
    const idx = clamp(Math.ceil((p / 100) * this.count) - 1, 0, this.count - 1);
    return view[idx] ?? 0;
  }

  get median(): number {
    return this.percentile(50);
  }

  get p95(): number {
    return this.percentile(95);
  }

  get size(): number {
    return this.count;
  }

  reset(): void {
    this.buffer.fill(0);
    this.index = 0;
    this.count = 0;
    this.sum = 0;
  }
}
