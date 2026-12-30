import { describe, expect, it } from 'vitest';
import { detectPitchAutocorrelation } from '@/engines/audio/pitchDetector';

function synthSine(freqHz: number, sampleRate: number, length = 2048, amp = 0.5): Float32Array {
  const buf = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    buf[i] = Math.sin((2 * Math.PI * freqHz * i) / sampleRate) * amp;
  }
  return buf;
}

describe('detectPitchAutocorrelation', () => {
  it('accurately detects standard musical frequencies', () => {
    const sr = 48000;
    for (const freq of [164.81, 220, 261.63, 329.63, 440, 523.25]) {
      const res = detectPitchAutocorrelation(synthSine(freq, sr), sr);
      expect(res.frequencyHz).not.toBeNull();
      expect(Math.abs(res.frequencyHz! - freq)).toBeLessThan(2.5);
      expect(res.rms).toBeGreaterThan(0.2);
    }
  });

  it('returns null frequency for silence or near-silent noise', () => {
    const silent = new Float32Array(2048);
    expect(detectPitchAutocorrelation(silent, 48000).frequencyHz).toBeNull();

    const tiny = synthSine(220, 48000, 2048, 0.001);
    expect(detectPitchAutocorrelation(tiny, 48000).frequencyHz).toBeNull();
  });
});
