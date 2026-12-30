import { describe, expect, it } from 'vitest';
import { StringPhysicsEngine } from '@/engines/physics/StringPhysicsEngine';
import type { PluckEvent } from '@/types';

function makePluck(stringId: string, overrides: Partial<PluckEvent> = {}): PluckEvent {
  return {
    stringId,
    timestamp: 0,
    midiNote: 60,
    label: 'C4',
    frequencyHz: 261.63,
    velocity: 0.85,
    gain: 1,
    damping: 2.2,
    position: 0.5,
    moveFractionT: 0.5,
    direction: 1,
    source: 'mouse',
    trackingId: 'm0',
    ...overrides,
  };
}

describe('StringPhysicsEngine (Multi-String)', () => {
  it('maintains independent vibration state per string and prunes removed strings', () => {
    const physics = new StringPhysicsEngine();
    physics.excite(makePluck('harp-0', { direction: 1 }));
    physics.excite(makePluck('harp-1', { direction: -1 }));

    expect(physics.sampleAt('harp-0', 0.5)).toBeGreaterThan(0);
    expect(physics.sampleAt('harp-1', 0.5)).toBeLessThan(0);
    expect(physics.sampleAt('harp-2', 0.5)).toBe(0);

    physics.syncStrings(['harp-0']);
    expect(physics.isActive('harp-1')).toBe(false);
    expect(physics.isActive('harp-0')).toBe(true);
  });

  it('keeps both string endpoints strictly fixed at zero displacement', () => {
    const physics = new StringPhysicsEngine();
    physics.excite(makePluck('string-a3'));
    const profile = new Float32Array(33);
    physics.sampleProfile('string-a3', profile);
    expect(profile[0]).toBe(0);
    expect(profile[profile.length - 1]).toBe(0);
    expect(Math.abs(profile[16]!)).toBeGreaterThan(0);
  });

  it('decays energy to rest and skips inactive strings cleanly', () => {
    const physics = new StringPhysicsEngine();
    physics.excite(makePluck('s0'));
    const e0 = physics.getEnergy('s0');
    expect(e0).toBeGreaterThan(0.2);

    for (let t = 50; t <= 6000; t += 50) {
      physics.update(t);
    }
    expect(physics.getEnergy('s0')).toBe(0);
    expect(physics.isActive('s0')).toBe(false);
    expect(physics.activeVibrationCount).toBe(0);
  });

  it('remains bounded and finite under rapid repeated excitations', () => {
    const physics = new StringPhysicsEngine();
    for (let i = 0; i < 40; i++) {
      physics.excite(
        makePluck('s0', {
          timestamp: i * 35,
          velocity: 1.0,
          direction: i % 2 === 0 ? 1 : -1,
        }),
      );
    }
    const profile = new Float32Array(65);
    physics.sampleProfile('s0', profile);
    for (let i = 0; i < profile.length; i++) {
      expect(Number.isFinite(profile[i]!)).toBe(true);
      expect(Math.abs(profile[i]!)).toBeLessThan(0.35);
    }
  });
});
