import type { NoteName, ScaleId } from '@/music/theory';
import {
  DEFAULT_REFERENCE_FREQUENCY_HZ,
  generateScaleNotes,
  isValidMidiNote,
  isValidReferenceFrequency,
  midiToNoteName,
  noteToMidi,
} from '@/music/theory';
import type { StringDefinition, Vector2 } from '@/types';

export type InstrumentFamily = 'plucked-string' | 'free-reed';
export type InstrumentType = 'single' | 'harp' | 'custom' | 'harmonium';
export type PitchOrder = 'ascending' | 'descending';

export const HARP_STRING_COUNT_PRESETS = [4, 6, 8, 12, 16] as const;
export type HarpStringCount = (typeof HARP_STRING_COUNT_PRESETS)[number];

export interface InstrumentConfiguration {
  stringCount: number;
  rootNote: NoteName;
  scale: ScaleId;
  startOctave: number;
  pitchOrder: PitchOrder;
  referenceFrequencyHz: number;
  damping: number;
  sustain: number;
  sensitivity: number;
  visualAmplitude: number;
  graduatedLengths: boolean;
  showNoteLabels: boolean;
}

export interface InstrumentDefinition {
  id: string;
  name: string;
  type: InstrumentType;
  strings: readonly StringDefinition[];
  configuration: InstrumentConfiguration;
}

export const DEFAULT_HARP_CONFIGURATION: InstrumentConfiguration = {
  stringCount: 8,
  rootNote: 'C',
  scale: 'major',
  startOctave: 4,
  pitchOrder: 'ascending',
  referenceFrequencyHz: DEFAULT_REFERENCE_FREQUENCY_HZ,
  damping: 2.2,
  sustain: 0.9968,
  sensitivity: 1.0,
  visualAmplitude: 1.0,
  graduatedLengths: true,
  showNoteLabels: true,
};

export const DEFAULT_SINGLE_CONFIGURATION: InstrumentConfiguration = {
  ...DEFAULT_HARP_CONFIGURATION,
  stringCount: 1,
  rootNote: 'A',
  scale: 'major',
  startOctave: 3,
  sustain: 0.9965,
  graduatedLengths: false,
};

const HARP_PALETTE = {
  cRoot: '#5DE4FF',
  fAccent: '#A78BFA',
  default: '#B9F4FF',
} as const;

function colorForMidiNote(midiNote: number): string {
  const pc = ((midiNote % 12) + 12) % 12;
  if (pc === 0) return HARP_PALETTE.cRoot; // C strings — traditional harp visual landmark
  if (pc === 5) return HARP_PALETTE.fAccent; // F strings — secondary harp landmark
  return HARP_PALETTE.default;
}

function thicknessForMidi(midiNote: number): number {
  // Subtle physical scaling: lower pitches slightly thicker than higher pitches.
  const norm = Math.max(0, Math.min(1, (84 - midiNote) / 48));
  return 1.55 + norm * 1.15;
}

/**
 * Validates a single StringDefinition for finite coordinates, non-zero length, and valid pitch.
 */
export function isValidStringDefinition(str: StringDefinition): boolean {
  if (!str.id || typeof str.id !== 'string') return false;
  if (
    !Number.isFinite(str.start.x) ||
    !Number.isFinite(str.start.y) ||
    !Number.isFinite(str.end.x) ||
    !Number.isFinite(str.end.y)
  ) {
    return false;
  }
  const len = Math.hypot(str.end.x - str.start.x, str.end.y - str.start.y);
  if (len <= 1e-4) return false;
  if (!isValidMidiNote(str.midiNote)) return false;
  if (!Number.isFinite(str.damping) || str.damping <= 0) return false;
  if (!Number.isFinite(str.gain) || str.gain < 0) return false;
  if (!Number.isFinite(str.thickness) || str.thickness <= 0) return false;
  return true;
}

/**
 * Creates a validated single-string instrument definition.
 */
export function createSingleStringInstrument(
  overrides: Partial<InstrumentConfiguration> = {},
): InstrumentDefinition {
  const config: InstrumentConfiguration = {
    ...DEFAULT_SINGLE_CONFIGURATION,
    ...overrides,
    stringCount: 1,
    referenceFrequencyHz: isValidReferenceFrequency(overrides.referenceFrequencyHz ?? 440)
      ? (overrides.referenceFrequencyHz ?? DEFAULT_REFERENCE_FREQUENCY_HZ)
      : DEFAULT_REFERENCE_FREQUENCY_HZ,
  };

  const midiNote = noteToMidi(config.rootNote, config.startOctave);
  const label = midiToNoteName(midiNote);

  const str: StringDefinition = {
    id: `single-${label.toLowerCase()}`,
    start: { x: 0.5, y: 0.16 },
    end: { x: 0.5, y: 0.84 },
    midiNote,
    label,
    damping: config.damping,
    gain: 1.0,
    thickness: thicknessForMidi(midiNote),
    color: HARP_PALETTE.cRoot,
    enabled: true,
    muted: false,
  };

  return {
    id: 'single-string',
    name: 'Single String',
    type: 'single',
    strings: [str],
    configuration: config,
  };
}

/**
 * Computes responsive horizontal margins and string spacing in normalized viewport coords.
 */
export function computeHarpHorizontalMargins(stringCount: number, viewportWidthPx = 1280): {
  left: number;
  right: number;
  spacingNorm: number;
  spacingPx: number;
  isTight: boolean;
} {
  const n = Math.max(2, stringCount);
  // Slightly wider margins for fewer strings so the instrument stays centered & balanced.
  const marginRatio =
    n <= 4 ? 0.24 : n <= 6 ? 0.18 : n <= 8 ? 0.14 : n <= 12 ? 0.1 : 0.08;
  const left = marginRatio;
  const right = 1 - marginRatio;
  const spacingNorm = (right - left) / (n - 1);
  const spacingPx = spacingNorm * Math.max(1, viewportWidthPx);
  // Below 42px center-to-center spacing, fingertip interaction starts feeling crowded.
  return {
    left,
    right,
    spacingNorm,
    spacingPx,
    isTight: spacingPx < 42,
  };
}

/**
 * Creates a validated, responsive Virtual Harp instrument definition.
 * Uses stable string IDs based on slot index (`harp-0` .. `harp-N`) so visual updates
 * preserve identity while musical pitch comes authoritatively from `midiNote`.
 */
export function createVirtualHarpInstrument(
  overrides: Partial<InstrumentConfiguration> = {},
): InstrumentDefinition {
  const config: InstrumentConfiguration = {
    ...DEFAULT_HARP_CONFIGURATION,
    ...overrides,
    stringCount: Math.max(2, Math.min(24, Math.floor(overrides.stringCount ?? DEFAULT_HARP_CONFIGURATION.stringCount))),
    referenceFrequencyHz: isValidReferenceFrequency(overrides.referenceFrequencyHz ?? 440)
      ? (overrides.referenceFrequencyHz ?? DEFAULT_REFERENCE_FREQUENCY_HZ)
      : DEFAULT_REFERENCE_FREQUENCY_HZ,
  };

  const scaleNotes = generateScaleNotes(
    config.rootNote,
    config.scale,
    config.startOctave,
    config.stringCount,
  );

  const orderedNotes =
    config.pitchOrder === 'descending' ? [...scaleNotes].reverse() : scaleNotes;

  const { left, spacingNorm } = computeHarpHorizontalMargins(config.stringCount);

  const strings: StringDefinition[] = orderedNotes.map((midiNote, index) => {
    const x = left + index * spacingNorm;
    // Normalized height factor: lower pitch = longer string, higher pitch = shorter string.
    const pitchFrac =
      config.stringCount > 1
        ? (config.pitchOrder === 'descending' ? config.stringCount - 1 - index : index) /
          (config.stringCount - 1)
        : 0;

    // Optional harp silhouette: top anchor slopes gently down for shorter high strings.
    const topY = config.graduatedLengths ? 0.13 + pitchFrac * 0.14 : 0.15;
    const bottomY = config.graduatedLengths ? 0.8 - pitchFrac * 0.04 : 0.78;

    const start: Vector2 = { x, y: topY };
    const end: Vector2 = { x, y: bottomY };

    // Slight bass gain trim keeps dense sweeps warm and balanced without muddiness.
    const gain = 0.88 + pitchFrac * 0.14;

    return {
      id: `harp-${index}`,
      start,
      end,
      midiNote,
      label: midiToNoteName(midiNote),
      damping: config.damping,
      gain,
      thickness: thicknessForMidi(midiNote),
      color: colorForMidiNote(midiNote),
      enabled: true,
      muted: false,
    };
  });

  return {
    id: 'virtual-harp',
    name: 'Virtual Harp',
    type: 'harp',
    strings,
    configuration: config,
  };
}

/**
 * Controlled immutable API helpers for adding, removing, or replacing strings
 * on an InstrumentDefinition (foundation for future custom/gesture instruments).
 */
export function addStringToInstrument(
  instrument: InstrumentDefinition,
  str: StringDefinition,
): InstrumentDefinition {
  if (!isValidStringDefinition(str)) return instrument;
  if (instrument.strings.some((s) => s.id === str.id)) return instrument;
  return {
    ...instrument,
    strings: [...instrument.strings, str],
    configuration: {
      ...instrument.configuration,
      stringCount: instrument.strings.length + 1,
    },
  };
}

export function removeStringFromInstrument(
  instrument: InstrumentDefinition,
  stringId: string,
): InstrumentDefinition {
  const next = instrument.strings.filter((s) => s.id !== stringId);
  if (next.length === instrument.strings.length) return instrument;
  return {
    ...instrument,
    strings: next,
    configuration: {
      ...instrument.configuration,
      stringCount: next.length,
    },
  };
}

export function updateStringInInstrument(
  instrument: InstrumentDefinition,
  stringId: string,
  patch: Partial<Omit<StringDefinition, 'id'>>,
): InstrumentDefinition {
  let changed = false;
  const next = instrument.strings.map((s) => {
    if (s.id !== stringId) return s;
    const candidate: StringDefinition = {
      ...s,
      ...patch,
      start: patch.start ? { ...patch.start } : s.start,
      end: patch.end ? { ...patch.end } : s.end,
    };
    if (!isValidStringDefinition(candidate)) return s;
    changed = true;
    return candidate;
  });
  return changed ? { ...instrument, strings: next } : instrument;
}
