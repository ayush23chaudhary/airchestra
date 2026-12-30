/**
 * Lightweight local MusicXML (score-partwise) importer.
 * Uses the browser DOMParser when available (zero extra dependencies).
 */

import { clampMidiNote, midiToNoteName } from '@/music/theory';
import {
  TIMELINE_SCHEMA_VERSION,
  type MusicArrangement,
  type MusicNote,
  type MusicTrack,
  type TempoEvent,
  type TimeSignatureEvent,
} from '@/music/timeline/types';

export const MAX_MUSICXML_BYTES = 4 * 1024 * 1024;

const STEP_TO_PC: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

export function importMusicXmlText(xmlText: string, fileName = 'score.musicxml'): MusicArrangement {
  if (xmlText.length === 0) {
    throw new Error('The MusicXML file is empty.');
  }
  if (xmlText.length > MAX_MUSICXML_BYTES) {
    throw new Error('MusicXML file exceeds the 4 MB safety limit.');
  }
  if (typeof DOMParser === 'undefined') {
    throw new Error('MusicXML parsing requires a browser DOMParser environment.');
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  const parseErr = doc.querySelector('parsererror');
  if (parseErr) {
    throw new Error('Malformed XML file. Please verify it is a valid uncompressed MusicXML (.xml / .musicxml) score.');
  }

  const title =
    doc.querySelector('work > work-title')?.textContent?.trim() ||
    doc.querySelector('movement-title')?.textContent?.trim() ||
    fileName.replace(/\.(musicxml|xml)$/i, '').replace(/[_-]+/g, ' ').trim() ||
    'Imported Score';

  const tempoMap: TempoEvent[] = [];
  const timeSignatures: TimeSignatureEvent[] = [];
  const partNameMap = new Map<string, string>();
  doc.querySelectorAll('part-list > score-part').forEach((sp) => {
    const id = sp.getAttribute('id');
    const name = sp.querySelector('part-name')?.textContent?.trim();
    if (id && name) partNameMap.set(id, name);
  });

  const tracks: MusicTrack[] = [];
  const parts = doc.querySelectorAll('score-partwise > part');
  if (parts.length === 0) {
    throw new Error('Only score-partwise MusicXML documents are supported.');
  }

  parts.forEach((partEl, pIdx) => {
    const partId = partEl.getAttribute('id') ?? `P${pIdx + 1}`;
    const trackId = `mxml-t-${pIdx}`;
    const notes: MusicNote[] = [];
    let divisions = 1;
    let cursorBeat = 0;
    let lastNoteStartBeat = 0;
    let nCounter = 1;

    partEl.querySelectorAll(':scope > measure').forEach((measureEl) => {
      const divEl = measureEl.querySelector('attributes > divisions');
      if (divEl?.textContent) {
        const d = Number(divEl.textContent);
        if (Number.isFinite(d) && d > 0) divisions = d;
      }

      const beatsEl = measureEl.querySelector('attributes > time > beats');
      const beatTypeEl = measureEl.querySelector('attributes > time > beat-type');
      if (beatsEl?.textContent && beatTypeEl?.textContent && pIdx === 0) {
        const num = Number(beatsEl.textContent);
        const den = Number(beatTypeEl.textContent);
        if (Number.isFinite(num) && Number.isFinite(den) && num > 0 && den > 0) {
          timeSignatures.push({ beat: cursorBeat, numerator: num, denominator: den });
        }
      }

      const soundTempo = measureEl.querySelector('sound[tempo]')?.getAttribute('tempo');
      if (soundTempo && pIdx === 0) {
        const bpm = Number(soundTempo);
        if (Number.isFinite(bpm) && bpm >= 20 && bpm <= 320) {
          tempoMap.push({ beat: cursorBeat, bpm });
        }
      }

      Array.from(measureEl.children).forEach((child) => {
        if (child.tagName === 'backup') {
          const dur = Number(child.querySelector('duration')?.textContent ?? 0);
          if (Number.isFinite(dur)) cursorBeat = Math.max(0, cursorBeat - dur / divisions);
          return;
        }
        if (child.tagName === 'forward') {
          const dur = Number(child.querySelector('duration')?.textContent ?? 0);
          if (Number.isFinite(dur)) cursorBeat += dur / divisions;
          return;
        }
        if (child.tagName !== 'note') return;

        const durRaw = Number(child.querySelector('duration')?.textContent ?? 0);
        const durBeats = Number.isFinite(durRaw) && durRaw > 0 ? durRaw / divisions : 1;
        const isChord = Boolean(child.querySelector('chord'));
        const isRest = Boolean(child.querySelector('rest'));

        if (isRest) {
          cursorBeat += durBeats;
          return;
        }

        const pitchEl = child.querySelector('pitch');
        if (!pitchEl) return;
        const step = pitchEl.querySelector('step')?.textContent?.trim().toUpperCase() ?? 'C';
        const alter = Number(pitchEl.querySelector('alter')?.textContent ?? 0);
        const octave = Number(pitchEl.querySelector('octave')?.textContent ?? 4);
        const pc = STEP_TO_PC[step];
        if (pc === undefined || !Number.isFinite(octave)) return;

        const midi = clampMidiNote((octave + 1) * 12 + pc + (Number.isFinite(alter) ? Math.round(alter) : 0));
        const startBeat = isChord ? lastNoteStartBeat : cursorBeat;

        notes.push({
          id: `${trackId}-n-${nCounter++}`,
          midi,
          startBeat,
          durationBeats: durBeats,
          velocity: 0.8,
          trackId,
          label: midiToNoteName(midi),
        });

        if (!isChord) {
          lastNoteStartBeat = cursorBeat;
          cursorBeat += durBeats;
        }
      });
    });

    if (notes.length > 0) {
      tracks.push({
        id: trackId,
        name: partNameMap.get(partId) ?? `Part ${pIdx + 1}`,
        notes,
        instrumentId: pIdx === 0 ? 'harmonium' : 'harp',
        muted: false,
        volume: 0.85,
      });
    }
  });

  if (tracks.length === 0) {
    throw new Error('No playable notes were found in this MusicXML file.');
  }

  if (tempoMap.length === 0) tempoMap.push({ beat: 0, bpm: 96 });
  if (timeSignatures.length === 0) timeSignatures.push({ beat: 0, numerator: 4, denominator: 4 });

  const now = new Date().toISOString();
  return {
    id: `mxml-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)}`,
    title,
    tonicMidi: 60,
    tempoMap,
    timeSignatures,
    tracks,
    source: {
      kind: 'musicxml',
      originLabel: `MusicXML import (${fileName})`,
    },
    schemaVersion: TIMELINE_SCHEMA_VERSION,
    createdAt: now,
    updatedAt: now,
    favourite: false,
    collections: [],
    tags: ['musicxml'],
  };
}
