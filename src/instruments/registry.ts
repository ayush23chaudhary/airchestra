/**
 * Centralized extensible instrument registry for AirStrings (Checkpoint 6).
 * Preserves all Checkpoint 1–5 instruments and registers all 6 new instruments.
 * Pure TypeScript (no DOM dependencies) so Vitest tests validate descriptors directly.
 */

export type InstrumentFamily =
  | 'keyboard'
  | 'plucked-string'
  | 'free-reed'
  | 'pitched-percussion'
  | 'unpitched-percussion'
  | 'experimental';

export type Difficulty = 'beginner' | 'intermediate' | 'advanced';

export type InputMethod = 'keyboard' | 'mouse' | 'touch' | 'webcam';

export type PracticeMode = 'free-play' | 'guided' | 'wait-for-me' | 'listen' | 'challenge';

export type ExplorerCategory =
  | 'all'
  | 'beginner'
  | 'keyboard'
  | 'strings'
  | 'percussion'
  | 'indian-classical'
  | 'gesture'
  | 'favourites'
  | 'recent';

export interface InstrumentDescriptor {
  id: string;
  name: string;
  family: InstrumentFamily;
  shortTag: string;
  description: string;
  difficulty: Difficulty;
  supportedInputs: InputMethod[];
  supportedModes: PracticeMode[];
  categories: Exclude<ExplorerCategory, 'all' | 'favourites' | 'recent'>[];
  supportsPolyphony: boolean;
  supportsSustain: boolean;
  supportsPitchBend: boolean;
  supportsAutomaticPlayback: boolean;
  supportsVelocity: boolean;
  supportsChords: boolean;
  exerciseCount: number;
  synthesisLabel: string;
  route: string;
  accentHex: string;
}

export const INSTRUMENT_REGISTRY: readonly InstrumentDescriptor[] = [
  {
    id: 'piano',
    name: 'Piano',
    family: 'keyboard',
    shortTag: 'Keyboard · 88 Keys',
    description:
      'Expressive A0–C8 virtual piano with multi-partial procedural synthesis, sustain pedal, and a Smart Chord Assistant.',
    difficulty: 'beginner',
    supportedInputs: ['keyboard', 'mouse', 'touch'],
    supportedModes: ['free-play', 'guided', 'wait-for-me', 'listen', 'challenge'],
    categories: ['beginner', 'keyboard'],
    supportsPolyphony: true,
    supportsSustain: true,
    supportsPitchBend: false,
    supportsAutomaticPlayback: true,
    supportsVelocity: true,
    supportsChords: true,
    exerciseCount: 4,
    synthesisLabel: 'Multi-partial inharmonic procedural piano (Grand / Upright / Soft / Bright)',
    route: '/play/piano',
    accentHex: '#DDB77A',
  },
  {
    id: 'harmonium',
    name: 'Harmonium',
    family: 'free-reed',
    shortTag: 'Free-Reed · Bellows',
    description:
      'Handcrafted Indian harmonium with Bass/Male/Female stops, Sargam hints, bellows reservoir, and optional MacBook lid sensor.',
    difficulty: 'beginner',
    supportedInputs: ['keyboard', 'mouse', 'touch'],
    supportedModes: ['free-play', 'guided', 'wait-for-me', 'listen'],
    categories: ['beginner', 'keyboard', 'indian-classical'],
    supportsPolyphony: true,
    supportsSustain: true,
    supportsPitchBend: false,
    supportsAutomaticPlayback: true,
    supportsVelocity: false,
    supportsChords: true,
    exerciseCount: 4,
    synthesisLabel: 'Free-reed AudioWorklet with air-pressure reservoir',
    route: '/play/harmonium',
    accentHex: '#DDB77A',
  },
  {
    id: 'drums',
    name: 'Acoustic Drum Kit',
    family: 'unpitched-percussion',
    shortTag: 'Percussion · 10 Pieces',
    description:
      'Kick, snare, hi-hats with choking, 3 toms, crash, ride, and rimshot — plus AirDrums webcam spatial percussion mode.',
    difficulty: 'beginner',
    supportedInputs: ['keyboard', 'mouse', 'touch', 'webcam'],
    supportedModes: ['free-play', 'guided', 'listen', 'challenge'],
    categories: ['beginner', 'percussion', 'gesture'],
    supportsPolyphony: true,
    supportsSustain: false,
    supportsPitchBend: false,
    supportsAutomaticPlayback: true,
    supportsVelocity: true,
    supportsChords: false,
    exerciseCount: 4,
    synthesisLabel: 'Procedural drum & metallic cymbal synthesis with hi-hat choke',
    route: '/play/drums',
    accentHex: '#E9A36B',
  },
  {
    id: 'tabla',
    name: 'Indian Tabla',
    family: 'unpitched-percussion',
    shortTag: 'Indian Classical · Taal',
    description:
      'Dayan & Bayan pair with Syahi/Edge zones, 8 configurable bol presets, Bayan drag pitch bend, and circular Taal visualizer.',
    difficulty: 'intermediate',
    supportedInputs: ['keyboard', 'mouse', 'touch'],
    supportedModes: ['free-play', 'guided', 'listen'],
    categories: ['percussion', 'indian-classical'],
    supportsPolyphony: true,
    supportsSustain: false,
    supportsPitchBend: true,
    supportsAutomaticPlayback: true,
    supportsVelocity: true,
    supportsChords: false,
    exerciseCount: 4,
    synthesisLabel: 'Approximate procedural Dayan/Bayan bol synthesis',
    route: '/play/tabla',
    accentHex: '#E9A36B',
  },
  {
    id: 'kalimba',
    name: 'Kalimba',
    family: 'pitched-percussion',
    shortTag: '17 Tines · Thumb Piano',
    description:
      'Warm 17-tine wooden thumb piano with center-out alternating pitch layout, metallic shimmer, and two-thumb mobile play.',
    difficulty: 'beginner',
    supportedInputs: ['keyboard', 'mouse', 'touch'],
    supportedModes: ['free-play', 'guided', 'wait-for-me', 'listen'],
    categories: ['beginner', 'percussion'],
    supportsPolyphony: true,
    supportsSustain: true,
    supportsPitchBend: false,
    supportsAutomaticPlayback: true,
    supportsVelocity: true,
    supportsChords: true,
    exerciseCount: 3,
    synthesisLabel: 'Metallic inharmonic tine synthesis with woody resonance',
    route: '/play/kalimba',
    accentHex: '#72D9C2',
  },
  {
    id: 'xylophone',
    name: 'Xylophone',
    family: 'pitched-percussion',
    shortTag: '8 / 15 / Chromatic Bars',
    description:
      'Graduated wooden or metallic bars with color-coded Sargam & Western labels plus an optional Air Mallet downward-strike mode.',
    difficulty: 'beginner',
    supportedInputs: ['keyboard', 'mouse', 'touch', 'webcam'],
    supportedModes: ['free-play', 'guided', 'wait-for-me', 'listen', 'challenge'],
    categories: ['beginner', 'percussion', 'gesture'],
    supportsPolyphony: true,
    supportsSustain: false,
    supportsPitchBend: false,
    supportsAutomaticPlayback: true,
    supportsVelocity: true,
    supportsChords: false,
    exerciseCount: 3,
    synthesisLabel: 'Modal wooden/metallic bar synthesis with transient mallet strike',
    route: '/play/xylophone',
    accentHex: '#A995EF',
  },
  {
    id: 'ukulele',
    name: 'Ukulele',
    family: 'plucked-string',
    shortTag: '4 Strings · G4–C4–E4–A4',
    description:
      'Standard re-entrant or low-G 4-string ukulele with equal-temperament frets, virtual capo, chord diagrams, and directional strumming.',
    difficulty: 'beginner',
    supportedInputs: ['keyboard', 'mouse', 'touch'],
    supportedModes: ['free-play', 'guided', 'listen'],
    categories: ['beginner', 'strings'],
    supportsPolyphony: true,
    supportsSustain: false,
    supportsPitchBend: false,
    supportsAutomaticPlayback: true,
    supportsVelocity: true,
    supportsChords: true,
    exerciseCount: 3,
    synthesisLabel: 'Bright nylon-inspired individual-string synthesis with directional strum',
    route: '/play/ukulele',
    accentHex: '#DDB77A',
  },
  {
    id: 'harp',
    name: 'Virtual Harp',
    family: 'plucked-string',
    shortTag: '4–16 Strings · Air Gesture',
    description:
      'Sweep across tuned Karplus-Strong strings with mouse, touch, or optional webcam fingertip tracking and strum reconstruction.',
    difficulty: 'beginner',
    supportedInputs: ['mouse', 'touch', 'webcam'],
    supportedModes: ['free-play', 'guided', 'listen'],
    categories: ['beginner', 'strings', 'gesture'],
    supportsPolyphony: true,
    supportsSustain: false,
    supportsPitchBend: false,
    supportsAutomaticPlayback: true,
    supportsVelocity: true,
    supportsChords: true,
    exerciseCount: 3,
    synthesisLabel: '20-voice polyphonic Karplus-Strong AudioWorklet',
    route: '/play/harp',
    accentHex: '#72D9C2',
  },
  {
    id: 'custom',
    name: 'Custom Studio',
    family: 'experimental',
    shortTag: 'Spatial · Two-Hand Pinch',
    description:
      'Create arbitrary-angle strings in air using two-hand pinch gestures or mouse drag, tune physically or to a scale, and save locally.',
    difficulty: 'intermediate',
    supportedInputs: ['mouse', 'touch', 'webcam'],
    supportedModes: ['free-play'],
    categories: ['strings', 'gesture'],
    supportsPolyphony: true,
    supportsSustain: false,
    supportsPitchBend: false,
    supportsAutomaticPlayback: false,
    supportsVelocity: true,
    supportsChords: true,
    exerciseCount: 1,
    synthesisLabel: 'Karplus-Strong physical-length or scale-snapped string synthesis',
    route: '/create',
    accentHex: '#A995EF',
  },
  {
    id: 'single',
    name: 'Single String',
    family: 'plucked-string',
    shortTag: '1 String · Calibration',
    description:
      'One responsive virtual string ideal for testing tracking stability, velocity sensitivity, and live frequency detection.',
    difficulty: 'beginner',
    supportedInputs: ['mouse', 'touch', 'webcam'],
    supportedModes: ['free-play'],
    categories: ['beginner', 'strings', 'gesture'],
    supportsPolyphony: false,
    supportsSustain: false,
    supportsPitchBend: false,
    supportsAutomaticPlayback: false,
    supportsVelocity: true,
    supportsChords: false,
    exerciseCount: 1,
    synthesisLabel: 'Karplus-Strong modal vibration engine',
    route: '/play/single',
    accentHex: '#72D9C2',
  },
];

export const INSTRUMENT_MAP = new Map<string, InstrumentDescriptor>(
  INSTRUMENT_REGISTRY.map((d) => [d.id, d]),
);

export function getInstrumentDescriptor(id: string): InstrumentDescriptor | undefined {
  return INSTRUMENT_MAP.get(id);
}

const FAVOURITES_KEY = 'airstrings:favourite-instruments:v1';
const RECENTS_KEY = 'airstrings:recent-instruments:v1';

export function loadFavouriteInstrumentIds(): string[] {
  const g = globalThis as { localStorage?: { getItem(k: string): string | null } };
  try {
    const raw = g.localStorage?.getItem(FAVOURITES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function toggleFavouriteInstrument(id: string): string[] {
  const current = new Set(loadFavouriteInstrumentIds());
  if (current.has(id)) current.delete(id);
  else current.add(id);
  const next = [...current];
  const g = globalThis as { localStorage?: { setItem(k: string, v: string): void } };
  try {
    g.localStorage?.setItem(FAVOURITES_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export function loadRecentInstrumentIds(): string[] {
  const g = globalThis as { localStorage?: { getItem(k: string): string | null } };
  try {
    const raw = g.localStorage?.getItem(RECENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function recordRecentInstrument(id: string): string[] {
  const next = [id, ...loadRecentInstrumentIds().filter((x) => x !== id)].slice(0, 6);
  const g = globalThis as { localStorage?: { setItem(k: string, v: string): void } };
  try {
    g.localStorage?.setItem(RECENTS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}
