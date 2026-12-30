import { describe, expect, it } from 'vitest';
import { importMidiBuffer } from '@/music/import/midiImport';
import {
  clearPracticeHistory,
  listPracticeSessions,
  saveArrangement,
  savePracticeSession,
  searchArrangements,
  listAllArrangements,
  deleteArrangement,
} from '@/music/library/libraryStorage';
import { ORIGINAL_EXERCISES } from '@/music/library/seedLibrary';
import { notationResultToArrangement, parseNotation } from '@/music/notation/parser';

describe('music library and MIDI import validation', () => {
  it('ships original practice exercises and supports fuzzy search', () => {
    expect(ORIGINAL_EXERCISES.length).toBeGreaterThanOrEqual(4);
    for (const ex of ORIGINAL_EXERCISES) {
      expect(ex.source.kind).toBe('exercise');
      expect(ex.tracks[0]!.notes.length).toBeGreaterThan(0);
    }
    const found = searchArrangements(ORIGINAL_EXERCISES, 'alankar');
    expect(found.length).toBeGreaterThanOrEqual(1);
    expect(searchArrangements(ORIGINAL_EXERCISES, 'nonexistentxyzsong999')).toEqual([]);
  });

  it('persists arrangements and practice sessions in storage fallback', async () => {
    const arr = notationResultToArrangement(parseNotation('C4 D4 E4', 'western'), {
      id: 'unit-test-arr',
    });
    await saveArrangement(arr);
    const all = await listAllArrangements();
    expect(all.some((a) => a.id === 'unit-test-arr')).toBe(true);
    await deleteArrangement('unit-test-arr');

    await savePracticeSession({
      id: 's1',
      arrangementId: arr.id,
      arrangementTitle: arr.title,
      instrumentId: 'harmonium',
      mode: 'wait-for-me',
      inputKind: 'keyboard',
      startedAt: new Date().toISOString(),
      endedAt: new Date().toISOString(),
      durationSec: 42,
      tempoBpm: 80,
      speedMultiplier: 1,
      transposeSemitones: 0,
      notesAttempted: 3,
      notesCorrect: 3,
      notesMissed: 0,
      extraNotes: 0,
      avgTimingErrorMs: null,
      avgCentsDeviation: null,
      missedNotesMidi: [],
      countsTowardScore: true,
    });
    expect((await listPracticeSessions()).length).toBeGreaterThanOrEqual(1);
    await clearPracticeHistory();
    expect(await listPracticeSessions()).toEqual([]);
  });

  it('rejects empty or corrupted MIDI buffers clearly', () => {
    expect(() => importMidiBuffer(new ArrayBuffer(0), 'empty.mid')).toThrow(/empty/i);
    const junk = new Uint8Array([1, 2, 3, 4, 5]).buffer;
    expect(() => importMidiBuffer(junk, 'bad.mid')).toThrow(/MIDI/i);
  });
});
