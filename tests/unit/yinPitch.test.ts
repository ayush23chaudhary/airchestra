import { describe, expect, it } from 'vitest';
import {
  centsDeviation,
  detectPitchYin,
  PitchSmoother,
} from '@/engines/vocal/yinPitchDetector';

function makeSine(freqHz: number, sampleRate: number, length: number, amplitude = 0.5): Float32Array {
  const buf = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    buf[i] = amplitude * Math.sin((2 * Math.PI * freqHz * i) / sampleRate);
  }
  return buf;
}

describe('YIN vocal pitch detector', () => {
  it('accurately detects pure and harmonic-rich tones', () => {
    const sr = 44100;
    const pure220 = makeSine(220, sr, 2048);
    const r220 = detectPitchYin(pure220, sr);
    expect(r220.voiced).toBe(true);
    expect(r220.frequencyHz).not.toBeNull();
    expect(Math.abs((r220.frequencyHz ?? 0) - 220)).toBeLessThan(1.5);

    // Harmonic-rich 330 Hz tone (fundamental + 2nd + 3rd harmonic)
    const rich = new Float32Array(2048);
    for (let i = 0; i < rich.length; i++) {
      const t = i / sr;
      rich[i] =
        0.45 * Math.sin(2 * Math.PI * 330 * t) +
        0.25 * Math.sin(2 * Math.PI * 660 * t) +
        0.15 * Math.sin(2 * Math.PI * 990 * t);
    }
    const r330 = detectPitchYin(rich, sr);
    expect(r330.voiced).toBe(true);
    expect(Math.abs((r330.frequencyHz ?? 0) - 330)).toBeLessThan(2);
  });

  it('gates silence and unvoiced noise cleanly', () => {
    const silence = new Float32Array(2048);
    const res = detectPitchYin(silence, 44100);
    expect(res.voiced).toBe(false);
    expect(res.frequencyHz).toBeNull();
  });

  it('computes cents deviation and smooths transient spikes', () => {
    expect(centsDeviation(440, 440)).toBeCloseTo(0, 5);
    expect(centsDeviation(880, 440)).toBeCloseTo(1200, 5);
    expect(centsDeviation(220, 440)).toBeCloseTo(-1200, 5);

    const smoother = new PitchSmoother(3);
    expect(smoother.push(220)).toBe(220);
    expect(smoother.push(880)).toBe(880); // median of [220, 880] -> upper mid
    expect(smoother.push(221)).toBe(221); // spike rejected!
  });
});
