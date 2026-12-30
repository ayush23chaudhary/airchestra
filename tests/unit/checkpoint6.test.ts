import { describe, expect, it } from 'vitest';
import { createMusicalEvent, sortMusicalEvents } from '@/instruments/events';
import { DRUM_PIECES, shouldChokeOpenHiHat } from '@/instruments/drums/drumSpecs';
import { buildKalimbaLayout } from '@/instruments/kalimba/kalimbaLayout';
import { detectChords } from '@/instruments/piano/chords';
import { INSTRUMENT_REGISTRY, getInstrumentDescriptor } from '@/instruments/registry';
import { TAALS } from '@/instruments/tabla/taal';
import { TABLA_BOLS } from '@/instruments/tabla/tablaSpecs';
import {
  computeUkuleleChordMidis,
  computeUkuleleChordNotes,
  fretDistanceRatio,
  getUkuleleStrumOrder,
  UKULELE_CHORDS,
} from '@/instruments/ukulele/ukuleleTheory';
import { AirMalletDetector } from '@/instruments/xylophone/airMallet';

describe('Checkpoint 6 — Instrument Registry & Universal Events', () => {
  it('registers 10 unique instruments with accurate capability declarations', () => {
    expect(INSTRUMENT_REGISTRY).toHaveLength(10);
    const ids = new Set(INSTRUMENT_REGISTRY.map((i) => i.id));
    expect(ids.size).toBe(10);
    expect(getInstrumentDescriptor('piano')?.supportsSustain).toBe(true);
    expect(getInstrumentDescriptor('drums')?.supportsChords).toBe(false);
    expect(getInstrumentDescriptor('tabla')?.supportsPitchBend).toBe(true);
    expect(getInstrumentDescriptor('ukulele')?.family).toBe('plucked-string');
  });

  it('orders universal musical events deterministically', () => {
    const e1 = createMusicalEvent({
      instrumentId: 'drums',
      type: 'STRIKE',
      source: 'keyboard',
      articulation: 'kick',
      velocity: 0.9,
      ownerId: 'Space',
      timestampMs: 200,
    });
    const e2 = createMusicalEvent({
      instrumentId: 'drums',
      type: 'CHOKE',
      source: 'keyboard',
      articulation: 'hihat-closed',
      velocity: 0.8,
      ownerId: 'KeyD',
      timestampMs: 100,
    });
    expect(sortMusicalEvents([e1, e2])[0]!.type).toBe('CHOKE');
  });
});

describe('Piano Smart Chord Assistant', () => {
  it('recognizes major, minor, dim, sus4, seventh chords, and inversions', () => {
    expect(detectChords([60, 64, 67])[0]?.name).toBe('C');
    expect(detectChords([64, 67, 72])[0]?.name).toBe('C/E');
    expect(detectChords([64, 67, 72])[0]?.inversion).toBe('1st inversion');
    expect(detectChords([69, 72, 76])[0]?.name).toBe('Am');
    expect(detectChords([59, 62, 65])[0]?.name).toBe('Bdim');
    expect(detectChords([60, 64, 67, 71])[0]?.name).toBe('Cmaj7');
    // Csus4 and Fsus2 share pitch classes {C, F, G} -> ambiguous!
    const sus = detectChords([60, 65, 67]);
    expect(sus.length).toBeGreaterThanOrEqual(1);
    expect(sus.some((m) => m.name.startsWith('Csus4'))).toBe(true);
  });
});

describe('Drum Kit & Tabla', () => {
  it('has 10 distinct drum pieces and closed hi-hat choke rule', () => {
    expect(DRUM_PIECES).toHaveLength(10);
    expect(shouldChokeOpenHiHat('hihat-closed')).toBe(true);
    expect(shouldChokeOpenHiHat('snare')).toBe(false);
    expect(shouldChokeOpenHiHat('hihat-open')).toBe(false);
  });

  it('defines accurate Taal cycles and 8 Tabla bols', () => {
    expect(TABLA_BOLS).toHaveLength(8);
    expect(TAALS.teentaal.matras).toBe(16);
    expect(TAALS.teentaal.beats[0]?.marker).toBe('sam');
    expect(TAALS.teentaal.beats[8]?.marker).toBe('khali');
    expect(TAALS.dadra.matras).toBe(6);
    expect(TAALS.keharwa.matras).toBe(8);
    expect(TAALS.rupak.matras).toBe(7);
    expect(TAALS.rupak.beats[0]?.marker).toBe('khali');
  });
});

describe('Kalimba & Xylophone Air Mallet', () => {
  it('builds authentic 17-tine alternating Kalimba layout centered on C4', () => {
    const tines = buildKalimbaLayout(0);
    expect(tines).toHaveLength(17);
    expect(tines[8]?.midi).toBe(60); // Center lowest tine C4
    expect(tines[8]!.lengthNorm).toBeGreaterThan(tines[0]!.lengthNorm);
    expect(tines[7]?.midi).toBe(62); // D4 immediately left
    expect(tines[9]?.midi).toBe(64); // E4 immediately right
  });

  it('triggers Air Mallet only on downward strike, prevents horizontal sweep & retrigger', () => {
    const det = new AirMalletDetector({ downwardVelocityThreshold: 0.6, rearmClearanceY: 0.05 });
    const bars = [{ id: 'b0', xMin: 0.2, xMax: 0.4, yMin: 0.5, yMax: 0.75 }];

    // First sample primes hand above bar
    expect(det.processSample({ handId: 'h1', x: 0.3, y: 0.3, timestampMs: 0 }, bars)).toBeNull();
    // Horizontal sweep inside zone with zero downward velocity -> NO strike
    expect(det.processSample({ handId: 'h1', x: 0.35, y: 0.55, timestampMs: 1000 }, bars)).toBeNull();

    // Reset and do a crisp downward strike
    det.reset();
    det.processSample({ handId: 'h1', x: 0.3, y: 0.35, timestampMs: 0 }, bars);
    const hit = det.processSample({ handId: 'h1', x: 0.3, y: 0.56, timestampMs: 100 }, bars);
    expect(hit).not.toBeNull();
    expect(hit?.barId).toBe('b0');

    // Stationary inside bar -> NO repeat trigger
    expect(det.processSample({ handId: 'h1', x: 0.3, y: 0.57, timestampMs: 150 }, bars)).toBeNull();

    // Lift above rearm clearance then strike again -> fires!
    det.processSample({ handId: 'h1', x: 0.3, y: 0.38, timestampMs: 250 }, bars);
    const hit2 = det.processSample({ handId: 'h1', x: 0.3, y: 0.56, timestampMs: 350 }, bars);
    expect(hit2).not.toBeNull();
  });
});

describe('Ukulele theory', () => {
  it('verifies re-entrant G4-C4-E4-A4 tuning, capo, chords, frets, and strum order', () => {
    const cShape = UKULELE_CHORDS.find((c) => c.id === 'C')!;
    expect(computeUkuleleChordMidis(cShape.frets, 'standard-reentrant', 0)).toEqual([67, 60, 64, 72]);
    expect(computeUkuleleChordNotes(cShape.frets, 'standard-reentrant', 0)).toEqual(['G4', 'C4', 'E4', 'C5']);
    // Low-G lowers string 4 by 1 octave
    expect(computeUkuleleChordMidis(cShape.frets, 'low-g', 0)[0]).toBe(55);
    // Capo +2 shifts all strings up 2 semitones
    expect(computeUkuleleChordMidis([0, 0, 0, 0], 'standard-reentrant', 2)).toEqual([69, 62, 66, 71]);
    // Equal-temperament fret 12 is exactly halfway along the string
    expect(fretDistanceRatio(12)).toBeCloseTo(0.5, 6);
    expect(getUkuleleStrumOrder('down')).toEqual([0, 1, 2, 3]);
    expect(getUkuleleStrumOrder('up')).toEqual([3, 2, 1, 0]);
  });
});
