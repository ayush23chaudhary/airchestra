import { NOTE_NAMES, type NoteName } from '@/music/theory';

export interface SargamLabel {
  short: string;
  full: string;
  /** Relative octave marker: -1 = mandra (lower), 0 = madhya (middle), +1 = taar (upper). */
  octaveOffset: -1 | 0 | 1;
  /** Formatted string with octave indicator (dot below/above approximation). */
  display: string;
  interval: number;
}

export const SARGAM_INTERVALS: ReadonlyArray<{ short: string; full: string }> = [
  { short: 'Sa', full: 'Shadja (Sa)' },
  { short: 're', full: 'Komal Re' },
  { short: 'Re', full: 'Shuddha Re' },
  { short: 'ga', full: 'Komal Ga' },
  { short: 'Ga', full: 'Shuddha Ga' },
  { short: 'Ma', full: 'Shuddha Ma' },
  { short: 'Ma#', full: 'Tivra Ma' },
  { short: 'Pa', full: 'Pancham (Pa)' },
  { short: 'dha', full: 'Komal Dha' },
  { short: 'Dha', full: 'Shuddha Dha' },
  { short: 'ni', full: 'Komal Ni' },
  { short: 'Ni', full: 'Shuddha Ni' },
];

export const DRONE_INTERVALS: Record<'Sa' | 'Pa' | 'Ma' | 'Ni', number> = {
  Sa: 0,
  Ma: 5,
  Pa: 7,
  Ni: 11,
};

/**
 * Computes movable-tonic Sargam label for a sounding MIDI note relative to `tonicMidi`.
 * Changing Sa never transposes acoustic keyboard pitches.
 */
export function midiToSargam(midiNote: number, tonicMidi: number): SargamLabel {
  const diff = Math.round(midiNote) - Math.round(tonicMidi);
  const interval = ((diff % 12) + 12) % 12;
  const rawOct = Math.floor(diff / 12);
  const octaveOffset: -1 | 0 | 1 = rawOct < 0 ? -1 : rawOct > 0 ? 1 : 0;
  const entry = SARGAM_INTERVALS[interval] ?? SARGAM_INTERVALS[0]!;
  const display =
    octaveOffset === -1 ? `${entry.short}̣` : octaveOffset === 1 ? `${entry.short}̇` : entry.short;
  return {
    short: entry.short,
    full: entry.full,
    octaveOffset,
    display,
    interval,
  };
}

/**
 * Computes the Western pitch class name for a MIDI note (independent of tonic).
 */
export function midiToWesternLabel(midiNote: number): string {
  const n = Math.round(midiNote);
  const pc = ((n % 12) + 12) % 12;
  const oct = Math.floor(n / 12) - 1;
  return `${NOTE_NAMES[pc] ?? 'C'}${oct}`;
}

export function pitchClassToName(pc: number): NoteName {
  return NOTE_NAMES[((pc % 12) + 12) % 12] ?? 'C';
}

/**
 * Computes the sounding MIDI note for a drone stop (Sa/Pa/Ma/Ni) in a rich low-mid drone octave.
 */
export function computeDroneMidiNote(
  drone: 'Sa' | 'Pa' | 'Ma' | 'Ni',
  tonicMidi: number,
): number {
  const tonicPc = ((Math.round(tonicMidi) % 12) + 12) % 12;
  const baseSa = 48 + tonicPc; // C3..B3 comfortable drone register
  return baseSa + DRONE_INTERVALS[drone];
}

export function isBlackKey(midiNote: number): boolean {
  const pc = ((Math.round(midiNote) % 12) + 12) % 12;
  return pc === 1 || pc === 3 || pc === 6 || pc === 8 || pc === 10;
}

/** Equal-temperament frequency using configurable A4 reference tuning. */
export function harmoniumNoteToFrequency(
  midiNote: number,
  referenceFrequency = 440,
): number {
  const ref = Number.isFinite(referenceFrequency) && referenceFrequency >= 400 && referenceFrequency <= 480
    ? referenceFrequency
    : 440;
  return ref * Math.pow(2, (midiNote - 69) / 12);
}
