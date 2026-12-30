/**
 * Pure four-string Ukulele tuning, equal-temperament fret math, and chord verification.
 * Standard re-entrant tuning: String 4 = G4 (67), String 3 = C4 (60), String 2 = E4 (64), String 1 = A4 (69).
 * Notice G4 is higher than C4 and E4 — strings are NOT ordered lowest-to-highest!
 */

import { midiToNoteName } from '@/music/theory';

export type UkuleleTuningId = 'standard-reentrant' | 'low-g';

export const UKULELE_TUNINGS: Record<UkuleleTuningId, { label: string; midis: readonly [number, number, number, number] }> = {
  'standard-reentrant': {
    label: 'Standard Re-entrant (G4–C4–E4–A4)',
    midis: [67, 60, 64, 69],
  },
  'low-g': {
    label: 'Low-G (G3–C4–E4–A4)',
    midis: [55, 60, 64, 69],
  },
};

export interface UkuleleChordShape {
  id: string;
  label: string;
  /** Fret numbers ordered [String 4 (G), String 3 (C), String 2 (E), String 1 (A)]. -1 = muted. */
  frets: readonly [number, number, number, number];
  keyCode: string;
  keyLabel: string;
}

export const UKULELE_CHORDS: readonly UkuleleChordShape[] = [
  { id: 'C', label: 'C Major', frets: [0, 0, 0, 3], keyCode: 'Digit1', keyLabel: '1' },
  { id: 'G', label: 'G Major', frets: [0, 2, 3, 2], keyCode: 'Digit2', keyLabel: '2' },
  { id: 'F', label: 'F Major', frets: [2, 0, 1, 0], keyCode: 'Digit3', keyLabel: '3' },
  { id: 'Am', label: 'A Minor', frets: [2, 0, 0, 0], keyCode: 'Digit4', keyLabel: '4' },
  { id: 'Dm', label: 'D Minor', frets: [2, 2, 1, 0], keyCode: 'Digit5', keyLabel: '5' },
  { id: 'Em', label: 'E Minor', frets: [0, 4, 3, 2], keyCode: 'Digit6', keyLabel: '6' },
];

/**
 * Computes resulting sounding MIDI notes (null if muted) for given frets, tuning, and virtual capo.
 */
export function computeUkuleleChordMidis(
  frets: readonly [number, number, number, number],
  tuningId: UkuleleTuningId = 'standard-reentrant',
  capoFret = 0,
): Array<number | null> {
  const open = UKULELE_TUNINGS[tuningId].midis;
  return frets.map((f, idx) => (f < 0 ? null : open[idx]! + f + capoFret));
}

export function computeUkuleleChordNotes(
  frets: readonly [number, number, number, number],
  tuningId: UkuleleTuningId = 'standard-reentrant',
  capoFret = 0,
): string[] {
  return computeUkuleleChordMidis(frets, tuningId, capoFret)
    .filter((m): m is number => m !== null)
    .map((m) => midiToNoteName(m));
}

/**
 * Equal-temperament fret distance ratio from nut (0..1 of scale length):
 *   d(n) = 1 - 2^(-n / 12)
 */
export function fretDistanceRatio(fretNumber: number): number {
  if (fretNumber <= 0) return 0;
  return 1 - Math.pow(2, -fretNumber / 12);
}

/**
 * Returns string indices in strum order:
 * - downstroke: String 4 -> 3 -> 2 -> 1 ([0, 1, 2, 3])
 * - upstroke:   String 1 -> 2 -> 3 -> 4 ([3, 2, 1, 0])
 */
export function getUkuleleStrumOrder(direction: 'down' | 'up'): readonly number[] {
  return direction === 'down' ? [0, 1, 2, 3] : [3, 2, 1, 0];
}
