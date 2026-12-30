import { describe, expect, it } from 'vitest';
import {
  createDrumLayoutPreset,
  mirrorDrumLayout,
  PlaceByStrikingAggregator,
  refreshPadGeometry,
  resolveArticulationFromImpact,
  validateDrumLayout,
} from '@/instruments/drums/air/drumLayout';
import { GHOST_EXERCISES, GhostDrummerSession, gradeTimingError } from '@/instruments/drums/air/ghostDrummer';
import {
  CALIBRATION_SCHEMA_VERSION,
  computeReplayAnalytics,
  isCalibrationCompatible,
} from '@/instruments/drums/air/replayAndStorage';
import { DrumStrikeEngine, handToVirtualStick, mapStrikeVelocity } from '@/instruments/drums/air/strikeEngine';
import type { DrumPad, TrackedStick } from '@/instruments/drums/air/types';
import type { HandLandmark } from '@/types';

function makeStick(
  id: 'left' | 'right',
  x: number,
  y: number,
  timestamp: number,
  overrides: Partial<TrackedStick> = {},
): TrackedStick {
  return {
    id,
    timestamp,
    grip: null,
    tip: { x, y },
    smoothedTip: { x, y },
    direction: { x: 0, y: -1 },
    length: null,
    velocity: { x: 0, y: 0 },
    confidence: 0.9,
    trackingMode: 'color-assisted',
    measured: true,
    occluded: false,
    ...overrides,
  };
}

function snareOnly(): DrumPad[] {
  return createDrumLayoutPreset('acoustic').filter((p) => p.id === 'snare');
}

describe('DrumStrikeEngine core geometry & state machine', () => {
  it('triggers exactly once on a normal downward strike and rejects slow drift', () => {
    const pads = snareOnly();
    const snare = pads[0]!;
    const engine = new DrumStrikeEngine();

    // Normal downward stroke across snare center
    expect(engine.processStick(makeStick('right', snare.center.x, snare.center.y - 0.14, 0), pads)).toBeNull();
    const hit = engine.processStick(makeStick('right', snare.center.x, snare.center.y + 0.06, 80), pads);
    expect(hit).not.toBeNull();
    expect(hit!.padId).toBe('snare');
    expect(hit!.articulation).toBe('center');

    // Slow drift across surface below minVelocity -> 0 hits
    engine.reset();
    expect(engine.processStick(makeStick('right', snare.center.x, snare.center.y - 0.05, 0), pads)).toBeNull();
    expect(engine.processStick(makeStick('right', snare.center.x, snare.center.y + 0.05, 450), pads)).toBeNull();
  });

  it('catches fast crossings entirely between frames and interpolates crossing time', () => {
    const pads = snareOnly();
    const snare = pads[0]!;
    const engine = new DrumStrikeEngine();

    engine.processStick(makeStick('left', snare.center.x, snare.center.y - 0.25, 100), pads);
    const hit = engine.processStick(makeStick('left', snare.center.x, snare.center.y + 0.25, 133), pads);
    expect(hit).not.toBeNull();
    expect(hit!.moveFractionT).toBeGreaterThan(0.45);
    expect(hit!.moveFractionT).toBeLessThan(0.55);
    expect(hit!.crossingTimestampMs).toBeGreaterThan(114);
    expect(hit!.crossingTimestampMs).toBeLessThan(119);
  });

  it('rejects horizontal sweeps, stationary rests, upward recoveries, jitter, and invalid input', () => {
    const pads = snareOnly();
    const snare = pads[0]!;
    const engine = new DrumStrikeEngine();

    // Horizontal sweep across pad center height
    engine.processStick(makeStick('right', snare.center.x - 0.2, snare.center.y, 0), pads);
    expect(engine.processStick(makeStick('right', snare.center.x + 0.2, snare.center.y, 50), pads)).toBeNull();

    // Stationary inside pad
    engine.reset();
    for (let t = 0; t <= 300; t += 33) {
      expect(engine.processStick(makeStick('right', snare.center.x, snare.center.y, t), pads)).toBeNull();
    }

    // Upward recovery through pad
    engine.reset();
    engine.processStick(makeStick('right', snare.center.x, snare.center.y + 0.14, 0), pads);
    expect(engine.processStick(makeStick('right', snare.center.x, snare.center.y - 0.14, 60), pads)).toBeNull();

    // Boundary jitter without clearing rebound height produces only 1 hit
    engine.reset();
    engine.processStick(makeStick('right', snare.center.x, snare.center.y - 0.12, 0), pads);
    expect(engine.processStick(makeStick('right', snare.center.x, snare.center.y + 0.02, 40), pads)).not.toBeNull();
    for (let i = 1; i <= 5; i++) {
      const y = snare.center.y + (i % 2 === 0 ? -0.01 : 0.02);
      expect(engine.processStick(makeStick('right', snare.center.x, y, 40 + i * 30), pads)).toBeNull();
    }

    // Occluded, NaN, duplicate timestamp, and long gap (>300 ms) never fire
    engine.reset();
    engine.processStick(makeStick('right', snare.center.x, snare.center.y - 0.14, 0), pads);
    expect(engine.processStick(makeStick('right', snare.center.x, snare.center.y + 0.1, 40, { occluded: true }), pads)).toBeNull();
    expect(engine.processStick(makeStick('right', snare.center.x, Number.NaN, 60), pads)).toBeNull();
    engine.processStick(makeStick('right', snare.center.x, snare.center.y - 0.14, 100), pads);
    expect(engine.processStick(makeStick('right', snare.center.x, snare.center.y + 0.1, 100), pads)).toBeNull(); // duplicate ts
    expect(engine.processStick(makeStick('right', snare.center.x, snare.center.y + 0.1, 500), pads)).toBeNull(); // >300ms gap
  });

  it('supports independent simultaneous hits on different drums and on the same drum', () => {
    const pads = createDrumLayoutPreset('acoustic');
    const snare = pads.find((p) => p.id === 'snare')!;
    const hihat = pads.find((p) => p.id === 'hihat')!;
    const engine = new DrumStrikeEngine();

    // Different drums simultaneously
    engine.processStick(makeStick('left', snare.center.x, snare.center.y - 0.15, 0), pads);
    engine.processStick(makeStick('right', hihat.center.x, hihat.center.y - 0.15, 0), pads);
    const hL = engine.processStick(makeStick('left', snare.center.x, snare.center.y + 0.05, 55), pads);
    const hR = engine.processStick(makeStick('right', hihat.center.x, hihat.center.y + 0.05, 55), pads);
    expect(hL?.padId).toBe('snare');
    expect(hR?.padId).toBe('hihat');

    // Same drum simultaneously
    engine.reset();
    engine.processStick(makeStick('left', snare.center.x - 0.02, snare.center.y - 0.15, 0), pads);
    engine.processStick(makeStick('right', snare.center.x + 0.02, snare.center.y - 0.15, 0), pads);
    const sL = engine.processStick(makeStick('left', snare.center.x - 0.02, snare.center.y + 0.05, 55), pads);
    const sR = engine.processStick(makeStick('right', snare.center.x + 0.02, snare.center.y + 0.05, 55), pads);
    expect(sL?.padId).toBe('snare');
    expect(sR?.padId).toBe('snare');
  });

  it('resolves a single candidate when one stroke crosses stacked drums', () => {
    const pads = createDrumLayoutPreset('acoustic');
    const hihat = pads.find((p) => p.id === 'hihat')!;
    // Stack another pad directly below hihat
    const lower = refreshPadGeometry({
      ...hihat,
      id: 'under-pad',
      center: { x: hihat.center.x, y: hihat.center.y + 0.08 },
    });
    const engine = new DrumStrikeEngine();
    engine.processStick(makeStick('left', hihat.center.x, hihat.center.y - 0.16, 0), [hihat, lower]);
    const hit = engine.processStick(makeStick('left', hihat.center.x, lower.center.y + 0.08, 60), [hihat, lower]);
    expect(hit).not.toBeNull();
    expect(hit!.padId).toBe('hihat'); // Earliest crossing along trajectory
  });

  it('consistently recognizes 4 alternating strikes across 15 / 24 / 30 / 60 / 120 FPS', () => {
    const pads = snareOnly();
    const snare = pads[0]!;
    const fpsList = [15, 24, 30, 60, 120];

    for (const fps of fpsList) {
      const dt = 1000 / fps;
      const engine = new DrumStrikeEngine();
      let hits = 0;

      // 4 sinusoidal down-up cycles spaced every 500 ms (2000 ms total)
      const totalMs = 2000;
      for (let t = 0; t <= totalMs; t += dt) {
        const phase = (t % 500) / 500; // 0..1
        // Smooth wave dipping cleanly past snare plane and rebounding high above clearance
        const wave = Math.cos(phase * Math.PI * 2);
        // Deterministic pseudo-noise micro-jitter (±0.002)
        const noise = Math.sin(t * 0.73) * 0.002;
        const y = snare.center.y - 0.07 - wave * 0.12 + noise;
        const ev = engine.processStick(makeStick('right', snare.center.x, y, t), pads);
        if (ev) hits += 1;
      }

      expect(hits, `FPS=${fps}`).toBe(4);
    }
  });

  it('maps velocity curves monotonically and resolves location-based articulations', () => {
    for (const curve of ['soft', 'linear', 'expressive', 'strong'] as const) {
      const soft = mapStrikeVelocity(0.6, { minVelocity: 0.42, strongVelocity: 2.6, sensitivity: 1, velocityCurve: curve });
      const hard = mapStrikeVelocity(2.2, { minVelocity: 0.42, strongVelocity: 2.6, sensitivity: 1, velocityCurve: curve });
      expect(hard).toBeGreaterThan(soft);
    }

    const acoustic = createDrumLayoutPreset('acoustic');
    const snare = acoustic.find((p) => p.id === 'snare')!;
    const ride = acoustic.find((p) => p.id === 'ride')!;
    const tom = acoustic.find((p) => p.id === 'tom-mid')!;
    const hat = acoustic.find((p) => p.id === 'hihat')!;

    expect(resolveArticulationFromImpact(snare, 0.1, false)).toBe('center');
    expect(resolveArticulationFromImpact(snare, 0.7, false)).toBe('edge');
    expect(resolveArticulationFromImpact(snare, 0.92, false)).toBe('rimshot');
    expect(resolveArticulationFromImpact(ride, 0.2, false)).toBe('bell');
    expect(resolveArticulationFromImpact(ride, 0.55, false)).toBe('bow');
    expect(resolveArticulationFromImpact(ride, 0.88, false)).toBe('edge');
    expect(resolveArticulationFromImpact(tom, 0.2, false)).toBe('center');
    expect(resolveArticulationFromImpact(tom, 0.8, false)).toBe('edge');
    expect(resolveArticulationFromImpact(hat, 0.5, false)).toBe('closed');
    expect(resolveArticulationFromImpact(hat, 0.5, true)).toBe('open');
  });

  it('always marks virtual hand/extension sticks as measured: false', () => {
    const lms: HandLandmark[] = Array.from({ length: 21 }, (_, i) => ({
      x: 0.5,
      y: 0.6 - i * 0.01,
      z: 0,
    }));
    const vStick = handToVirtualStick('left', lms, 100, { mode: 'virtual-extension' });
    expect(vStick?.measured).toBe(false);
    expect(vStick?.trackingMode).toBe('virtual-extension');
  });
});

describe('Layout, Calibration, Ghost Drummer & Replay Analytics', () => {
  it('mirrors layout symmetrically and detects overlaps', () => {
    const base = createDrumLayoutPreset('beginner');
    const mirrored = mirrorDrumLayout(base);
    expect(mirrored[0]!.center.x).toBeCloseTo(1 - base[0]!.center.x, 5);
    expect(validateDrumLayout(base).length).toBe(0);

    const overlapping = [base[0]!, refreshPadGeometry({ ...base[1]!, center: { ...base[0]!.center } })];
    expect(validateDrumLayout(overlapping).length).toBeGreaterThan(0);
  });

  it('rejects outliers in Place-by-Striking median estimation', () => {
    const agg = new PlaceByStrikingAggregator();
    agg.addStrikePoint({ x: 0.4, y: 0.65 });
    agg.addStrikePoint({ x: 0.41, y: 0.66 });
    agg.addStrikePoint({ x: 0.39, y: 0.64 });
    agg.addStrikePoint({ x: 0.9, y: 0.2 }); // outlier
    const est = agg.estimate();
    expect(est?.acceptedCount).toBe(3);
    expect(est?.center.x).toBeCloseTo(0.4, 2);
    expect(est?.center.y).toBeCloseTo(0.65, 2);
  });

  it('invalidates saved calibration on aspect ratio mismatch or large resolution jump', () => {
    const cal = {
      schemaVersion: CALIBRATION_SCHEMA_VERSION,
      cameraWidth: 1280,
      cameraHeight: 720,
      facingMode: 'user',
      minVelocity: 0.42,
      strongVelocity: 2.6,
      typicalStrokeDistance: 0.14,
      reboundClearance: 0.045,
      noiseLevel: 0.01,
      restingLeft: null,
      restingRight: null,
      reachBounds: null,
      calibratedAt: '2026-01-01T00:00:00Z',
    };
    expect(isCalibrationCompatible(cal, 1280, 720)).toBe(true);
    expect(isCalibrationCompatible(cal, 640, 360)).toBe(true);
    expect(isCalibrationCompatible(cal, 640, 480)).toBe(false); // 4:3 vs 16:9
    expect(isCalibrationCompatible(cal, 320, 180)).toBe(false); // 4x scale
  });

  it('grades Ghost Drummer exercises without scoring demo playback', () => {
    expect(gradeTimingError(10, 200)).toBe('correct');
    expect(gradeTimingError(-140, 200)).toBe('early');
    expect(gradeTimingError(140, 200)).toBe('late');

    const session = new GhostDrummerSession();
    const ex = GHOST_EXERCISES[0]!;
    const mockStrike = {
      padId: 'snare',
      pieceId: 'snare' as const,
      articulation: 'center' as const,
      stickId: 'right',
      crossingTimestampMs: 0,
      dispatchedTimestampMs: 0,
      impactPoint: { x: 0.34, y: 0.74 },
      localX: 0,
      localRadius: 0,
      incomingSpeed: 1,
      velocity: 0.8,
      confidence: 0.9,
      moveFractionT: 0.5,
      trackingMode: 'color-assisted' as const,
      measured: true,
    };

    session.load(ex, 'demo');
    expect(session.recordUserStrike(mockStrike, 0).grade).toBe('extra');

    session.load(ex, 'wait');
    expect(session.recordUserStrike(mockStrike, 0).grade).toBe('correct');
    expect(session.getSummary().correct).toBe(1);
  });

  it('computes honest replay analytics from event-only records', () => {
    const stats = computeReplayAnalytics(
      [
        { padId: 'snare', pieceId: 'snare', articulation: 'center', stickId: 'left', relativeMs: 0, velocity: 0.8, localX: 0, localRadius: 0, impactPoint: { x: 0.3, y: 0.7 }, timingErrorMs: 12 },
        { padId: 'hihat', pieceId: 'hihat-closed', articulation: 'closed', stickId: 'right', relativeMs: 500, velocity: 0.6, localX: 0, localRadius: 0, impactPoint: { x: 0.2, y: 0.6 }, timingErrorMs: -24 },
        { padId: 'snare', pieceId: 'snare', articulation: 'edge', stickId: 'left', relativeMs: 1000, velocity: 0.7, localX: 0.6, localRadius: 0.6, impactPoint: { x: 0.35, y: 0.7 } },
        { padId: 'hihat', pieceId: 'hihat-closed', articulation: 'closed', stickId: 'right', relativeMs: 1500, velocity: 0.7, localX: 0, localRadius: 0, impactPoint: { x: 0.2, y: 0.6 } },
      ],
      2,
    );
    expect(stats.totalHits).toBe(4);
    expect(stats.leftStickHits).toBe(2);
    expect(stats.rightStickHits).toBe(2);
    expect(stats.hitsPerDrum.snare).toBe(2);
    expect(stats.timingDeviationMs).toBe(18);
    expect(stats.tempoStabilityBpm).toBe(120);
    expect(stats.trackingInterruptions).toBe(2);
  });
});
