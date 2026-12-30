import { describe, expect, it } from 'vitest';
import {
  beatsToPixels,
  beatsToSeconds,
  beatsToTicks,
  getActiveNotesAtBeat,
  groupNotesByOnset,
  pixelsToBeats,
  secondsToBeats,
  ticksToBeats,
  type MusicArrangement,
} from '@/music/timeline/types';

describe('universal musical timeline math', () => {
  it('converts beats to seconds and back accurately across tempo changes', () => {
    const tempoMap = [
      { beat: 0, bpm: 60 }, // 1 sec per beat for beats 0..4 (4 sec)
      { beat: 4, bpm: 120 }, // 0.5 sec per beat after beat 4
    ];
    expect(beatsToSeconds(4, tempoMap)).toBeCloseTo(4, 6);
    expect(beatsToSeconds(8, tempoMap)).toBeCloseTo(6, 6);
    expect(secondsToBeats(4, tempoMap)).toBeCloseTo(4, 6);
    expect(secondsToBeats(6, tempoMap)).toBeCloseTo(8, 6);
    // Speed 2.0x halves duration without drift
    expect(beatsToSeconds(8, tempoMap, 2)).toBeCloseTo(3, 6);
    expect(secondsToBeats(3, tempoMap, 2)).toBeCloseTo(8, 6);
  });

  it('converts ticks and pixels reversibly', () => {
    expect(ticksToBeats(beatsToTicks(3.25))).toBeCloseTo(3.25, 4);
    expect(pixelsToBeats(beatsToPixels(5.5, 2, 60), 2, 60)).toBeCloseTo(5.5, 6);
  });

  it('finds sustained notes spanning a seek beat and groups chords', () => {
    const arr: MusicArrangement = {
      id: 't1',
      title: 'Test',
      tonicMidi: 60,
      tempoMap: [{ beat: 0, bpm: 90 }],
      timeSignatures: [{ beat: 0, numerator: 4, denominator: 4 }],
      tracks: [
        {
          id: 'tr',
          name: 'Main',
          instrumentId: 'harmonium',
          muted: false,
          volume: 1,
          notes: [
            { id: 'a', midi: 60, startBeat: 0, durationBeats: 4, velocity: 0.8, trackId: 'tr' },
            { id: 'b', midi: 64, startBeat: 0.01, durationBeats: 2, velocity: 0.8, trackId: 'tr' },
            { id: 'c', midi: 67, startBeat: 2, durationBeats: 2, velocity: 0.8, trackId: 'tr' },
          ],
        },
      ],
      source: { kind: 'manual', originLabel: 'test' },
      schemaVersion: 1,
      createdAt: '',
      updatedAt: '',
    };

    const atBeat1 = getActiveNotesAtBeat(arr, 1);
    expect(atBeat1.map((n) => n.id)).toEqual(['a', 'b']);

    const atBeat3 = getActiveNotesAtBeat(arr, 3);
    expect(atBeat3.map((n) => n.id)).toEqual(['a', 'c']);

    const groups = groupNotesByOnset(arr.tracks[0]!.notes);
    expect(groups).toHaveLength(2);
    expect(groups[0]!.notes).toHaveLength(2);
  });
});
