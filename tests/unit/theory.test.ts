import { describe, expect, it } from 'vitest';
import {
  frequencyToMidi,
  generateScaleNotes,
  isValidFrequency,
  midiToFrequency,
  midiToNoteName,
  midiToOctave,
  noteToMidi,
  transposeMidi,
} from '@/music/theory';

describe('music theory', () => {
  it('computes known equal-temperament reference frequencies', () => {
    expect(midiToFrequency(69)).toBeCloseTo(440, 6); // A4
    expect(midiToFrequency(57)).toBeCloseTo(220, 6); // A3
    expect(midiToFrequency(60)).toBeCloseTo(261.6256, 3); // C4
    expect(midiToFrequency(69, 432)).toBeCloseTo(432, 6); // alternate A4 ref
  });

  it('preserves exact octave doubling relationships', () => {
    expect(midiToFrequency(72) / midiToFrequency(60)).toBeCloseTo(2, 6);
    expect(midiToFrequency(81) / midiToFrequency(57)).toBeCloseTo(4, 6);
  });

  it('converts frequency to MIDI note and readable names', () => {
    expect(frequencyToMidi(440)).toBe(69);
    expect(frequencyToMidi(220)).toBe(57);
    expect(frequencyToMidi(0)).toBeNull();
    expect(frequencyToMidi(NaN)).toBeNull();
    expect(midiToNoteName(60)).toBe('C4');
    expect(midiToNoteName(57)).toBe('A3');
    expect(midiToOctave(60)).toBe(4);
    expect(noteToMidi('C', 4)).toBe(60);
    expect(noteToMidi('A', 3)).toBe(57);
  });

  it('generates accurate major, minor, pentatonic, and chromatic scales', () => {
    expect(generateScaleNotes('C', 'major', 4, 8)).toEqual([60, 62, 64, 65, 67, 69, 71, 72]);
    expect(generateScaleNotes('A', 'natural-minor', 3, 8)).toEqual([57, 59, 60, 62, 64, 65, 67, 69]);
    expect(generateScaleNotes('C', 'major-pentatonic', 4, 6)).toEqual([60, 62, 64, 67, 69, 72]);
    expect(generateScaleNotes('A', 'minor-pentatonic', 3, 6)).toEqual([57, 60, 62, 64, 67, 69]);
    expect(generateScaleNotes('C', 'chromatic', 4, 5)).toEqual([60, 61, 62, 63, 64]);
  });

  it('transposes safely and validates frequency bounds', () => {
    expect(transposeMidi(60, 7)).toBe(67);
    expect(transposeMidi(105, 12)).toBe(108); // clamped
    expect(transposeMidi(26, -12)).toBe(24); // clamped
    expect(isValidFrequency(440)).toBe(true);
    expect(isValidFrequency(10)).toBe(false);
    expect(isValidFrequency(NaN)).toBe(false);
  });
});
