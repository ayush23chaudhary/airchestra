/**
 * Universal instrument-independent musical timeline representation.
 * Beats are the authoritative musical position to avoid floating-point drift.
 */

export const TIMELINE_SCHEMA_VERSION = 1;
export const DEFAULT_TICKS_PER_BEAT = 480;

export interface MusicNote {
  id: string;
  midi: number;
  startBeat: number;
  durationBeats: number;
  /** Normalized velocity 0..1. */
  velocity: number;
  trackId: string;
  /** Optional display annotation (e.g. original Sargam or lyric syllable supplied by user). */
  label?: string;
}

export interface MusicTrack {
  id: string;
  name: string;
  notes: MusicNote[];
  instrumentId: 'harmonium' | 'harp' | 'single' | 'custom' | string;
  muted: boolean;
  solo?: boolean;
  volume: number;
  channel?: number;
}

export interface TempoEvent {
  beat: number;
  bpm: number;
}

export interface TimeSignatureEvent {
  beat: number;
  numerator: number;
  denominator: number;
}

export interface MusicSection {
  id: string;
  name: string;
  startBeat: number;
  endBeat: number;
}

export type MusicSourceKind =
  | 'exercise'
  | 'notation-western'
  | 'notation-sargam'
  | 'midi'
  | 'musicxml'
  | 'audio'
  | 'manual';

export interface MusicSource {
  kind: MusicSourceKind;
  originLabel: string;
  license?: string;
  originalInput?: string;
  artist?: string;
  audioAssetId?: string;
  audioMimeType?: string;
  audioDurationSec?: number;
}

export interface MusicArrangement {
  id: string;
  title: string;
  tonicMidi: number;
  tempoMap: TempoEvent[];
  timeSignatures: TimeSignatureEvent[];
  tracks: MusicTrack[];
  sections?: MusicSection[];
  source: MusicSource;
  schemaVersion: number;
  createdAt: string;
  updatedAt: string;
  favourite?: boolean;
  collections?: string[];
  tags?: string[];
}

function normalizeTempoMap(tempoMap: readonly TempoEvent[]): TempoEvent[] {
  if (tempoMap.length === 0) return [{ beat: 0, bpm: 90 }];
  const sorted = [...tempoMap]
    .filter((t) => Number.isFinite(t.beat) && t.beat >= 0 && Number.isFinite(t.bpm) && t.bpm > 0)
    .sort((a, b) => a.beat - b.beat);
  if (sorted.length === 0) return [{ beat: 0, bpm: 90 }];
  if (sorted[0]!.beat > 0) {
    sorted.unshift({ beat: 0, bpm: sorted[0]!.bpm });
  }
  return sorted;
}

export function getTempoAtBeat(tempoMap: readonly TempoEvent[], beat: number): number {
  const safeMap = normalizeTempoMap(tempoMap);
  let bpm = safeMap[0]!.bpm;
  for (let i = 0; i < safeMap.length; i++) {
    const ev = safeMap[i]!;
    if (ev.beat <= beat) {
      bpm = ev.bpm;
    } else {
      break;
    }
  }
  return bpm;
}

export function getTimeSignatureAtBeat(
  timeSignatures: readonly TimeSignatureEvent[],
  beat: number,
): TimeSignatureEvent {
  if (timeSignatures.length === 0) return { beat: 0, numerator: 4, denominator: 4 };
  let current = timeSignatures[0]!;
  for (let i = 0; i < timeSignatures.length; i++) {
    const ev = timeSignatures[i]!;
    if (ev.beat <= beat) {
      current = ev;
    } else {
      break;
    }
  }
  return current;
}

/**
 * Exact piecewise integration converting musical beats to wall seconds at speed=1.0.
 */
export function beatsToSeconds(
  beat: number,
  tempoMap: readonly TempoEvent[],
  speedMultiplier = 1,
): number {
  if (!Number.isFinite(beat) || beat <= 0) return 0;
  const safeSpeed =
    Number.isFinite(speedMultiplier) && speedMultiplier > 0 ? speedMultiplier : 1;
  const map = normalizeTempoMap(tempoMap);
  let seconds = 0;

  for (let i = 0; i < map.length; i++) {
    const cur = map[i]!;
    const next = map[i + 1];
    if (beat <= cur.beat) break;
    const segEnd = next ? Math.min(beat, next.beat) : beat;
    const segBeats = segEnd - cur.beat;
    if (segBeats > 0) {
      seconds += (segBeats * 60) / cur.bpm;
    }
  }

  return seconds / safeSpeed;
}

/**
 * Exact inverse conversion from wall seconds (at speedMultiplier) to musical beats.
 */
export function secondsToBeats(
  seconds: number,
  tempoMap: readonly TempoEvent[],
  speedMultiplier = 1,
): number {
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  const safeSpeed =
    Number.isFinite(speedMultiplier) && speedMultiplier > 0 ? speedMultiplier : 1;
  let remainingSec = seconds * safeSpeed;
  const map = normalizeTempoMap(tempoMap);

  for (let i = 0; i < map.length; i++) {
    const cur = map[i]!;
    const next = map[i + 1];
    const secPerBeat = 60 / cur.bpm;
    if (!next) {
      return cur.beat + remainingSec / secPerBeat;
    }
    const segBeats = Math.max(0, next.beat - cur.beat);
    const segSec = segBeats * secPerBeat;
    if (remainingSec <= segSec) {
      return cur.beat + remainingSec / secPerBeat;
    }
    remainingSec -= segSec;
  }

  return 0;
}

export function beatsToTicks(beat: number, ppq = DEFAULT_TICKS_PER_BEAT): number {
  if (!Number.isFinite(beat)) return 0;
  return Math.round(beat * ppq);
}

export function ticksToBeats(ticks: number, ppq = DEFAULT_TICKS_PER_BEAT): number {
  if (!Number.isFinite(ticks) || ppq <= 0) return 0;
  return ticks / ppq;
}

export function beatsToPixels(
  beat: number,
  viewStartBeat: number,
  pixelsPerBeat: number,
): number {
  return (beat - viewStartBeat) * pixelsPerBeat;
}

export function pixelsToBeats(
  xPx: number,
  viewStartBeat: number,
  pixelsPerBeat: number,
): number {
  if (pixelsPerBeat <= 0) return viewStartBeat;
  return viewStartBeat + xPx / pixelsPerBeat;
}

export function getArrangementDurationBeats(arrangement: MusicArrangement): number {
  let maxBeat = 0;
  for (const track of arrangement.tracks) {
    for (const note of track.notes) {
      const end = note.startBeat + Math.max(0, note.durationBeats);
      if (end > maxBeat) maxBeat = end;
    }
  }
  return maxBeat;
}

export function getArrangementDurationSeconds(
  arrangement: MusicArrangement,
  speedMultiplier = 1,
): number {
  if (arrangement.source.kind === 'audio' && arrangement.source.audioDurationSec) {
    return arrangement.source.audioDurationSec / Math.max(0.25, speedMultiplier);
  }
  return beatsToSeconds(getArrangementDurationBeats(arrangement), arrangement.tempoMap, speedMultiplier);
}

export function getAllVisibleNotes(arrangement: MusicArrangement): MusicNote[] {
  const anySolo = arrangement.tracks.some((t) => Boolean(t.solo));
  const out: MusicNote[] = [];
  for (const track of arrangement.tracks) {
    const audible = anySolo ? Boolean(track.solo) : !track.muted;
    if (!audible) continue;
    for (const note of track.notes) {
      out.push(note);
    }
  }
  out.sort((a, b) => a.startBeat - b.startBeat || a.midi - b.midi);
  return out;
}

/**
 * Returns notes sounding at `beat`, useful for restoring sustained voices after seeking mid-note.
 */
export function getActiveNotesAtBeat(
  arrangement: MusicArrangement,
  beat: number,
): MusicNote[] {
  const notes = getAllVisibleNotes(arrangement);
  return notes.filter((n) => n.startBeat <= beat && n.startBeat + n.durationBeats > beat);
}

/**
 * Generates simple bar-aligned sections when an arrangement has no explicit sections.
 */
export function generateDefaultSections(
  arrangement: MusicArrangement,
  barsPerSection = 2,
): MusicSection[] {
  if (arrangement.sections && arrangement.sections.length > 0) {
    return arrangement.sections;
  }
  const totalBeats = getArrangementDurationBeats(arrangement);
  if (totalBeats <= 0) return [];
  const sig = arrangement.timeSignatures[0] ?? { beat: 0, numerator: 4, denominator: 4 };
  const sectionBeats = Math.max(4, sig.numerator * barsPerSection);
  const sections: MusicSection[] = [];
  let idx = 1;
  for (let b = 0; b < totalBeats; b += sectionBeats) {
    sections.push({
      id: `sec-${idx}`,
      name: `Section ${idx}`,
      startBeat: b,
      endBeat: Math.min(totalBeats, b + sectionBeats),
    });
    idx += 1;
  }
  return sections;
}

/**
 * Collects distinct note onset groups (chords) ordered chronologically.
 */
export interface NoteOnsetGroup {
  beat: number;
  notes: MusicNote[];
}

export function groupNotesByOnset(
  notes: readonly MusicNote[],
  toleranceBeats = 0.04,
): NoteOnsetGroup[] {
  if (notes.length === 0) return [];
  const sorted = [...notes].sort((a, b) => a.startBeat - b.startBeat || a.midi - b.midi);
  const groups: NoteOnsetGroup[] = [];
  for (const note of sorted) {
    const last = groups[groups.length - 1];
    if (last && Math.abs(note.startBeat - last.beat) <= toleranceBeats) {
      last.notes.push(note);
    } else {
      groups.push({ beat: note.startBeat, notes: [note] });
    }
  }
  return groups;
}
