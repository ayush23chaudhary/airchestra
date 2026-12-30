import type { HarmoniumConfiguration, HarmoniumKeyMap, HarmoniumPreset } from '@/instruments/harmonium/types';

export const DEFAULT_HARMONIUM_KEY_MAP: HarmoniumKeyMap = {
  // White keys (C4 .. F5)
  KeyA: 0,
  KeyS: 2,
  KeyD: 4,
  KeyF: 5,
  KeyG: 7,
  KeyH: 9,
  KeyJ: 11,
  KeyK: 12,
  KeyL: 14,
  Semicolon: 16,
  Quote: 17,
  // Black keys (C#4 .. D#5)
  KeyW: 1,
  KeyE: 3,
  KeyT: 6,
  KeyY: 8,
  KeyU: 10,
  KeyO: 13,
  KeyP: 15,
};

export function codeToShortLabel(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code === 'Semicolon') return ';';
  if (code === 'Quote') return "'";
  if (code === 'Comma') return ',';
  if (code === 'Period') return '.';
  if (code === 'Slash') return '/';
  if (code === 'BracketLeft') return '[';
  if (code === 'BracketRight') return ']';
  return code;
}

export const BUILT_IN_HARMONIUM_PRESETS: readonly HarmoniumPreset[] = [
  {
    id: 'classic',
    name: 'Classic Harmonium',
    description: 'Balanced bass & male reeds for traditional playing',
    builtIn: true,
    registers: {
      bass: { enabled: true, volume: 0.72 },
      male: { enabled: true, volume: 0.92 },
      female: { enabled: false, volume: 0.55 },
    },
    couplerEnabled: false,
    attackTime: 0.035,
    releaseTime: 0.085,
    automaticPressure: 0.76,
  },
  {
    id: 'warm-bass',
    name: 'Warm Bass',
    description: 'Deep full lower register with mellow treble',
    builtIn: true,
    registers: {
      bass: { enabled: true, volume: 0.95 },
      male: { enabled: true, volume: 0.65 },
      female: { enabled: false, volume: 0.35 },
    },
    couplerEnabled: false,
    attackTime: 0.055,
    releaseTime: 0.11,
    automaticPressure: 0.72,
  },
  {
    id: 'bright-reed',
    name: 'Bright Reed',
    description: 'Crisp male + female shimmer for melody lines',
    builtIn: true,
    registers: {
      bass: { enabled: false, volume: 0.5 },
      male: { enabled: true, volume: 0.88 },
      female: { enabled: true, volume: 0.76 },
    },
    couplerEnabled: false,
    attackTime: 0.024,
    releaseTime: 0.068,
    automaticPressure: 0.82,
  },
  {
    id: 'soft-practice',
    name: 'Soft Practice',
    description: 'Gentle low-pressure tone ideal for long sessions',
    builtIn: true,
    registers: {
      bass: { enabled: false, volume: 0.45 },
      male: { enabled: true, volume: 0.72 },
      female: { enabled: false, volume: 0.4 },
    },
    couplerEnabled: false,
    attackTime: 0.045,
    releaseTime: 0.095,
    automaticPressure: 0.56,
  },
  {
    id: 'full-register',
    name: 'Full Register',
    description: 'All three reed banks with octave coupler engaged',
    builtIn: true,
    registers: {
      bass: { enabled: true, volume: 0.75 },
      male: { enabled: true, volume: 0.88 },
      female: { enabled: true, volume: 0.68 },
    },
    couplerEnabled: true,
    attackTime: 0.032,
    releaseTime: 0.09,
    automaticPressure: 0.84,
  },
  {
    id: 'single-reed',
    name: 'Minimal Single Reed',
    description: 'Pure fundamental male reed with minimal coloration',
    builtIn: true,
    registers: {
      bass: { enabled: false, volume: 0.5 },
      male: { enabled: true, volume: 0.95 },
      female: { enabled: false, volume: 0.5 },
    },
    couplerEnabled: false,
    attackTime: 0.028,
    releaseTime: 0.072,
    automaticPressure: 0.72,
  },
];

export const HARMONIUM_CONFIG_SCHEMA_VERSION = 1;

export function createDefaultHarmoniumConfig(): HarmoniumConfiguration {
  const classic = BUILT_IN_HARMONIUM_PRESETS[0]!;
  return {
    schemaVersion: HARMONIUM_CONFIG_SCHEMA_VERSION,
    presetId: classic.id,
    bellowsMode: 'automatic',
    spaceBellowsBehavior: 'stroke',
    tonicMidi: 60, // C4
    transposeSemitones: 0,
    octaveShift: 0,
    referenceFrequency: 440,
    masterVolume: 0.78,
    muted: false,
    automaticPressure: classic.automaticPressure,
    bellowsSensitivity: 1.0,
    attackTime: classic.attackTime,
    releaseTime: classic.releaseTime,
    keyboardHintOpacity: 0.65,
    notationMode: 'both',
    assistancePreset: 'beginner',
    showKeyboardHints: true,
    showActiveNote: true,
    showOctaveMarkings: true,
    couplerEnabled: classic.couplerEnabled,
    couplerDirection: 'up',
    reducedMotion: false,
    fullKeyboardRange: true,
    lidReverseDirection: false,
    lidSensitivity: 1.0,
    lidNeutralAngle: null,
    registers: {
      bass: { ...classic.registers.bass },
      male: { ...classic.registers.male },
      female: { ...classic.registers.female },
    },
    drones: {
      Sa: { enabled: false, volume: 0.42 },
      Pa: { enabled: false, volume: 0.34 },
      Ma: { enabled: false, volume: 0.34 },
      Ni: { enabled: false, volume: 0.28 },
    },
    keyMap: { ...DEFAULT_HARMONIUM_KEY_MAP },
  };
}
