/**
 * MIDI file import using @tonejs/midi.
 * Strictly validates file size, complexity, and binary integrity before parsing.
 * Runs completely locally — zero uploads.
 */

import { Midi } from '@tonejs/midi';
import { clampMidiNote } from '@/music/theory';
import {
  TIMELINE_SCHEMA_VERSION,
  type MusicArrangement,
  type MusicNote,
  type MusicTrack,
  type TempoEvent,
  type TimeSignatureEvent,
} from '@/music/timeline/types';

export const MAX_MIDI_BYTES = 5 * 1024 * 1024; // 5 MB safety limit
export const MAX_MIDI_NOTES = 20_000;

export interface MidiImportSummary {
  arrangement: MusicArrangement;
  trackCount: number;
  noteCount: number;
  warnings: string[];
}

export function importMidiBuffer(
  buffer: ArrayBuffer,
  fileName: string,
  options?: { selectedTrackIndices?: number[] },
): MidiImportSummary {
  if (buffer.byteLength === 0) {
    throw new Error('The MIDI file is empty.');
  }
  if (buffer.byteLength > MAX_MIDI_BYTES) {
    throw new Error(`MIDI file exceeds the ${MAX_MIDI_BYTES / (1024 * 1024)} MB safety limit.`);
  }

  let midi: Midi;
  try {
    midi = new Midi(buffer);
  } catch (err) {
    throw new Error(
      `Could not parse MIDI file: ${err instanceof Error ? err.message : 'invalid or corrupted data'}.`,
      { cause: err },
    );
  }

  const ppq = midi.header.ppq > 0 ? midi.header.ppq : 480;
  const warnings: string[] = [];

  const tempoMap: TempoEvent[] = midi.header.tempos
    .map((t) => ({ beat: Math.max(0, t.ticks / ppq), bpm: Math.max(20, Math.min(320, t.bpm)) }))
    .sort((a, b) => a.beat - b.beat);
  if (tempoMap.length === 0) {
    tempoMap.push({ beat: 0, bpm: 100 });
  } else if (tempoMap[0]!.beat > 0) {
    tempoMap.unshift({ beat: 0, bpm: tempoMap[0]!.bpm });
  }

  const timeSignatures: TimeSignatureEvent[] = midi.header.timeSignatures.map((ts) => ({
    beat: Math.max(0, ts.ticks / ppq),
    numerator: ts.timeSignature[0] ?? 4,
    denominator: ts.timeSignature[1] ?? 4,
  }));
  if (timeSignatures.length === 0) {
    timeSignatures.push({ beat: 0, numerator: 4, denominator: 4 });
  }

  const tracks: MusicTrack[] = [];
  let totalNotes = 0;

  for (let tIdx = 0; tIdx < midi.tracks.length; tIdx++) {
    if (options?.selectedTrackIndices && !options.selectedTrackIndices.includes(tIdx)) {
      continue;
    }
    const mt = midi.tracks[tIdx]!;
    if (mt.notes.length === 0) continue;

    const trackId = `midi-t-${tIdx}`;
    const notes: MusicNote[] = [];

    for (let nIdx = 0; nIdx < mt.notes.length; nIdx++) {
      if (totalNotes >= MAX_MIDI_NOTES) {
        warnings.push(`Truncated import at ${MAX_MIDI_NOTES} notes for browser responsiveness.`);
        break;
      }
      const mn = mt.notes[nIdx]!;
      const startBeat = Math.max(0, mn.ticks / ppq);
      const durationBeats = Math.max(0.0625, mn.durationTicks / ppq);
      notes.push({
        id: `${trackId}-n-${nIdx}`,
        midi: clampMidiNote(mn.midi),
        startBeat,
        durationBeats,
        velocity: Math.max(0.05, Math.min(1, mn.velocity)),
        trackId,
        label: mn.name,
      });
      totalNotes += 1;
    }

    if (notes.length > 0) {
      tracks.push({
        id: trackId,
        name: mt.name?.trim() || mt.instrument?.name?.trim() || `Track ${tIdx + 1}`,
        notes,
        instrumentId: tIdx === 0 ? 'harmonium' : 'harp',
        muted: false,
        volume: 0.85,
        channel: mt.channel,
      });
    }
  }

  if (tracks.length === 0 || totalNotes === 0) {
    throw new Error('This MIDI file contains no playable notes.');
  }

  const cleanTitle =
    midi.name?.trim() ||
    fileName.replace(/\.(mid|midi)$/i, '').replace(/[_-]+/g, ' ').trim() ||
    'Imported MIDI';

  const now = new Date().toISOString();
  const arrangement: MusicArrangement = {
    id: `midi-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)}`,
    title: cleanTitle,
    tonicMidi: 60,
    tempoMap,
    timeSignatures,
    tracks,
    source: {
      kind: 'midi',
      originLabel: `MIDI import (${fileName})`,
    },
    schemaVersion: TIMELINE_SCHEMA_VERSION,
    createdAt: now,
    updatedAt: now,
    favourite: false,
    collections: [],
    tags: ['midi'],
  };

  return {
    arrangement,
    trackCount: tracks.length,
    noteCount: totalNotes,
    warnings,
  };
}

export async function inspectMidiFile(file: File): Promise<{
  name: string;
  tracks: Array<{ index: number; name: string; noteCount: number; instrument: string; channel: number }>;
}> {
  if (file.size > MAX_MIDI_BYTES) {
    throw new Error(`MIDI file exceeds ${MAX_MIDI_BYTES / (1024 * 1024)} MB limit.`);
  }
  const buf = await file.arrayBuffer();
  const midi = new Midi(buf);
  return {
    name: midi.name || file.name,
    tracks: midi.tracks
      .map((t, index) => ({
        index,
        name: t.name?.trim() || `Track ${index + 1}`,
        noteCount: t.notes.length,
        instrument: t.instrument?.name || 'Unspecified',
        channel: t.channel,
      }))
      .filter((t) => t.noteCount > 0),
  };
}
