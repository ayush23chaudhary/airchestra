import { describe, expect, it } from 'vitest';
import {
  addStringToInstrument,
  computeHarpHorizontalMargins,
  createSingleStringInstrument,
  createVirtualHarpInstrument,
  isValidStringDefinition,
  removeStringFromInstrument,
  updateStringInInstrument,
} from '@/instruments/InstrumentModel';

describe('InstrumentModel', () => {
  it('creates single-string instrument with authoritative MIDI pitch', () => {
    const inst = createSingleStringInstrument();
    expect(inst.type).toBe('single');
    expect(inst.strings).toHaveLength(1);
    expect(inst.strings[0]!.midiNote).toBe(57); // A3
    expect(inst.strings[0]!.label).toBe('A3');
  });

  it('creates 4, 6, 8, 12, and 16 string Virtual Harp layouts with unique IDs', () => {
    for (const count of [4, 6, 8, 12, 16]) {
      const harp = createVirtualHarpInstrument({ stringCount: count });
      expect(harp.strings).toHaveLength(count);
      const ids = new Set(harp.strings.map((s) => s.id));
      expect(ids.size).toBe(count);
      for (const s of harp.strings) {
        expect(isValidStringDefinition(s)).toBe(true);
        expect(s.start.x).toBeGreaterThan(0);
        expect(s.start.x).toBeLessThan(1);
      }
    }
  });

  it('defaults to 8-string C major C4 to C5 ascending left to right', () => {
    const harp = createVirtualHarpInstrument();
    expect(harp.strings.map((s) => s.label)).toEqual([
      'C4',
      'D4',
      'E4',
      'F4',
      'G4',
      'A4',
      'B4',
      'C5',
    ]);
    for (let i = 1; i < harp.strings.length; i++) {
      expect(harp.strings[i]!.start.x).toBeGreaterThan(harp.strings[i - 1]!.start.x);
    }
  });

  it('reverses pitch order for left-handed layout', () => {
    const harp = createVirtualHarpInstrument({ pitchOrder: 'descending', stringCount: 4 });
    expect(harp.strings.map((s) => s.label)).toEqual(['F4', 'E4', 'D4', 'C4']);
  });

  it('flags tight spacing on narrow viewports without mutating string count', () => {
    const wide = computeHarpHorizontalMargins(16, 1280);
    expect(wide.isTight).toBe(false);
    const narrow = computeHarpHorizontalMargins(16, 480);
    expect(narrow.isTight).toBe(true);
  });

  it('supports controlled immutable add/update/remove and rejects invalid strings', () => {
    const base = createSingleStringInstrument();
    const invalid = { ...base.strings[0]!, id: 'bad', start: { x: 0.5, y: 0.5 }, end: { x: 0.5, y: 0.5 } };
    expect(addStringToInstrument(base, invalid).strings).toHaveLength(1);

    const added = addStringToInstrument(base, {
      ...base.strings[0]!,
      id: 'extra-1',
      start: { x: 0.7, y: 0.2 },
      end: { x: 0.7, y: 0.8 },
    });
    expect(added.strings).toHaveLength(2);

    const updated = updateStringInInstrument(added, 'extra-1', { muted: true });
    expect(updated.strings[1]!.muted).toBe(true);

    const removed = removeStringFromInstrument(updated, 'extra-1');
    expect(removed.strings).toHaveLength(1);
  });
});
