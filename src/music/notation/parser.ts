/**
 * Musical notation tokenizer, parser, and validator supporting:
 * 1) Western notation (A-G, sharps #/s, flats b, octave numbers, durations, rests, chords, bars, metadata)
 * 2) Indian Sargam notation (Sa Re Ga Ma Pa Dha Ni, komal re/ga/dha/ni, tivra Ma#/M', lower/upper octave markers,
 *    durations, rests, chords, bars, repeat markers |: ... :|)
 *
 * Unknown tokens are NEVER silently discarded — every malformed token reports line, column, token, and reason.
 */

import { clampMidiNote, midiToNoteName, NOTE_NAMES } from '@/music/theory';
import {
  TIMELINE_SCHEMA_VERSION,
  type MusicArrangement,
  type MusicNote,
} from '@/music/timeline/types';

export type NotationSystem = 'western' | 'sargam';

export interface NotationError {
  line: number;
  column: number;
  token: string;
  message: string;
}

export interface ParsedNotationResult {
  ok: boolean;
  system: NotationSystem;
  title: string;
  tempoBpm: number;
  timeNumerator: number;
  timeDenominator: number;
  tonicMidi: number;
  notes: MusicNote[];
  totalBeats: number;
  errors: NotationError[];
  originalInput: string;
}

const WESTERN_PC: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

/**
 * Sargam base pitch offsets from tonic Sa:
 * - Uppercase/Title: Shuddha (Sa=0, Re=2, Ga=4, Ma=5, Pa=7, Dha=9, Ni=11)
 * - Lowercase re/ga/dha/ni: Komal (1, 3, 8, 10)
 * - Ma# / M# / M': Tivra Ma (6)
 */
const SARGAM_BASE: Array<{ token: string; semitone: number }> = [
  { token: 'S', semitone: 0 },
  { token: 'Sa', semitone: 0 },
  { token: 'sa', semitone: 0 },
  { token: 're', semitone: 1 },
  { token: 'r', semitone: 1 },
  { token: 'Re', semitone: 2 },
  { token: 'R', semitone: 2 },
  { token: 'ga', semitone: 3 },
  { token: 'g', semitone: 3 },
  { token: 'Ga', semitone: 4 },
  { token: 'G', semitone: 4 },
  { token: 'Ma#', semitone: 6 },
  { token: 'ma#', semitone: 6 },
  { token: 'M#', semitone: 6 },
  { token: 'Ma', semitone: 5 },
  { token: 'ma', semitone: 5 },
  { token: 'M', semitone: 5 },
  { token: 'Pa', semitone: 7 },
  { token: 'pa', semitone: 7 },
  { token: 'P', semitone: 7 },
  { token: 'dha', semitone: 8 },
  { token: 'd', semitone: 8 },
  { token: 'Dha', semitone: 9 },
  { token: 'D', semitone: 9 },
  { token: 'ni', semitone: 10 },
  { token: 'n', semitone: 10 },
  { token: 'Ni', semitone: 11 },
  { token: 'N', semitone: 11 },
];

function parseTonicString(value: string): number | null {
  const cleaned = value.trim();
  const match = /^([A-Ga-g])([#b]?)(-?\d)?$/.exec(cleaned);
  if (!match) return null;
  const letter = match[1]!.toUpperCase();
  const accidental = match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0;
  const octave = match[3] !== undefined ? Number(match[3]) : 4;
  const base = WESTERN_PC[letter];
  if (base === undefined || !Number.isFinite(octave)) return null;
  return clampMidiNote((octave + 1) * 12 + base + accidental);
}

function parseDurationSuffix(raw: string): { duration: number; rest: string } | { error: string } {
  if (!raw) return { duration: 1, rest: '' };
  if (raw.startsWith('/') || raw.startsWith(':')) {
    const valStr = raw.slice(1);
    const num = Number(valStr);
    if (!Number.isFinite(num) || num <= 0 || num > 32) {
      return { error: `Invalid duration value "${valStr}". Use a positive number like /0.5 or :2.` };
    }
    return { duration: num, rest: '' };
  }
  return { duration: 1, rest: raw };
}

function parseWesternToken(token: string, defaultOctave: number): { midi: number; duration: number } | { error: string } {
  const m = /^([A-Ga-g])([#b]?)(-?\d)?(?:([/:])([0-9.]+))?$/.exec(token);
  if (!m) {
    return { error: `Unrecognized Western note token "${token}". Expected e.g. C4, D#4/0.5, Bb3:2.` };
  }
  const letter = m[1]!.toUpperCase();
  const base = WESTERN_PC[letter];
  if (base === undefined) {
    return { error: `Invalid pitch letter "${letter}".` };
  }
  const acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  const octave = m[3] !== undefined ? Number(m[3]) : defaultOctave;
  if (!Number.isFinite(octave) || octave < 0 || octave > 8) {
    return { error: `Octave out of range in "${token}". Supported range: 0 to 8.` };
  }
  let duration = 1;
  if (m[4]) {
    const parsedDur = parseDurationSuffix(`${m[4]}${m[5]}`);
    if ('error' in parsedDur) return parsedDur;
    duration = parsedDur.duration;
  }
  return { midi: clampMidiNote((octave + 1) * 12 + base + acc), duration };
}

function parseSargamToken(token: string, tonicMidi: number): { midi: number; duration: number; label: string } | { error: string } {
  // Extract optional duration suffix first (e.g. Sa'/2 or ga:0.5)
  let body = token;
  let duration = 1;
  const durMatch = /([/:][0-9.]+)$/.exec(token);
  if (durMatch) {
    const parsedDur = parseDurationSuffix(durMatch[1]!);
    if ('error' in parsedDur) return parsedDur;
    duration = parsedDur.duration;
    body = token.slice(0, -durMatch[1]!.length);
  }

  // Leading lower-octave dot (.Sa, ,Sa)
  let octaveShift = 0;
  while (body.startsWith('.') || body.startsWith(',')) {
    octaveShift -= 1;
    body = body.slice(1);
  }

  // Trailing octave markers: ' or ^ = upper octave, . or , = lower octave
  while (body.endsWith("'") || body.endsWith('^')) {
    octaveShift += 1;
    body = body.slice(0, -1);
  }
  while (body.endsWith('.') || body.endsWith(',')) {
    octaveShift -= 1;
    body = body.slice(0, -1);
  }

  // Match longest valid swara name first (Ma# before Ma before M)
  const sortedCandidates = [...SARGAM_BASE].sort((a, b) => b.token.length - a.token.length);
  const matched = sortedCandidates.find((entry) => entry.token === body);
  if (!matched) {
    return {
      error: `Unrecognized Sargam swara "${token}". Expected Sa, re/Re, ga/Ga, Ma/Ma#, Pa, dha/Dha, ni/Ni (optional octave . or ', duration /0.5 or :2).`,
    };
  }

  const midi = clampMidiNote(tonicMidi + octaveShift * 12 + matched.semitone);
  return { midi, duration, label: token.replace(/([/:][0-9.]+)$/, '') };
}

interface RawToken {
  text: string;
  line: number;
  column: number;
}

function tokenizeLine(lineText: string, lineNumber: number): RawToken[] {
  const tokens: RawToken[] = [];
  let i = 0;
  while (i < lineText.length) {
    const ch = lineText[i]!;
    if (ch === ' ' || ch === '\t' || ch === '\r') {
      i += 1;
      continue;
    }
    if (ch === '[') {
      const start = i;
      const close = lineText.indexOf(']', i + 1);
      if (close === -1) {
        tokens.push({ text: lineText.slice(start), line: lineNumber, column: start + 1 });
        break;
      }
      // Include optional duration after ]
      let end = close + 1;
      while (end < lineText.length && /[/:0-9.]/.test(lineText[end]!)) {
        end += 1;
      }
      tokens.push({ text: lineText.slice(start, end), line: lineNumber, column: start + 1 });
      i = end;
      continue;
    }
    if (ch === '|' && lineText[i + 1] === ':') {
      tokens.push({ text: '|:', line: lineNumber, column: i + 1 });
      i += 2;
      continue;
    }
    if (ch === ':' && lineText[i + 1] === '|') {
      tokens.push({ text: ':|', line: lineNumber, column: i + 1 });
      i += 2;
      continue;
    }
    if (ch === '|') {
      tokens.push({ text: '|', line: lineNumber, column: i + 1 });
      i += 1;
      continue;
    }
    const start = i;
    while (i < lineText.length && !/[\s|[\]]/.test(lineText[i]!)) {
      i += 1;
    }
    tokens.push({ text: lineText.slice(start, i), line: lineNumber, column: start + 1 });
  }
  return tokens;
}

/**
 * Parses Western or Indian Sargam notation text into a normalized timeline.
 * Preserves original input and reports structured errors with line/column positions.
 */
export function parseNotation(
  input: string,
  system: NotationSystem,
  options?: {
    title?: string;
    tempoBpm?: number;
    tonicMidi?: number;
    defaultOctave?: number;
    timeNumerator?: number;
    timeDenominator?: number;
    trackId?: string;
  },
): ParsedNotationResult {
  const lines = input.split('\n');
  let title = options?.title?.trim() || 'Untitled Exercise';
  let tempoBpm = options?.tempoBpm ?? 90;
  let timeNumerator = options?.timeNumerator ?? 4;
  let timeDenominator = options?.timeDenominator ?? 4;
  let tonicMidi = options?.tonicMidi ?? 60;
  const defaultOctave = options?.defaultOctave ?? 4;
  const trackId = options?.trackId ?? 'track-main';

  const errors: NotationError[] = [];
  const allTokens: RawToken[] = [];

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const rawLine = lines[lineIdx]!;
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//')) {
      continue;
    }
    // Metadata headers: strictly match known header keys (avoid swallowing musical tokens like "Sa:4 | Pa:4")
    const metaMatch = /^(title|tempo|bpm|time|tonic)\s*:\s*(.+)$/i.exec(trimmed);
    if (metaMatch && !trimmed.includes('|')) {
      const key = metaMatch[1]!.toLowerCase();
      const val = metaMatch[2]!.trim();
      if (key === 'title') {
        title = val || title;
        continue;
      }
      if (key === 'tempo' || key === 'bpm') {
        const bpm = Number(val);
        if (!Number.isFinite(bpm) || bpm < 20 || bpm > 320) {
          errors.push({
            line: lineIdx + 1,
            column: 1,
            token: trimmed,
            message: `Invalid tempo "${val}". Expected BPM between 20 and 320.`,
          });
        } else {
          tempoBpm = bpm;
        }
        continue;
      }
      if (key === 'time') {
        const ts = /^(\d+)\s*\/\s*(\d+)$/.exec(val);
        if (!ts) {
          errors.push({
            line: lineIdx + 1,
            column: 1,
            token: trimmed,
            message: `Invalid time signature "${val}". Expected e.g. 4/4 or 3/4.`,
          });
        } else {
          timeNumerator = Math.max(1, Math.min(16, Number(ts[1])));
          timeDenominator = Math.max(1, Math.min(16, Number(ts[2])));
        }
        continue;
      }
      if (key === 'tonic') {
        const parsedTonic = parseTonicString(val);
        if (parsedTonic === null) {
          errors.push({
            line: lineIdx + 1,
            column: 1,
            token: trimmed,
            message: `Invalid tonic "${val}". Expected note name like C4, D4, or F#3.`,
          });
        } else {
          tonicMidi = parsedTonic;
        }
        continue;
      }
    }

    allTokens.push(...tokenizeLine(rawLine, lineIdx + 1));
  }

  const notes: MusicNote[] = [];
  let cursorBeat = 0;
  let noteCounter = 1;
  let repeatStartIndex: number | null = null;
  let repeatStartBeat = 0;

  for (const tok of allTokens) {
    const text = tok.text;

    if (text === '|') {
      continue;
    }

    if (text === '|:') {
      repeatStartIndex = notes.length;
      repeatStartBeat = cursorBeat;
      continue;
    }

    if (text === ':|') {
      if (repeatStartIndex === null) {
        errors.push({
          line: tok.line,
          column: tok.column,
          token: text,
          message: 'Closing repeat ":|" found without matching opening "|:" marker.',
        });
        continue;
      }
      const span = cursorBeat - repeatStartBeat;
      const snapshot = notes.slice(repeatStartIndex);
      for (const n of snapshot) {
        notes.push({
          ...n,
          id: `n-${noteCounter++}`,
          startBeat: n.startBeat + span,
        });
      }
      cursorBeat += span;
      repeatStartIndex = null;
      continue;
    }

    // Sustain/tie extension "-" extends previous note duration by 1 beat
    if (text === '-') {
      const prev = notes[notes.length - 1];
      if (prev) {
        prev.durationBeats += 1;
      }
      cursorBeat += 1;
      continue;
    }

    // Rests: R, r, _, rest (with optional duration suffix /0.5 or :2)
    const restMatch = /^(?:R|_|rest)(?:([/:])([0-9.]+))?$/i.exec(text);
    if (restMatch && (system === 'western' || text.startsWith('_') || text.toLowerCase() === 'rest' || text === 'R')) {
      // Disambiguate Sargam uppercase 'R' (Shuddha Re) from Western rest 'R'
      if (system === 'western' || text.startsWith('_') || text.toLowerCase() === 'rest') {
        let duration = 1;
        if (restMatch[1]) {
          const parsedDur = parseDurationSuffix(`${restMatch[1]}${restMatch[2]}`);
          if ('error' in parsedDur) {
            errors.push({ line: tok.line, column: tok.column, token: text, message: parsedDur.error });
            continue;
          }
          duration = parsedDur.duration;
        }
        cursorBeat += duration;
        continue;
      }
    }

    // Chord block: [C4 E4 G4]/2
    if (text.startsWith('[')) {
      const closeIdx = text.indexOf(']');
      if (closeIdx === -1) {
        errors.push({
          line: tok.line,
          column: tok.column,
          token: text,
          message: 'Unclosed chord bracket "[". Add a matching "]".',
        });
        continue;
      }
      const inside = text.slice(1, closeIdx).trim();
      const suffix = text.slice(closeIdx + 1).trim();
      let chordDuration = 1;
      if (suffix) {
        const parsedDur = parseDurationSuffix(suffix);
        if ('error' in parsedDur) {
          errors.push({ line: tok.line, column: tok.column, token: text, message: parsedDur.error });
          continue;
        }
        chordDuration = parsedDur.duration;
      }
      const innerTokens = inside.split(/\s+/).filter(Boolean);
      if (innerTokens.length === 0) {
        errors.push({
          line: tok.line,
          column: tok.column,
          token: text,
          message: 'Empty chord brackets "[]". Include one or more notes.',
        });
        continue;
      }
      for (const it of innerTokens) {
        if (system === 'western') {
          const res = parseWesternToken(it, defaultOctave);
          if ('error' in res) {
            errors.push({ line: tok.line, column: tok.column, token: it, message: res.error });
          } else {
            notes.push({
              id: `n-${noteCounter++}`,
              midi: res.midi,
              startBeat: cursorBeat,
              durationBeats: chordDuration,
              velocity: 0.78,
              trackId,
              label: midiToNoteName(res.midi),
            });
          }
        } else {
          const res = parseSargamToken(it, tonicMidi);
          if ('error' in res) {
            errors.push({ line: tok.line, column: tok.column, token: it, message: res.error });
          } else {
            notes.push({
              id: `n-${noteCounter++}`,
              midi: res.midi,
              startBeat: cursorBeat,
              durationBeats: chordDuration,
              velocity: 0.78,
              trackId,
              label: res.label,
            });
          }
        }
      }
      cursorBeat += chordDuration;
      continue;
    }

    // Single note
    if (system === 'western') {
      const res = parseWesternToken(text, defaultOctave);
      if ('error' in res) {
        errors.push({ line: tok.line, column: tok.column, token: text, message: res.error });
        continue;
      }
      notes.push({
        id: `n-${noteCounter++}`,
        midi: res.midi,
        startBeat: cursorBeat,
        durationBeats: res.duration,
        velocity: 0.8,
        trackId,
        label: midiToNoteName(res.midi),
      });
      cursorBeat += res.duration;
    } else {
      const res = parseSargamToken(text, tonicMidi);
      if ('error' in res) {
        errors.push({ line: tok.line, column: tok.column, token: text, message: res.error });
        continue;
      }
      notes.push({
        id: `n-${noteCounter++}`,
        midi: res.midi,
        startBeat: cursorBeat,
        durationBeats: res.duration,
        velocity: 0.8,
        trackId,
        label: res.label,
      });
      cursorBeat += res.duration;
    }
  }

  return {
    ok: errors.length === 0 && notes.length > 0,
    system,
    title,
    tempoBpm,
    timeNumerator,
    timeDenominator,
    tonicMidi,
    notes,
    totalBeats: cursorBeat,
    errors,
    originalInput: input,
  };
}

/**
 * Converts a valid ParsedNotationResult into a persistable MusicArrangement.
 */
export function notationResultToArrangement(
  parsed: ParsedNotationResult,
  options?: {
    id?: string;
    instrumentId?: 'harmonium' | 'harp' | 'single' | 'custom';
    artist?: string;
  },
): MusicArrangement {
  const now = new Date().toISOString();
  const id = options?.id ?? `arr-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)}`;
  const tonicName = NOTE_NAMES[((parsed.tonicMidi % 12) + 12) % 12] ?? 'C';
  return {
    id,
    title: parsed.title,
    tonicMidi: parsed.tonicMidi,
    tempoMap: [{ beat: 0, bpm: parsed.tempoBpm }],
    timeSignatures: [
      { beat: 0, numerator: parsed.timeNumerator, denominator: parsed.timeDenominator },
    ],
    tracks: [
      {
        id: 'track-main',
        name: parsed.system === 'sargam' ? `Melody (Sa=${tonicName})` : 'Melody',
        notes: parsed.notes,
        instrumentId: options?.instrumentId ?? 'harmonium',
        muted: false,
        volume: 0.9,
      },
    ],
    source: {
      kind: parsed.system === 'sargam' ? 'notation-sargam' : 'notation-western',
      originLabel: parsed.system === 'sargam' ? 'Pasted Sargam notation' : 'Pasted Western notation',
      originalInput: parsed.originalInput,
      artist: options?.artist,
    },
    schemaVersion: TIMELINE_SCHEMA_VERSION,
    createdAt: now,
    updatedAt: now,
    favourite: false,
    collections: [],
    tags: [parsed.system],
  };
}
