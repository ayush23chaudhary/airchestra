import {
  BUILT_IN_HARMONIUM_PRESETS,
  createDefaultHarmoniumConfig,
  DEFAULT_HARMONIUM_KEY_MAP,
  HARMONIUM_CONFIG_SCHEMA_VERSION,
} from '@/instruments/harmonium/presets/presets';
import type {
  BellowsMode,
  DroneName,
  HarmoniumConfiguration,
  HarmoniumPreset,
  NotationMode,
  RegisterType,
} from '@/instruments/harmonium/types';
import { clamp } from '@/utils/math';

export const HARMONIUM_STORAGE_KEY = 'airstrings:harmonium:v1';
export const HARMONIUM_PRESETS_KEY = 'airstrings:harmonium:presets:v1';

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function asNum(v: unknown, fb: number, min: number, max: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? clamp(v, min, max) : fb;
}

function asBool(v: unknown, fb: boolean): boolean {
  return typeof v === 'boolean' ? v : fb;
}

/**
 * Validates harmonium configuration on restore.
 * Safety rules:
 * - Never auto-activates experimental `physical-lid` mode on reload.
 * - Never auto-starts drones at full volume after page reload.
 * - Never restores held musical keys.
 */
export function validateHarmoniumConfig(raw: unknown): HarmoniumConfiguration {
  const def = createDefaultHarmoniumConfig();
  if (!isObj(raw) || raw.schemaVersion !== HARMONIUM_CONFIG_SCHEMA_VERSION) {
    return def;
  }

  const rawBellows = raw.bellowsMode;
  const bellowsMode: BellowsMode =
    rawBellows === 'automatic' || rawBellows === 'keyboard' || rawBellows === 'virtual'
      ? rawBellows
      : 'automatic'; // Never auto-activate physical-lid on reload.

  const rawNotation = raw.notationMode;
  const notationMode: NotationMode =
    rawNotation === 'sargam' ||
    rawNotation === 'western' ||
    rawNotation === 'both' ||
    rawNotation === 'hidden'
      ? rawNotation
      : def.notationMode;

  const rawRegs = isObj(raw.registers) ? raw.registers : {};
  const registers = { ...def.registers };
  for (const r of ['bass', 'male', 'female'] as RegisterType[]) {
    const rr = isObj(rawRegs[r]) ? rawRegs[r] : {};
    registers[r] = {
      enabled: asBool(rr.enabled, def.registers[r].enabled),
      volume: asNum(rr.volume, def.registers[r].volume, 0, 1.4),
    };
  }

  const rawDrones = isObj(raw.drones) ? raw.drones : {};
  const drones = { ...def.drones };
  for (const d of ['Sa', 'Pa', 'Ma', 'Ni'] as DroneName[]) {
    const dd = isObj(rawDrones[d]) ? rawDrones[d] : {};
    drones[d] = {
      // Drones start safely disabled on reload so audio never starts unexpectedly.
      enabled: false,
      volume: asNum(dd.volume, def.drones[d].volume, 0, 1),
    };
  }

  const keyMap: Record<string, number> = {};
  if (isObj(raw.keyMap)) {
    for (const [k, v] of Object.entries(raw.keyMap)) {
      if (typeof k === 'string' && typeof v === 'number' && Number.isFinite(v) && v >= -12 && v <= 36) {
        keyMap[k] = Math.round(v);
      }
    }
  }

  return {
    schemaVersion: HARMONIUM_CONFIG_SCHEMA_VERSION,
    presetId: typeof raw.presetId === 'string' ? raw.presetId : def.presetId,
    bellowsMode,
    spaceBellowsBehavior:
      raw.spaceBellowsBehavior === 'continuous' ? 'continuous' : 'stroke',
    tonicMidi: Math.round(asNum(raw.tonicMidi, def.tonicMidi, 48, 72)),
    transposeSemitones: Math.round(asNum(raw.transposeSemitones, 0, -12, 12)),
    octaveShift: Math.round(asNum(raw.octaveShift, 0, -2, 2)),
    referenceFrequency: asNum(raw.referenceFrequency, 440, 415, 466),
    masterVolume: asNum(raw.masterVolume, def.masterVolume, 0, 1),
    muted: asBool(raw.muted, false),
    automaticPressure: asNum(raw.automaticPressure, def.automaticPressure, 0.2, 1),
    bellowsSensitivity: asNum(raw.bellowsSensitivity, def.bellowsSensitivity, 0.3, 2.5),
    attackTime: asNum(raw.attackTime, def.attackTime, 0.008, 0.3),
    releaseTime: asNum(raw.releaseTime, def.releaseTime, 0.015, 0.6),
    keyboardHintOpacity: asNum(raw.keyboardHintOpacity, def.keyboardHintOpacity, 0, 1),
    notationMode,
    assistancePreset:
      raw.assistancePreset === 'beginner' ||
      raw.assistancePreset === 'intermediate' ||
      raw.assistancePreset === 'professional'
        ? raw.assistancePreset
        : def.assistancePreset,
    showKeyboardHints: asBool(raw.showKeyboardHints, def.showKeyboardHints),
    showActiveNote: asBool(raw.showActiveNote, def.showActiveNote),
    showOctaveMarkings: asBool(raw.showOctaveMarkings, def.showOctaveMarkings),
    couplerEnabled: asBool(raw.couplerEnabled, def.couplerEnabled),
    couplerDirection: raw.couplerDirection === 'down' ? 'down' : 'up',
    reducedMotion: asBool(raw.reducedMotion, def.reducedMotion),
    fullKeyboardRange: asBool(raw.fullKeyboardRange, def.fullKeyboardRange),
    lidReverseDirection: asBool(raw.lidReverseDirection, false),
    lidSensitivity: asNum(raw.lidSensitivity, 1.0, 0.3, 2.5),
    lidNeutralAngle:
      typeof raw.lidNeutralAngle === 'number' && Number.isFinite(raw.lidNeutralAngle)
        ? clamp(raw.lidNeutralAngle, 30, 160)
        : null,
    registers,
    drones,
    keyMap: Object.keys(keyMap).length > 0 ? keyMap : { ...DEFAULT_HARMONIUM_KEY_MAP },
  };
}

export function loadHarmoniumConfig(storage?: Pick<Storage, 'getItem'>): HarmoniumConfiguration {
  const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
  if (!store) return createDefaultHarmoniumConfig();
  try {
    const raw = store.getItem(HARMONIUM_STORAGE_KEY);
    if (!raw) return createDefaultHarmoniumConfig();
    return validateHarmoniumConfig(JSON.parse(raw));
  } catch {
    return createDefaultHarmoniumConfig();
  }
}

export function saveHarmoniumConfig(
  cfg: HarmoniumConfiguration,
  storage?: Pick<Storage, 'setItem'>,
): void {
  const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
  if (!store) return;
  try {
    store.setItem(HARMONIUM_STORAGE_KEY, JSON.stringify({ ...cfg, schemaVersion: HARMONIUM_CONFIG_SCHEMA_VERSION }));
  } catch {
    // ignore quota/privacy errors
  }
}

export function loadUserPresets(): HarmoniumPreset[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(HARMONIUM_PRESETS_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr.filter((p): p is HarmoniumPreset => isObj(p) && typeof p.id === 'string' && typeof p.name === 'string');
  } catch {
    return [];
  }
}

export function saveUserPresets(presets: HarmoniumPreset[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(HARMONIUM_PRESETS_KEY, JSON.stringify(presets.filter((p) => !p.builtIn)));
  } catch {
    // ignore
  }
}

export function getAllPresets(userPresets: readonly HarmoniumPreset[]): HarmoniumPreset[] {
  return [...BUILT_IN_HARMONIUM_PRESETS, ...userPresets];
}
