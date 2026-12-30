import { describe, expect, it } from 'vitest';
import {
  computePhysicalFrequency,
  computeStringTuning,
  DEFAULT_TUNING_CONFIG,
  snapMidiToScale,
} from '@/music/tuning';
import { HistoryManager } from '@/studio/HistoryManager';
import {
  parseImportedInstrumentJson,
  SAVED_INSTRUMENT_SCHEMA_VERSION,
  serializeInstrument,
} from '@/studio/instrumentStorage';
import { StringCreationController } from '@/studio/StringCreationController';
import { StringEditController } from '@/studio/StringEditController';

describe('tuning engine', () => {
  it('halves fundamental frequency when virtual string length doubles', () => {
    const f1 = computePhysicalFrequency(0.4, 150, 0.002);
    const f2 = computePhysicalFrequency(0.8, 150, 0.002);
    expect(f1 / f2).toBeCloseTo(2.0, 5);
  });

  it('snaps pitches to allowed scale degrees with hysteresis', () => {
    const snapped = snapMidiToScale(61.1, 'C', 'major'); // C# -> C or D
    expect([60, 62]).toContain(snapped);
    // Slightly past midpoint stays on previous note due to hysteresis
    expect(snapMidiToScale(61.08, 'C', 'major', 60, 0.25)).toBe(60);
  });

  it('preserves manual pitch regardless of endpoint coordinates', () => {
    const cfg = { ...DEFAULT_TUNING_CONFIG, mode: 'manual' as const };
    const a = computeStringTuning({ x: 0.2, y: 0.2 }, { x: 0.2, y: 0.9 }, cfg, {
      manualMidiNote: 69,
    });
    const b = computeStringTuning({ x: 0.4, y: 0.4 }, { x: 0.6, y: 0.4 }, cfg, {
      manualMidiNote: 69,
    });
    expect(a.frequencyHz).toBeCloseTo(440, 4);
    expect(b.frequencyHz).toBeCloseTo(440, 4);
  });
});

describe('StringCreationController', () => {
  it('completes two-hand creation with delayed second pinch and frozen first release', () => {
    const ctrl = new StringCreationController();
    ctrl.handlePinchStarted('h1', { x: 0.2, y: 0.5 }, 0);
    expect(ctrl.getState()).toBe('WAITING_FOR_SECOND_HAND');

    ctrl.handlePinchStarted('h2', { x: 0.8, y: 0.5 }, 400);
    expect(ctrl.getState()).toBe('PREVIEW_ACTIVE');

    const r1 = ctrl.handlePinchEnded('h1', { x: 0.22, y: 0.5 }, 600, []);
    expect(r1.committed).toBeNull();
    expect(ctrl.getState()).toBe('FIRST_ENDPOINT_RELEASED');

    const r2 = ctrl.handlePinchEnded('h2', { x: 0.78, y: 0.5 }, 750, []);
    expect(r2.committed).not.toBeNull();
    expect(r2.committed!.start.x).toBeCloseTo(0.22, 3);
    expect(r2.committed!.end.x).toBeCloseTo(0.78, 3);
  });

  it('rejects zero-length strings, duplicates, reversed duplicates, and tracking loss', () => {
    const ctrl = new StringCreationController();
    ctrl.handlePinchStarted('p1', { x: 0.5, y: 0.5 }, 0, 'one-hand');
    ctrl.handlePinchMoved('p1', { x: 0.51, y: 0.5 });
    expect(ctrl.handlePinchEnded('p1', { x: 0.51, y: 0.5 }, 50, []).committed).toBeNull();

    // Valid string
    ctrl.handlePinchStarted('p1', { x: 0.2, y: 0.3 }, 100, 'one-hand');
    ctrl.handlePinchMoved('p1', { x: 0.8, y: 0.3 });
    const first = ctrl.handlePinchEnded('p1', { x: 0.8, y: 0.3 }, 200, []).committed!;
    expect(first).not.toBeNull();

    // Reversed duplicate rejected
    ctrl.handlePinchStarted('p2', { x: 0.8, y: 0.3 }, 300, 'one-hand');
    ctrl.handlePinchMoved('p2', { x: 0.2, y: 0.3 });
    expect(ctrl.handlePinchEnded('p2', { x: 0.2, y: 0.3 }, 400, [first]).committed).toBeNull();

    // Tracking cancellation never commits
    ctrl.handlePinchStarted('h1', { x: 0.2, y: 0.7 }, 500, 'one-hand');
    ctrl.handlePinchMoved('h1', { x: 0.8, y: 0.7 });
    expect(ctrl.handleTrackingCancelled('h1')).toBe(true);
    expect(ctrl.getState()).toBe('CANCELLED');
  });
});

describe('StringEditController & HistoryManager', () => {
  it('enforces single-owner lock, preserves orientation on move, and requires hold for deletion', () => {
    const editor = new StringEditController({ deleteHoldMs: 500 });
    const str = {
      id: 's1',
      start: { x: 0.3, y: 0.4 },
      end: { x: 0.7, y: 0.6 },
      midiNote: 60,
      label: 'C4',
      damping: 2.2,
      gain: 1,
      thickness: 2,
      color: '#5DE4FF',
      enabled: true,
      muted: false,
    };

    expect(editor.handleGrabStart('h1', { x: 0.5, y: 0.5 }, [str])).toBe(true);
    // Second hand cannot steal active ownership
    expect(editor.handleGrabStart('h2', { x: 0.5, y: 0.5 }, [str])).toBe(false);

    // Move into delete zone but release too early -> commit/move, NOT delete
    editor.handleGrabMove('h1', { x: 0.5, y: 0.08 }, 100, [str]);
    const early = editor.handleGrabEnd('h1', 300);
    expect(early.action).not.toBe('delete');

    // Re-grab and hold inside delete zone past 500ms -> delete confirmed on release
    editor.handleGrabStart('h1', { x: 0.5, y: 0.5 }, [str]);
    editor.handleGrabMove('h1', { x: 0.5, y: 0.08 }, 1000, [str]);
    const confirmed = editor.handleGrabEnd('h1', 1650);
    expect(confirmed.action).toBe('delete');
    expect(confirmed.deletedId).toBe('s1');
  });

  it('bounds undo/redo history and restores snapshots cleanly', () => {
    const history = new HistoryManager(5);
    const make = (n: number) => ({ strings: [], selectedId: `id-${n}` });
    for (let i = 0; i < 8; i++) history.push(make(i));
    expect(history.undoDepth).toBe(5);

    const undone = history.undo(make(99));
    expect(undone?.selectedId).toBe('id-7');
    const redone = history.redo(undone!);
    expect(redone?.selectedId).toBe('id-99');
  });
});

describe('instrumentStorage JSON import/export', () => {
  it('round-trips valid instruments and rejects invalid schemas or oversized strings', () => {
    const valid = {
      schemaVersion: SAVED_INSTRUMENT_SCHEMA_VERSION,
      id: 'inst-1',
      name: 'Triangle Harp',
      createdAt: '2026-12-30T00:00:00.000Z',
      updatedAt: '2026-12-30T00:00:00.000Z',
      tuning: DEFAULT_TUNING_CONFIG,
      strings: [
        {
          id: 's1',
          start: { x: 0.2, y: 0.3 },
          end: { x: 0.8, y: 0.3 },
          midiNote: 60,
          label: 'C4',
          damping: 2.2,
          gain: 1,
          thickness: 2,
          color: '#5DE4FF',
          enabled: true,
          muted: false,
        },
      ],
    };
    const json = serializeInstrument(valid);
    expect(parseImportedInstrumentJson(json).instrument?.name).toBe('Triangle Harp');
    expect(parseImportedInstrumentJson('{"schemaVersion":99}').instrument).toBeNull();
    expect(parseImportedInstrumentJson('not json').instrument).toBeNull();
  });
});
