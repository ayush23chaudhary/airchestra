import { describe, expect, it } from 'vitest';
import { notationResultToArrangement, parseNotation } from '@/music/notation/parser';

describe('notation parser', () => {
  it('parses Western notation with sharps, flats, durations, rests, chords, and metadata', () => {
    const input = `title: Test Pattern
tempo: 120
time: 3/4
C4 D#4/0.5 R/0.5 | [C4 E4 G4]:2 Bb3`;

    const res = parseNotation(input, 'western');
    expect(res.ok).toBe(true);
    expect(res.errors).toEqual([]);
    expect(res.title).toBe('Test Pattern');
    expect(res.tempoBpm).toBe(120);
    expect(res.timeNumerator).toBe(3);
    expect(res.timeDenominator).toBe(4);
    expect(res.notes.map((n) => n.midi)).toEqual([60, 63, 60, 64, 67, 58]);
    expect(res.totalBeats).toBeCloseTo(5, 5);
  });

  it('parses Indian Sargam including komal, tivra Ma#, lower/upper octaves, and repeats', () => {
    const input = `title: Komal Exercise
tonic: D4
|: .Ni Sa re ga Ma# Pa dha ni Sa' :|`;

    const res = parseNotation(input, 'sargam');
    expect(res.ok).toBe(true);
    expect(res.tonicMidi).toBe(62); // D4
    // 9 notes repeated once = 18 notes
    expect(res.notes).toHaveLength(18);
    expect(res.notes[0]!.midi).toBe(61); // .Ni below D4 = C#4
    expect(res.notes[1]!.midi).toBe(62); // Sa = D4
    expect(res.notes[2]!.midi).toBe(63); // komal re = D#4
    expect(res.notes[3]!.midi).toBe(65); // komal ga = F4
    expect(res.notes[4]!.midi).toBe(68); // tivra Ma# = G#4
    expect(res.notes[8]!.midi).toBe(74); // upper Sa' = D5
  });

  it('reports line, column, and invalid token without discarding original input', () => {
    const bad = `title: Bad
Sa Re Xyz Pa
Sa [Ga Pa`;
    const res = parseNotation(bad, 'sargam');
    expect(res.ok).toBe(false);
    expect(res.originalInput).toBe(bad);
    expect(res.errors.length).toBeGreaterThanOrEqual(2);
    expect(res.errors[0]!.line).toBe(2);
    expect(res.errors[0]!.token).toBe('Xyz');
    expect(res.errors[1]!.line).toBe(3);
  });

  it('converts parsed notation into a valid MusicArrangement', () => {
    const res = parseNotation('C4 E4 G4', 'western', { title: 'Triad' });
    const arr = notationResultToArrangement(res, { instrumentId: 'harp' });
    expect(arr.title).toBe('Triad');
    expect(arr.tracks[0]?.instrumentId).toBe('harp');
    expect(arr.tracks[0]?.notes).toHaveLength(3);
    expect(arr.schemaVersion).toBe(1);
  });
});
