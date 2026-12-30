import { describe, expect, it } from 'vitest';
import { BellowsEngine } from '@/instruments/harmonium/bellows/BellowsEngine';
import { LidMovementMapper } from '@/instruments/harmonium/bellows/LidSensorProvider';
import { PracticeTracker } from '@/instruments/harmonium/engine/practice';
import {
  loadHarmoniumConfig,
  saveHarmoniumConfig,
  validateHarmoniumConfig,
} from '@/instruments/harmonium/engine/storage';
import {
  findDuplicateKeyAssignments,
  KeyOwnershipTracker,
} from '@/instruments/harmonium/keyboard/keyOwnership';
import {
  createDefaultHarmoniumConfig,
  DEFAULT_HARMONIUM_KEY_MAP,
  HARMONIUM_CONFIG_SCHEMA_VERSION,
} from '@/instruments/harmonium/presets/presets';
import {
  computeDroneMidiNote,
  harmoniumNoteToFrequency,
  midiToSargam,
} from '@/instruments/harmonium/tuning/sargam';

describe('KeyOwnershipTracker & keymap validation', () => {
  it('supports multiple sources holding the same note without premature silencing', () => {
    const tracker = new KeyOwnershipTracker();
    expect(tracker.noteOn({ note: 60, source: 'keyboard', sourceId: 'KeyA', timestamp: 0 }).newlyActive).toBe(true);
    expect(tracker.noteOn({ note: 60, source: 'pointer', sourceId: 'ptr-1', timestamp: 10 }).newlyActive).toBe(false);

    // Releasing keyboard must NOT silence pointer still holding C4
    const rel1 = tracker.noteOff('keyboard', 'KeyA');
    expect(rel1.becameSilent).toBe(false);
    expect(tracker.hasNote(60)).toBe(true);

    // Releasing pointer now silences C4
    const rel2 = tracker.noteOff('pointer', 'ptr-1');
    expect(rel2.becameSilent).toBe(true);
    expect(tracker.hasNote(60)).toBe(false);
  });

  it('tracks original sounding note per physical key code to prevent stuck notes', () => {
    const tracker = new KeyOwnershipTracker();
    tracker.noteOn({ note: 60, source: 'keyboard', sourceId: 'KeyA', timestamp: 0 });
    // Even if octave changed before keyup, noteOff('KeyA') releases exact note 60
    const rel = tracker.noteOff('keyboard', 'KeyA');
    expect(rel.releasedNote).toBe(60);
    expect(rel.becameSilent).toBe(true);
  });

  it('detects duplicate key assignments and validates default mapping has none', () => {
    expect(findDuplicateKeyAssignments(DEFAULT_HARMONIUM_KEY_MAP)).toHaveLength(0);
    const dupes = findDuplicateKeyAssignments({ KeyA: 0, KeyB: 0, KeyS: 2 });
    expect(dupes).toHaveLength(1);
    expect(dupes[0]!.semitone).toBe(0);
  });
});

describe('BellowsEngine', () => {
  it('produces zero pressure when empty and replenishes in automatic mode', () => {
    const b = new BellowsEngine();
    b.setMode('keyboard');
    b.setAirAmount(0);
    expect(b.getState().pressure).toBe(0);

    // Switch to automatic -> smoothly refills air toward target
    b.setMode('automatic');
    b.setTargetPressure(0.8);
    for (let i = 0; i < 60; i++) {
      b.step(0.03, { activeNoteCount: 2, enabledRegisterCount: 2, activeDroneCount: 0, couplerEnabled: false });
    }
    expect(b.getState().airAmount).toBeGreaterThan(0.6);
    expect(b.getState().pressure).toBeGreaterThan(0.6);
  });

  it('consumes air faster with chords, registers, coupler, and drones', () => {
    const run = (notes: number, regs: number, drones: number, coupler: boolean) => {
      const b = new BellowsEngine();
      b.setMode('keyboard');
      b.setAirAmount(0.9);
      for (let i = 0; i < 30; i++) {
        b.step(0.05, {
          activeNoteCount: notes,
          enabledRegisterCount: regs,
          activeDroneCount: drones,
          couplerEnabled: coupler,
        });
      }
      return b.getState().airAmount;
    };

    const single = run(1, 1, 0, false);
    const chord = run(4, 3, 2, true);
    expect(chord).toBeLessThan(single);
  });

  it('enforces bounded stroke mode for Spacebar (holding indefinitely does not supply infinite air)', () => {
    const b = new BellowsEngine();
    b.setMode('keyboard');
    b.setSpaceBehavior('stroke');
    b.setAirAmount(0.2);

    b.triggerSpaceDown(false);
    // Repeat events while held must NOT add more air
    b.triggerSpaceDown(true);
    b.triggerSpaceDown(true);

    for (let i = 0; i < 60; i++) {
      b.step(0.05, { activeNoteCount: 3, enabledRegisterCount: 2, activeDroneCount: 0, couplerEnabled: false });
    }
    // Air drains back down because stroke ended and held Space didn't give infinite inflow
    expect(b.getState().airAmount).toBeLessThan(0.15);
  });

  it('stays bounded under long inactive tab jumps', () => {
    const b = new BellowsEngine();
    b.setAirAmount(0.5);
    const st = b.step(12.0, { activeNoteCount: 4, enabledRegisterCount: 3, activeDroneCount: 2, couplerEnabled: true });
    expect(st.airAmount).toBeGreaterThanOrEqual(0);
    expect(st.airAmount).toBeLessThanOrEqual(1);
    expect(Number.isFinite(st.pressure)).toBe(true);
  });
});

describe('LidMovementMapper (synthetic validation)', () => {
  it('generates airflow from valid movement, ignores stationary lid, and drops stale/invalid samples', () => {
    const mapper = new LidMovementMapper({ deadZoneDegPerSec: 2, staleTimeoutMs: 400 });
    expect(mapper.processSample({ angleDegrees: 110, timestamp: 0, synthetic: true }).pumpAmount).toBe(0);
    // Stationary -> zero pump
    expect(mapper.processSample({ angleDegrees: 110, timestamp: 50, synthetic: true }).pumpAmount).toBe(0);
    // Gentle closing movement -> positive pump impulse
    const move = mapper.processSample({ angleDegrees: 105, timestamp: 120, synthetic: true });
    expect(move.valid).toBe(true);
    expect(move.pumpAmount).toBeGreaterThan(0);

    // Stale sleep/resume gap -> invalid, zero pump, interruption incremented
    const stale = mapper.processSample({ angleDegrees: 100, timestamp: 1200, synthetic: true });
    expect(stale.valid).toBe(false);
    expect(stale.pumpAmount).toBe(0);
    expect(mapper.getInterruptions()).toBeGreaterThan(0);

    // Out-of-range angle rejected
    expect(mapper.processSample({ angleDegrees: 220, timestamp: 1250, synthetic: true }).valid).toBe(false);
  });
});

describe('Sargam notation, drones, practice, and persistence', () => {
  it('computes movable-tonic Sargam labels and drone pitches correctly', () => {
    expect(midiToSargam(60, 60).short).toBe('Sa');
    expect(midiToSargam(61, 60).full).toBe('Komal Re');
    expect(midiToSargam(66, 60).full).toBe('Tivra Ma');
    expect(midiToSargam(67, 60).short).toBe('Pa');
    expect(midiToSargam(62, 62).short).toBe('Sa'); // Tonic moved to D4
    expect(computeDroneMidiNote('Pa', 60)).toBe(55); // G3
    expect(harmoniumNoteToFrequency(69, 440)).toBeCloseTo(440, 5);
  });

  it('advances PracticeTracker only on matching real note events', () => {
    const p = new PracticeTracker();
    p.setExercise('sargam-ascent');
    expect(p.getExpectedMidi(60)).toBe(60);
    // Wrong note pauses progress
    expect(p.onNotePlayed(61, 60).stepIndex).toBe(0);
    expect(p.getState().mistakes).toBe(1);
    // Correct note advances
    expect(p.onNotePlayed(60, 60).stepIndex).toBe(1);
  });

  it('persists config safely while never auto-enabling physical lid or drones on reload', () => {
    const mem = new Map<string, string>();
    const storage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => {
        mem.set(k, v);
      },
    };
    const cfg = createDefaultHarmoniumConfig();
    cfg.bellowsMode = 'physical-lid';
    cfg.drones.Sa.enabled = true;
    cfg.tonicMidi = 62;
    cfg.keyboardHintOpacity = 0.45;
    saveHarmoniumConfig(cfg, storage);

    const restored = loadHarmoniumConfig(storage);
    expect(restored.bellowsMode).toBe('automatic'); // safety rule!
    expect(restored.drones.Sa.enabled).toBe(false); // safety rule!
    expect(restored.tonicMidi).toBe(62);
    expect(restored.keyboardHintOpacity).toBeCloseTo(0.45, 5);

    const bad = validateHarmoniumConfig({ schemaVersion: 99, tonicMidi: 999 });
    expect(bad.schemaVersion).toBe(HARMONIUM_CONFIG_SCHEMA_VERSION);
  });
});
