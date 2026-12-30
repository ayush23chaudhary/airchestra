/**
 * Authentic 17-tine C-major Kalimba alternating center-out layout.
 * Center tine (index 8) is the lowest note (C4 = MIDI 60); higher notes alternate
 * right (D4, F4, A4...) and left (E4, G4, B4...).
 */

import { midiToNoteName } from '@/music/theory';

export interface KalimbaTine {
  index: number;
  midi: number;
  label: string;
  degreeLabel: string;
  hand: 'left' | 'right';
  /** Normalized relative length (longest at center, shortest at outer edges). */
  lengthNorm: number;
  keyCode: string;
  keyLabel: string;
}

// 17-tine alternating pitch order left -> right (standard C-major kalimba)
const STANDARD_17_MIDIS = [
  86, 83, 79, 76, 72, 69, 65, 62, // Left side (D6 down to D4)
  60, // Center lowest tine (C4)
  64, 67, 71, 74, 77, 81, 84, 88, // Right side (E4 up to E6)
];

const STANDARD_17_DEGREES = [
  '2••', '7•', '5•', '3•', '1•', '6', '4', '2',
  '1',
  '3', '5', '7', '2•', '4•', '6•', '1••', '3••',
];

const KEY_CODES = [
  'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8',
  'Space',
  'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'KeyU', 'KeyI', 'KeyO', 'KeyP',
];

const KEY_LABELS = [
  '1', '2', '3', '4', '5', '6', '7', '8',
  'Spc',
  'H', 'J', 'K', 'L', 'U', 'I', 'O', 'P',
];

export function buildKalimbaLayout(transposeSemitones = 0): KalimbaTine[] {
  return STANDARD_17_MIDIS.map((baseMidi, index) => {
    const midi = baseMidi + transposeSemitones;
    const distFromCenter = Math.abs(index - 8);
    const lengthNorm = 1 - (distFromCenter / 8) * 0.44;
    return {
      index,
      midi,
      label: midiToNoteName(midi),
      degreeLabel: STANDARD_17_DEGREES[index] ?? '',
      hand: index < 8 ? 'left' : 'right',
      lengthNorm,
      keyCode: KEY_CODES[index] ?? '',
      keyLabel: KEY_LABELS[index] ?? '',
    };
  });
}
