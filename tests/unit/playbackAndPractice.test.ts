import { describe, expect, it } from 'vitest';
import { notationResultToArrangement, parseNotation } from '@/music/notation/parser';
import { findOutOfRangeNotes, type PlayableInstrument } from '@/music/playback/PlayableInstrument';
import { PlaybackEngine } from '@/music/playback/PlaybackEngine';
import { RiyazPracticeController } from '@/music/playback/practiceEngine';

function createMockInstrument() {
  const events: Array<{ type: 'on' | 'off' | 'allOff'; midi?: number; sid?: string }> = [];
  const inst: PlayableInstrument = {
    id: 'mock',
    label: 'Mock',
    initialize: async () => undefined,
    noteOn: (midi, _v, _t, sid) => events.push({ type: 'on', midi, sid }),
    noteOff: (midi, _t, sid) => events.push({ type: 'off', midi, sid }),
    allNotesOff: () => events.push({ type: 'allOff' }),
    setVolume: () => undefined,
    getSupportedRange: () => ({ minMidi: 48, maxMidi: 84, family: 'free-reed' }),
    dispose: () => undefined,
  };
  return { inst, events };
}

describe('PlaybackEngine and RiyazPracticeController', () => {
  it('supports seeking, transposition, speed, and safe note cancellation', async () => {
    let clock = 0;
    const engine = new PlaybackEngine({ getClockTimeSec: () => clock });
    const { inst, events } = createMockInstrument();
    const arr = notationResultToArrangement(parseNotation('C4:2 E4:2', 'western'));

    engine.setInstrument(inst);
    engine.loadArrangement(arr);
    engine.setSpeed(1.5);
    engine.setTranspose(2);

    await engine.play();
    // Should restore sustained note at beat 0 transposed +2 (C4 -> D4 = 62)
    expect(events.some((e) => e.type === 'on' && e.midi === 62)).toBe(true);

    clock += 0.5;
    engine.seek(2.5);
    // Mid-note seek into E4 (64 + 2 = 66)
    expect(events.some((e) => e.type === 'on' && e.midi === 66)).toBe(true);

    engine.stop();
    expect(engine.getSnapshot().status).toBe('stopped');
    expect(events.some((e) => e.type === 'allOff')).toBe(true);
    engine.dispose();
  });

  it('tracks WAIT FOR ME chords, excludes passive LISTEN from scores, and advances progressive tempo', () => {
    const arr = notationResultToArrangement(parseNotation('[C4 E4] G4', 'western'));
    const ctrl = new RiyazPracticeController();
    ctrl.setProgressiveTempo({
      enabled: true,
      startBpm: 70,
      targetBpm: 100,
      stepBpm: 10,
      requiredReps: 1,
      accuracyThresholdPct: 80,
    });
    ctrl.loadArrangement(arr);

    // Passive LISTEN never scores
    ctrl.setMode('listen');
    ctrl.recordUserNote(60);
    expect(ctrl.getLiveStats().notesAttempted).toBe(0);
    expect(
      ctrl.buildSessionRecord({ arrangement: arr, instrumentId: 'harmonium', speedMultiplier: 1 })
        .countsTowardScore,
    ).toBe(false);

    // WAIT FOR ME requires both chord notes before advancing
    ctrl.setMode('wait-for-me');
    const r1 = ctrl.recordUserNote(60);
    expect(r1.matched).toBe(true);
    expect(r1.advanced).toBe(false);
    const r2 = ctrl.recordUserNote(64);
    expect(r2.advanced).toBe(true);
    const r3 = ctrl.recordUserNote(67);
    expect(r3.completedRep).toBe(true);
    expect(ctrl.getCurrentTempoBpm()).toBe(80);
  });

  it('detects out-of-range notes for discrete-string instruments', () => {
    const missing = findOutOfRangeNotes(
      [60, 61, 64, 73],
      { minMidi: 60, maxMidi: 72, discretePitches: [60, 62, 64, 65, 67, 69, 71, 72], family: 'plucked-string' },
      0,
    );
    expect(missing).toEqual([61, 73]);
  });
});
