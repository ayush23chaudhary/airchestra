/**
 * Unified musical playback interface allowing Riyaz Studio and future sequencers
 * to drive Harmonium, Virtual Harp, Single String, and Custom Studio through one API.
 *
 * Automatic playback always uses distinct `sourceId` prefixes (e.g. "auto:*") so it
 * never corrupts manual keyboard, mouse, touch, or webcam gesture ownership.
 */

import type { StringDefinition } from '@/types';

/**
 * Minimal structural target satisfied by HarmoniumEngine without pulling DOM types
 * into tsconfig.node.json when PlayableInstrument is imported by unit tests.
 */
export interface HarmoniumPlayableTarget {
  ensureAudio(): Promise<void>;
  triggerNoteOn(note: number, source: 'keyboard' | 'pointer' | 'touch', sourceId: string): void;
  triggerNoteOff(source: 'keyboard' | 'pointer' | 'touch', sourceId: string): void;
  audio: { setVolume(volume: number): void };
}

export interface InstrumentRange {
  minMidi: number;
  maxMidi: number;
  /** True when the instrument only supports discrete pitches (e.g. Harp or Custom strings). */
  discretePitches?: readonly number[];
  family: 'free-reed' | 'plucked-string';
}

export interface PlayableInstrument {
  id: string;
  label: string;
  initialize(): Promise<void>;
  noteOn(midiNote: number, velocity: number, time: number, sourceId: string): void;
  noteOff(midiNote: number, time: number, sourceId: string): void;
  allNotesOff(): void;
  setVolume(value: number): void;
  getSupportedRange(): InstrumentRange;
  dispose(): void;
}

/**
 * Adapter driving the existing HarmoniumEngine without hijacking manual keyboard state.
 */
export class HarmoniumPlayableAdapter implements PlayableInstrument {
  readonly id = 'harmonium';
  readonly label = 'Harmonium';
  private readonly engine: HarmoniumPlayableTarget;
  private readonly activeAutoSources = new Set<string>();

  constructor(engine: HarmoniumPlayableTarget) {
    this.engine = engine;
  }

  async initialize(): Promise<void> {
    await this.engine.ensureAudio();
  }

  noteOn(midiNote: number, _velocity: number, _time: number, sourceId: string): void {
    const safeMidi = Math.max(48, Math.min(84, Math.round(midiNote)));
    const key = `auto:${sourceId}`;
    this.activeAutoSources.add(key);
    this.engine.triggerNoteOn(safeMidi, 'pointer', key);
  }

  noteOff(_midiNote: number, _time: number, sourceId: string): void {
    const key = `auto:${sourceId}`;
    this.activeAutoSources.delete(key);
    this.engine.triggerNoteOff('pointer', key);
  }

  allNotesOff(): void {
    for (const key of this.activeAutoSources) {
      this.engine.triggerNoteOff('pointer', key);
    }
    this.activeAutoSources.clear();
  }

  setVolume(value: number): void {
    this.engine.audio.setVolume(value);
  }

  getSupportedRange(): InstrumentRange {
    return {
      minMidi: 48,
      maxMidi: 84,
      family: 'free-reed',
    };
  }

  dispose(): void {
    this.allNotesOff();
  }
}

export interface StringPlaybackTarget {
  id: string;
  label: string;
  getStrings(): readonly StringDefinition[];
  ensureAudioReady(): Promise<void>;
  triggerExternalPluck(stringId: string, velocity: number, midiOverride?: number): void;
  silenceAll(): void;
  setVolume(value: number): void;
}

/**
 * Adapter driving Virtual Harp, Single String, or Custom Studio.
 * Matches incoming MIDI notes to available strings and optionally reports out-of-range pitches
 * without mutating the underlying arrangement.
 */
export class StringPlayableAdapter implements PlayableInstrument {
  readonly id: string;
  readonly label: string;
  private readonly target: StringPlaybackTarget;
  private readonly onUnsupportedNote?: (midiNote: number) => void;

  constructor(
    target: StringPlaybackTarget,
    onUnsupportedNote?: (midiNote: number) => void,
  ) {
    this.id = target.id;
    this.label = target.label;
    this.target = target;
    this.onUnsupportedNote = onUnsupportedNote;
  }

  async initialize(): Promise<void> {
    await this.target.ensureAudioReady();
  }

  noteOn(midiNote: number, velocity: number, _time: number, _sourceId: string): void {
    const strings = this.target.getStrings().filter((s) => s.enabled && !s.muted);
    if (strings.length === 0) {
      this.onUnsupportedNote?.(midiNote);
      return;
    }
    const exact = strings.find((s) => Math.round(s.midiNote) === Math.round(midiNote));
    if (exact) {
      this.target.triggerExternalPluck(exact.id, velocity);
      return;
    }
    // Check octave-equivalent string match or nearest string while flagging out-of-range pitch
    this.onUnsupportedNote?.(midiNote);
    let nearest = strings[0]!;
    let bestDist = Math.abs(nearest.midiNote - midiNote);
    for (let i = 1; i < strings.length; i++) {
      const s = strings[i]!;
      const d = Math.abs(s.midiNote - midiNote);
      if (d < bestDist) {
        bestDist = d;
        nearest = s;
      }
    }
    // Play exact MIDI pitch on the nearest vibrating string only visually matched
    this.target.triggerExternalPluck(nearest.id, velocity, midiNote);
  }

  noteOff(_midiNote: number, _time: number, _sourceId: string): void {
    // Plucked strings decay naturally according to Karplus-Strong damping.
  }

  allNotesOff(): void {
    this.target.silenceAll();
  }

  setVolume(value: number): void {
    this.target.setVolume(value);
  }

  getSupportedRange(): InstrumentRange {
    const strings = this.target.getStrings().filter((s) => s.enabled);
    if (strings.length === 0) {
      return { minMidi: 60, maxMidi: 60, discretePitches: [], family: 'plucked-string' };
    }
    const midis = strings.map((s) => Math.round(s.midiNote)).sort((a, b) => a - b);
    return {
      minMidi: midis[0]!,
      maxMidi: midis[midis.length - 1]!,
      discretePitches: midis,
      family: 'plucked-string',
    };
  }

  dispose(): void {
    this.allNotesOff();
  }
}

/**
 * Computes which MIDI notes in an arrangement fall outside an instrument's exact pitch set.
 */
export function findOutOfRangeNotes(
  noteMidis: readonly number[],
  range: InstrumentRange,
  transposeSemitones = 0,
): number[] {
  const missing = new Set<number>();
  const discreteSet = range.discretePitches ? new Set(range.discretePitches) : null;
  for (const m of noteMidis) {
    const target = Math.round(m + transposeSemitones);
    if (discreteSet) {
      if (!discreteSet.has(target)) missing.add(target);
    } else if (target < range.minMidi || target > range.maxMidi) {
      missing.add(target);
    }
  }
  return [...missing].sort((a, b) => a - b);
}
