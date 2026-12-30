/**
 * Pure equal-temperament music theory utilities.
 * Independent of rendering, camera tracking, audio synthesis, and UI.
 * MIDI note number is the single authoritative pitch source.
 */

export const DEFAULT_REFERENCE_FREQUENCY_HZ = 440;
export const MIN_MIDI_NOTE = 24; // C1 (~32.7 Hz)
export const MAX_MIDI_NOTE = 108; // C8 (~4186 Hz)
export const MIN_SUPPORTED_FREQ_HZ = 30;
export const MAX_SUPPORTED_FREQ_HZ = 4200;

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
export type NoteName = (typeof NOTE_NAMES)[number];

export type ScaleId =
  | 'major'
  | 'natural-minor'
  | 'major-pentatonic'
  | 'minor-pentatonic'
  | 'chromatic';

export interface ScaleDefinition {
  id: ScaleId;
  label: string;
  intervals: readonly number[];
}

export const SCALES: Record<ScaleId, ScaleDefinition> = {
  major: {
    id: 'major',
    label: 'Major',
    intervals: [0, 2, 4, 5, 7, 9, 11],
  },
  'natural-minor': {
    id: 'natural-minor',
    label: 'Natural Minor',
    intervals: [0, 2, 3, 5, 7, 8, 10],
  },
  'major-pentatonic': {
    id: 'major-pentatonic',
    label: 'Major Pentatonic',
    intervals: [0, 2, 4, 7, 9],
  },
  'minor-pentatonic': {
    id: 'minor-pentatonic',
    label: 'Minor Pentatonic',
    intervals: [0, 3, 5, 7, 10],
  },
  chromatic: {
    id: 'chromatic',
    label: 'Chromatic',
    intervals: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  },
};

export const SCALE_LIST: readonly ScaleDefinition[] = [
  SCALES.major,
  SCALES['natural-minor'],
  SCALES['major-pentatonic'],
  SCALES['minor-pentatonic'],
  SCALES.chromatic,
];

export function isValidReferenceFrequency(freq: number): boolean {
  return Number.isFinite(freq) && freq >= 400 && freq <= 480;
}

export function isValidFrequency(freq: number): boolean {
  return Number.isFinite(freq) && freq >= MIN_SUPPORTED_FREQ_HZ && freq <= MAX_SUPPORTED_FREQ_HZ;
}

export function isValidMidiNote(midiNote: number): boolean {
  return Number.isFinite(midiNote) && midiNote >= MIN_MIDI_NOTE && midiNote <= MAX_MIDI_NOTE;
}

export function clampMidiNote(midiNote: number): number {
  if (!Number.isFinite(midiNote)) return 60;
  return Math.max(MIN_MIDI_NOTE, Math.min(MAX_MIDI_NOTE, Math.round(midiNote)));
}

/**
 * Converts a MIDI note number to frequency in Hz using equal temperament:
 *   f = referenceFrequency * 2^((midiNote - 69) / 12)
 */
export function midiToFrequency(
  midiNote: number,
  referenceFrequencyHz = DEFAULT_REFERENCE_FREQUENCY_HZ,
): number {
  const safeRef = isValidReferenceFrequency(referenceFrequencyHz)
    ? referenceFrequencyHz
    : DEFAULT_REFERENCE_FREQUENCY_HZ;
  const safeMidi = Number.isFinite(midiNote)
    ? Math.max(MIN_MIDI_NOTE, Math.min(MAX_MIDI_NOTE, midiNote))
    : 69;
  return safeRef * Math.pow(2, (safeMidi - 69) / 12);
}

/**
 * Converts a frequency in Hz to the nearest integer MIDI note number.
 * Returns null for invalid or non-positive frequencies.
 */
export function frequencyToMidi(
  frequencyHz: number,
  referenceFrequencyHz = DEFAULT_REFERENCE_FREQUENCY_HZ,
): number | null {
  if (!Number.isFinite(frequencyHz) || frequencyHz <= 0) return null;
  const safeRef = isValidReferenceFrequency(referenceFrequencyHz)
    ? referenceFrequencyHz
    : DEFAULT_REFERENCE_FREQUENCY_HZ;
  const raw = 69 + 12 * Math.log2(frequencyHz / safeRef);
  if (!Number.isFinite(raw)) return null;
  return Math.round(raw);
}

/**
 * Returns the scientific pitch octave for a MIDI note (e.g., 60 -> 4, 69 -> 4, 57 -> 3).
 */
export function midiToOctave(midiNote: number): number {
  return Math.floor(clampMidiNote(midiNote) / 12) - 1;
}

/**
 * Returns the pitch class name (e.g., 'C', 'F#') for a MIDI note.
 */
export function midiToPitchClass(midiNote: number): NoteName {
  const n = clampMidiNote(midiNote);
  const idx = ((n % 12) + 12) % 12;
  return NOTE_NAMES[idx] ?? 'C';
}

/**
 * Returns a readable note label such as "C4", "A3", or "F#5".
 */
export function midiToNoteName(midiNote: number): string {
  const n = clampMidiNote(midiNote);
  return `${midiToPitchClass(n)}${midiToOctave(n)}`;
}

/**
 * Converts a root note name + octave (e.g. 'C', 4) into a MIDI note number (60).
 */
export function noteToMidi(noteName: NoteName, octave: number): number {
  const idx = NOTE_NAMES.indexOf(noteName);
  const semitone = idx >= 0 ? idx : 0;
  const safeOctave = Number.isFinite(octave) ? Math.max(1, Math.min(7, Math.round(octave))) : 4;
  return clampMidiNote((safeOctave + 1) * 12 + semitone);
}

/**
 * Transposes a MIDI note by `semitones`, clamped to the supported MIDI range.
 */
export function transposeMidi(midiNote: number, semitones: number): number {
  if (!Number.isFinite(semitones)) return clampMidiNote(midiNote);
  return clampMidiNote(midiNote + Math.round(semitones));
}

/**
 * Generates an ascending sequence of `count` MIDI notes following the chosen scale,
 * starting at `rootNote` in `startOctave`.
 */
export function generateScaleNotes(
  rootNote: NoteName,
  scaleId: ScaleId,
  startOctave: number,
  count: number,
): number[] {
  const safeCount = Number.isFinite(count) ? Math.max(1, Math.min(32, Math.floor(count))) : 8;
  const scale = SCALES[scaleId] ?? SCALES.major;
  const rootMidi = noteToMidi(rootNote, startOctave);
  const intervals = scale.intervals;
  const notes: number[] = [];

  for (let i = 0; i < safeCount; i++) {
    const degree = i % intervals.length;
    const octaveOffset = Math.floor(i / intervals.length);
    const interval = intervals[degree] ?? 0;
    const candidate = rootMidi + octaveOffset * 12 + interval;
    notes.push(clampMidiNote(candidate));
  }

  return notes;
}
