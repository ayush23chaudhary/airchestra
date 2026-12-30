import {
  DEFAULT_REFERENCE_FREQUENCY_HZ,
  MAX_SUPPORTED_FREQ_HZ,
  MIN_SUPPORTED_FREQ_HZ,
  NOTE_NAMES,
  SCALES,
  clampMidiNote,
  frequencyToMidi,
  midiToFrequency,
  midiToNoteName,
  type NoteName,
  type ScaleId,
} from '@/music/theory';
import type { Vector2 } from '@/types';
import { clamp } from '@/utils/math';

export type TuningMode = 'physical' | 'scale-snap' | 'manual';

export interface TuningConfiguration {
  mode: TuningMode;
  scale: ScaleId;
  rootNote: NoteName;
  referenceFrequencyHz: number;
  /** Virtual string tension (Newtons, nominal). */
  tension: number;
  /** Virtual linear mass density (kg/m, nominal). */
  linearDensity: number;
}

export const DEFAULT_TUNING_CONFIG: TuningConfiguration = {
  mode: 'scale-snap',
  scale: 'major',
  rootNote: 'C',
  referenceFrequencyHz: DEFAULT_REFERENCE_FREQUENCY_HZ,
  // Chosen so virtual length L=0.5m (~mid-screen) produces ~261.6 Hz (C4).
  tension: 136.9,
  linearDensity: 0.002,
};

/**
 * Computes ideal fundamental frequency of a stretched string:
 *   f = (1 / (2L)) * sqrt(T / mu)
 */
export function computePhysicalFrequency(
  lengthMeters: number,
  tension = DEFAULT_TUNING_CONFIG.tension,
  linearDensity = DEFAULT_TUNING_CONFIG.linearDensity,
): number {
  const safeL = clamp(lengthMeters, 0.08, 3.0);
  const safeT = clamp(tension, 10, 600);
  const safeMu = clamp(linearDensity, 0.0002, 0.05);
  const raw = (1 / (2 * safeL)) * Math.sqrt(safeT / safeMu);
  return clamp(raw, MIN_SUPPORTED_FREQ_HZ, MAX_SUPPORTED_FREQ_HZ);
}

/**
 * Maps normalized aspect-independent string coordinates into virtual physical length (meters).
 * Resolution-independent: resizing the browser viewport does not alter pitch.
 */
export function normalizedLengthToVirtualMeters(normLength: number): number {
  const safe = clamp(normLength, 0.05, 1.5);
  // 0.08 -> ~0.16m (high), 0.50 -> ~0.50m (C4), 1.0 -> ~0.92m (low)
  return 0.08 + safe * 0.84;
}

/**
 * Snaps a raw MIDI pitch (fractional) to the nearest allowed pitch in the given scale,
 * applying optional note-boundary hysteresis to prevent flickering during drags.
 */
export function snapMidiToScale(
  rawMidi: number,
  rootNote: NoteName,
  scaleId: ScaleId,
  previousMidi?: number | null,
  hysteresisSemitones = 0.22,
): number {
  const scale = SCALES[scaleId] ?? SCALES.major;
  const rootSemitone = Math.max(0, NOTE_NAMES.indexOf(rootNote));
  const allowed = new Set(scale.intervals.map((iv) => (rootSemitone + iv) % 12));

  const clampedRaw = clamp(rawMidi, 36, 96);
  let bestMidi = Math.round(clampedRaw);
  let bestDist = Number.POSITIVE_INFINITY;

  const lo = Math.max(36, Math.floor(clampedRaw) - 3);
  const hi = Math.min(96, Math.ceil(clampedRaw) + 3);
  for (let m = lo; m <= hi; m++) {
    if (!allowed.has(((m % 12) + 12) % 12)) continue;
    const dist = Math.abs(m - clampedRaw);
    if (dist < bestDist) {
      bestDist = dist;
      bestMidi = m;
    }
  }

  // Hysteresis keeps the previous snapped note until the user moves clearly closer to another.
  if (
    previousMidi !== undefined &&
    previousMidi !== null &&
    allowed.has(((previousMidi % 12) + 12) % 12) &&
    previousMidi !== bestMidi
  ) {
    const prevDist = Math.abs(previousMidi - clampedRaw);
    if (prevDist - bestDist < hysteresisSemitones) {
      return previousMidi;
    }
  }

  return clampMidiNote(bestMidi);
}

export interface ComputedTuningResult {
  midiNote: number;
  frequencyHz: number;
  label: string;
  virtualLengthMeters: number;
}

/**
 * Computes authoritative pitch metadata from string endpoints and tuning configuration.
 */
export function computeStringTuning(
  start: Vector2,
  end: Vector2,
  config: TuningConfiguration,
  options: { manualMidiNote?: number; previousMidiNote?: number | null; tensionOverride?: number } = {},
): ComputedTuningResult {
  const normLen = Math.hypot(end.x - start.x, end.y - start.y);
  const virtualLengthMeters = normalizedLengthToVirtualMeters(normLen);

  if (config.mode === 'manual' && options.manualMidiNote !== undefined) {
    const midiNote = clampMidiNote(options.manualMidiNote);
    return {
      midiNote,
      frequencyHz: midiToFrequency(midiNote, config.referenceFrequencyHz),
      label: midiToNoteName(midiNote),
      virtualLengthMeters,
    };
  }

  const freqRaw = computePhysicalFrequency(
    virtualLengthMeters,
    options.tensionOverride ?? config.tension,
    config.linearDensity,
  );
  const midiRaw =
    69 + 12 * Math.log2(Math.max(1, freqRaw) / Math.max(400, config.referenceFrequencyHz));

  if (config.mode === 'scale-snap') {
    const snapped = snapMidiToScale(
      midiRaw,
      config.rootNote,
      config.scale,
      options.previousMidiNote,
    );
    return {
      midiNote: snapped,
      frequencyHz: midiToFrequency(snapped, config.referenceFrequencyHz),
      label: midiToNoteName(snapped),
      virtualLengthMeters,
    };
  }

  // Physical length mode: continuous ideal string pitch with nearest MIDI reference label.
  const nearestMidi = frequencyToMidi(freqRaw, config.referenceFrequencyHz) ?? 60;
  return {
    midiNote: clampMidiNote(nearestMidi),
    frequencyHz: freqRaw,
    label: midiToNoteName(nearestMidi),
    virtualLengthMeters,
  };
}
