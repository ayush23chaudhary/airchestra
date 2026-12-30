/**
 * Pure chord recognition and dictionary engine for the Piano Smart Chord Assistant.
 * Detects major, minor, diminished, augmented, sus2, sus4, seventh chords, and inversions.
 * Reports ambiguous interpretations honestly when multiple roots fit.
 */

import { NOTE_NAMES, type NoteName } from '@/music/theory';

export interface ChordMatch {
  name: string;
  root: NoteName;
  quality: string;
  inversion: string;
  confidence: 'exact' | 'ambiguous';
}

interface ChordFormula {
  quality: string;
  suffix: string;
  intervals: readonly number[];
}

export const CHORD_FORMULAS: readonly ChordFormula[] = [
  { quality: 'Major', suffix: '', intervals: [0, 4, 7] },
  { quality: 'Minor', suffix: 'm', intervals: [0, 3, 7] },
  { quality: 'Diminished', suffix: 'dim', intervals: [0, 3, 6] },
  { quality: 'Augmented', suffix: 'aug', intervals: [0, 4, 8] },
  { quality: 'Suspended 2nd', suffix: 'sus2', intervals: [0, 2, 7] },
  { quality: 'Suspended 4th', suffix: 'sus4', intervals: [0, 5, 7] },
  { quality: 'Major 7th', suffix: 'maj7', intervals: [0, 4, 7, 11] },
  { quality: 'Dominant 7th', suffix: '7', intervals: [0, 4, 7, 10] },
  { quality: 'Minor 7th', suffix: 'm7', intervals: [0, 3, 7, 10] },
  { quality: 'Half-diminished 7th', suffix: 'm7b5', intervals: [0, 3, 6, 10] },
  { quality: 'Diminished 7th', suffix: 'dim7', intervals: [0, 3, 6, 9] },
];

export interface ChordPreset {
  id: string;
  label: string;
  root: NoteName;
  suffix: string;
  midis: number[];
}

export const PIANO_CHORD_PRESETS: readonly ChordPreset[] = [
  { id: 'C', label: 'C Major', root: 'C', suffix: '', midis: [60, 64, 67] },
  { id: 'Dm', label: 'D Minor', root: 'D', suffix: 'm', midis: [62, 65, 69] },
  { id: 'Em', label: 'E Minor', root: 'E', suffix: 'm', midis: [64, 67, 71] },
  { id: 'F', label: 'F Major', root: 'F', suffix: '', midis: [65, 69, 72] },
  { id: 'G', label: 'G Major', root: 'G', suffix: '', midis: [67, 71, 74] },
  { id: 'Am', label: 'A Minor', root: 'A', suffix: 'm', midis: [69, 72, 76] },
  { id: 'G7', label: 'G7', root: 'G', suffix: '7', midis: [55, 59, 62, 65] },
  { id: 'Cmaj7', label: 'Cmaj7', root: 'C', suffix: 'maj7', midis: [60, 64, 67, 71] },
  { id: 'Csus4', label: 'Csus4', root: 'C', suffix: 'sus4', midis: [60, 65, 67] },
  { id: 'Bdim', label: 'Bdim', root: 'B', suffix: 'dim', midis: [59, 62, 65] },
];

function sameIntervalSet(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * Recognizes chords from a set of sounding MIDI notes.
 * Returns all valid root/formula matches (e.g. C6 vs Am7, or Csus2 vs Gsus4).
 */
export function detectChords(midiNotes: readonly number[]): ChordMatch[] {
  if (midiNotes.length < 3) return [];
  const sorted = [...new Set(midiNotes.map((m) => Math.round(m)))].sort((a, b) => a - b);
  const bassPc = ((sorted[0]! % 12) + 12) % 12;
  const pcs = [...new Set(sorted.map((m) => ((m % 12) + 12) % 12))];
  if (pcs.length < 3) return [];

  const rawMatches: Omit<ChordMatch, 'confidence'>[] = [];

  for (const rootPc of pcs) {
    const intervals = pcs
      .map((pc) => (pc - rootPc + 12) % 12)
      .sort((a, b) => a - b);

    for (const formula of CHORD_FORMULAS) {
      if (sameIntervalSet(intervals, formula.intervals)) {
        const rootName = NOTE_NAMES[rootPc] ?? 'C';
        const bassOffset = (bassPc - rootPc + 12) % 12;
        const invIndex = formula.intervals.indexOf(bassOffset);
        const inversion =
          invIndex <= 0
            ? 'Root position'
            : invIndex === 1
              ? '1st inversion'
              : invIndex === 2
                ? '2nd inversion'
                : '3rd inversion';
        const slash = invIndex > 0 ? `/${NOTE_NAMES[bassPc] ?? 'C'}` : '';
        rawMatches.push({
          name: `${rootName}${formula.suffix}${slash}`,
          root: rootName,
          quality: formula.quality,
          inversion,
        });
      }
    }
  }

  // Prefer root-position interpretation first
  rawMatches.sort((a, b) => {
    const aRoot = a.inversion === 'Root position' ? 0 : 1;
    const bRoot = b.inversion === 'Root position' ? 0 : 1;
    return aRoot - bRoot;
  });

  const confidence: 'exact' | 'ambiguous' = rawMatches.length === 1 ? 'exact' : 'ambiguous';
  return rawMatches.map((m) => ({ ...m, confidence }));
}
