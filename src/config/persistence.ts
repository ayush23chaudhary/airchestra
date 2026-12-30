import { DEFAULT_AUDIO_CONFIG, DEFAULT_VISUAL_PREFERENCES } from '@/config/defaults';
import {
  DEFAULT_HARP_CONFIGURATION,
  type InstrumentType,
  type PitchOrder,
} from '@/instruments/InstrumentModel';
import { NOTE_NAMES, SCALES, type NoteName, type ScaleId } from '@/music/theory';
import type { VisualPreferences } from '@/types';
import { clamp } from '@/utils/math';

export const PERSISTENCE_KEY = 'airstrings:config:v2';
export const CONFIG_SCHEMA_VERSION = 2;

export interface PersistedConfig {
  schemaVersion: number;
  instrumentType: InstrumentType;
  stringCount: number;
  scale: ScaleId;
  rootNote: NoteName;
  startOctave: number;
  pitchOrder: PitchOrder;
  volume: number;
  muted: boolean;
  damping: number;
  sustain: number;
  sensitivity: number;
  visualAmplitude: number;
  smoothingMinCutoff: number;
  visual: VisualPreferences;
}

export const DEFAULT_PERSISTED_CONFIG: PersistedConfig = {
  schemaVersion: CONFIG_SCHEMA_VERSION,
  instrumentType: 'harp',
  stringCount: DEFAULT_HARP_CONFIGURATION.stringCount,
  scale: DEFAULT_HARP_CONFIGURATION.scale,
  rootNote: DEFAULT_HARP_CONFIGURATION.rootNote,
  startOctave: DEFAULT_HARP_CONFIGURATION.startOctave,
  pitchOrder: DEFAULT_HARP_CONFIGURATION.pitchOrder,
  volume: 0.8,
  muted: false,
  damping: DEFAULT_HARP_CONFIGURATION.damping,
  sustain: DEFAULT_AUDIO_CONFIG.defaultSustain,
  sensitivity: DEFAULT_HARP_CONFIGURATION.sensitivity,
  visualAmplitude: DEFAULT_HARP_CONFIGURATION.visualAmplitude,
  smoothingMinCutoff: 1.4,
  visual: { ...DEFAULT_VISUAL_PREFERENCES },
};

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function asFinite(v: unknown, fallback: number, min: number, max: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? clamp(v, min, max) : fallback;
}

function asBool(v: unknown, fallback: boolean): boolean {
  return typeof v === 'boolean' ? v : fallback;
}

/**
 * Validates raw parsed JSON against the current schema version and bounds.
 * Returns a clean PersistedConfig with safe defaults if corrupted or outdated.
 */
export function validatePersistedConfig(raw: unknown): PersistedConfig {
  if (!isObject(raw) || raw.schemaVersion !== CONFIG_SCHEMA_VERSION) {
    return {
      ...DEFAULT_PERSISTED_CONFIG,
      visual: { ...DEFAULT_VISUAL_PREFERENCES },
    };
  }

  const instrumentType: InstrumentType =
    raw.instrumentType === 'single' ||
    raw.instrumentType === 'harp' ||
    raw.instrumentType === 'custom' ||
    raw.instrumentType === 'harmonium'
      ? raw.instrumentType
      : DEFAULT_PERSISTED_CONFIG.instrumentType;

  const scale: ScaleId =
    typeof raw.scale === 'string' && raw.scale in SCALES
      ? (raw.scale as ScaleId)
      : DEFAULT_PERSISTED_CONFIG.scale;

  const rootNote: NoteName =
    typeof raw.rootNote === 'string' && (NOTE_NAMES as readonly string[]).includes(raw.rootNote)
      ? (raw.rootNote as NoteName)
      : DEFAULT_PERSISTED_CONFIG.rootNote;

  const pitchOrder: PitchOrder =
    raw.pitchOrder === 'ascending' || raw.pitchOrder === 'descending'
      ? raw.pitchOrder
      : DEFAULT_PERSISTED_CONFIG.pitchOrder;

  const rawVisual = isObject(raw.visual) ? raw.visual : {};

  return {
    schemaVersion: CONFIG_SCHEMA_VERSION,
    instrumentType,
    stringCount: Math.round(asFinite(raw.stringCount, DEFAULT_PERSISTED_CONFIG.stringCount, 2, 16)),
    scale,
    rootNote,
    startOctave: Math.round(asFinite(raw.startOctave, DEFAULT_PERSISTED_CONFIG.startOctave, 2, 5)),
    pitchOrder,
    volume: asFinite(raw.volume, DEFAULT_PERSISTED_CONFIG.volume, 0, 1),
    muted: asBool(raw.muted, false),
    damping: asFinite(raw.damping, DEFAULT_PERSISTED_CONFIG.damping, 0.8, 5.0),
    sustain: asFinite(raw.sustain, DEFAULT_PERSISTED_CONFIG.sustain, 0.96, 0.999),
    sensitivity: asFinite(raw.sensitivity, DEFAULT_PERSISTED_CONFIG.sensitivity, 0.5, 1.8),
    visualAmplitude: asFinite(
      raw.visualAmplitude,
      DEFAULT_PERSISTED_CONFIG.visualAmplitude,
      0.3,
      2.0,
    ),
    smoothingMinCutoff: asFinite(
      raw.smoothingMinCutoff,
      DEFAULT_PERSISTED_CONFIG.smoothingMinCutoff,
      0.4,
      5.0,
    ),
    visual: {
      showTrail: asBool(rawVisual.showTrail, DEFAULT_VISUAL_PREFERENCES.showTrail),
      showNoteLabels: asBool(rawVisual.showNoteLabels, DEFAULT_VISUAL_PREFERENCES.showNoteLabels),
      mirrorCamera: asBool(rawVisual.mirrorCamera, DEFAULT_VISUAL_PREFERENCES.mirrorCamera),
      cameraOpacity: asFinite(
        rawVisual.cameraOpacity,
        DEFAULT_VISUAL_PREFERENCES.cameraOpacity,
        0.15,
        1.0,
      ),
      reducedMotion: asBool(rawVisual.reducedMotion, DEFAULT_VISUAL_PREFERENCES.reducedMotion),
      graduatedLengths: asBool(
        rawVisual.graduatedLengths,
        DEFAULT_VISUAL_PREFERENCES.graduatedLengths,
      ),
    },
  };
}

export function loadPersistedConfig(storage?: Pick<Storage, 'getItem'>): PersistedConfig {
  const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
  if (!store) {
    return { ...DEFAULT_PERSISTED_CONFIG, visual: { ...DEFAULT_VISUAL_PREFERENCES } };
  }
  try {
    const raw = store.getItem(PERSISTENCE_KEY);
    if (!raw) {
      return { ...DEFAULT_PERSISTED_CONFIG, visual: { ...DEFAULT_VISUAL_PREFERENCES } };
    }
    return validatePersistedConfig(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_PERSISTED_CONFIG, visual: { ...DEFAULT_VISUAL_PREFERENCES } };
  }
}

export function savePersistedConfig(
  config: PersistedConfig,
  storage?: Pick<Storage, 'setItem'>,
): void {
  const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
  if (!store) return;
  try {
    store.setItem(PERSISTENCE_KEY, JSON.stringify({ ...config, schemaVersion: CONFIG_SCHEMA_VERSION }));
  } catch {
    // Ignore storage quota or private-mode failures.
  }
}
