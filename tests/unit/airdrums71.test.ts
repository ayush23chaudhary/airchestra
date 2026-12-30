import { describe, expect, it } from 'vitest';
import { createDrumLayoutPreset } from '@/instruments/drums/air/drumLayout';
import { fuseOnsetWithSticks } from '@/instruments/drums/air/micFusion';
import { OnsetDetector } from '@/instruments/drums/air/onsetDetector';
import {
  AlphaBetaFilter2D,
  predictStickTip,
  StickTemporalTracker,
} from '@/instruments/drums/air/stickFilter';
import { DrumStrikeEngine } from '@/instruments/drums/air/strikeEngine';
import {
  computePercentile,
  LatencyTracker,
  RingBuffer,
  StrikeInspector,
} from '@/instruments/drums/air/telemetry';
import type { TrackedStick } from '@/instruments/drums/air/types';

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
    rawTip: { x, y },
    tip: { x, y },
    smoothedTip: { x, y },
    direction: { x: 0, y: -1 },
    length: null,
    velocity: { x: 0, y: 0 },
    confidence: 0.9,
    trackingMode: 'hands-only',
    measured: false,
    occluded: false,
    ...overrides,
  };
}

describe('Checkpoint 7.1 — Dual Strike Detection & Stroke Ownership', () => {
  it('Detector B recovers an intentional downward stroke that reverses inside the visible drumhead above strike line', () => {
    const pads = createDrumLayoutPreset('starter'); // Hi-Hat, Snare, Tom
    const snare = pads.find((p) => p.id === 'snare')!;
    const inspector = new StrikeInspector();
    const engine = new DrumStrikeEngine({ enableReversalRecovery: true });
    engine.attachInspector(inspector);

    // Stroke travels deliberately downward into UPPER half of drumhead and reverses UP without crossing center line
    const ys = [
      snare.center.y - 0.16,
      snare.center.y - 0.11,
      snare.center.y - 0.06,
      snare.center.y - 0.025, // turning point strictly above center line (pad.strikeSurface.start.y)
      snare.center.y - 0.08,  // upward recovery
    ];
    let hit = null;
    for (let i = 0; i < ys.length; i++) {
      const ev = engine.processStick(makeStick('right', snare.center.x, ys[i]!, i * 33), pads);
      if (ev) hit = ev;
    }

    expect(hit).not.toBeNull();
    expect(hit!.padId).toBe('snare');
    expect(hit!.detector).toBe('reversal-recovery');
    expect(inspector.getLastAcceptedDrum()).toBe('snare');
  });

  it('deduplicates when a crossing strike later reverses on the SAME strokeId', () => {
    const pads = createDrumLayoutPreset('starter');
    const snare = pads.find((p) => p.id === 'snare')!;
    const engine = new DrumStrikeEngine({ enableReversalRecovery: true });

    const ys = [
      snare.center.y - 0.15,
      snare.center.y - 0.05,
      snare.center.y + 0.04, // crosses surface -> Detector A commits!
      snare.center.y + 0.05,
      snare.center.y - 0.02, // upward reversal on same stroke -> MUST NOT fire again!
      snare.center.y - 0.09,
    ];
    const hits = [];
    for (let i = 0; i < ys.length; i++) {
      const ev = engine.processStick(makeStick('left', snare.center.x, ys[i]!, i * 33), pads);
      if (ev) hits.push(ev);
    }

    expect(hits).toHaveLength(1);
    expect(hits[0]!.detector).toBe('crossing');
  });

  it('rejects stationary jitter, horizontal motion, and short micro-twitches even with reversal recovery on', () => {
    const pads = createDrumLayoutPreset('starter');
    const snare = pads.find((p) => p.id === 'snare')!;
    const engine = new DrumStrikeEngine({ enableReversalRecovery: true });

    // 30 simulated frames of tiny jitter inside drumhead
    let hits = 0;
    for (let i = 0; i < 30; i++) {
      const jy = snare.center.y - 0.02 + Math.sin(i * 1.9) * 0.004;
      if (engine.processStick(makeStick('right', snare.center.x, jy, i * 33), pads)) hits += 1;
    }
    expect(hits).toBe(0);

    // Horizontal sweep
    engine.reset();
    for (let i = 0; i < 15; i++) {
      const x = 0.1 + i * 0.05;
      if (engine.processStick(makeStick('right', x, snare.center.y - 0.02, i * 33), pads)) hits += 1;
    }
    expect(hits).toBe(0);
  });

  it('logs typed rejection reasons into StrikeInspector and exports event-only JSON', () => {
    const pads = createDrumLayoutPreset('starter');
    const snare = pads.find((p) => p.id === 'snare')!;
    const inspector = new StrikeInspector();
    const engine = new DrumStrikeEngine();
    engine.attachInspector(inspector);

    // Low confidence rejection
    engine.processStick(makeStick('left', snare.center.x, snare.center.y, 0, { confidence: 0.1 }), pads);
    // Duplicate timestamp rejection
    engine.processStick(makeStick('left', snare.center.x, snare.center.y - 0.12, 100), pads);
    engine.processStick(makeStick('left', snare.center.x, snare.center.y + 0.05, 100), pads);
    // Stale gap rejection
    engine.processStick(makeStick('left', snare.center.x, snare.center.y + 0.05, 500), pads);

    const counts = inspector.getRejectionCounts();
    expect(counts['low-confidence']).toBeGreaterThanOrEqual(1);
    expect(counts['stale-frame']).toBeGreaterThanOrEqual(2);

    const exported = JSON.parse(inspector.exportJson()) as { entries: unknown[]; note: string };
    expect(exported.entries.length).toBeGreaterThan(0);
    expect(exported.note.toLowerCase()).toContain('no webcam frames');
  });

  it('supports shared external stroke ownership so mic fusion prevents vision double-trigger', () => {
    const pads = createDrumLayoutPreset('starter');
    const snare = pads.find((p) => p.id === 'snare')!;
    const engine = new DrumStrikeEngine();

    engine.processStick(makeStick('right', snare.center.x, snare.center.y - 0.12, 0), pads);
    expect(engine.commitExternalStroke('right', snare, 20)).toBe(true);
    // Second external commit on same stroke is blocked
    expect(engine.commitExternalStroke('right', snare, 25)).toBe(false);
    // Vision crossing on the already-claimed stroke is also blocked until rebound
    expect(engine.processStick(makeStick('right', snare.center.x, snare.center.y + 0.05, 40), pads)).toBeNull();
  });
});

describe('Checkpoint 7.1 — Separate 4-Channel Filtering & Prediction', () => {
  it('AlphaBetaFilter2D tracks sharp downstrokes with low phase lag and StickTemporalTracker populates all 4 channels', () => {
    const ab = new AlphaBetaFilter2D(0.76, 0.32);
    ab.update({ x: 0.5, y: 0.2 }, 0);
    const out = ab.update({ x: 0.5, y: 0.45 }, 33);
    expect(out.pos.y).toBeGreaterThan(0.41); // low lag on fast stroke

    const tracker = new StickTemporalTracker({ impactFilter: 'alpha-beta', enablePrediction: true, predictionHorizonMs: 20 });
    tracker.update('right', { tip: { x: 0.5, y: 0.2 }, confidence: 0.9, trackingMode: 'hands-only', measured: false }, 0);
    const s2 = tracker.update('right', { tip: { x: 0.5, y: 0.3 }, confidence: 0.9, trackingMode: 'hands-only', measured: false }, 33);
    expect(s2?.rawTip).toBeDefined();
    expect(s2?.tip).toBeDefined();
    expect(s2?.smoothedTip).toBeDefined();
    expect(s2?.predictedTip).not.toBeNull();
    expect(s2?.predictedTip!.y).toBeGreaterThan(s2!.tip.y);
    expect(s2?.trajectory?.length).toBe(2);
  });

  it('rejects prediction on direction reversal, stationary stick, or low confidence', () => {
    expect(predictStickTip({ x: 0.5, y: 0.5 }, { x: 0, y: 0.05 }, { x: 0, y: 0.05 }, 0.9, 20)).toBeNull(); // stationary
    expect(predictStickTip({ x: 0.5, y: 0.5 }, { x: 0, y: -1.5 }, { x: 0, y: 1.5 }, 0.9, 20)).toBeNull(); // reversal
    expect(predictStickTip({ x: 0.5, y: 0.5 }, { x: 0, y: 1.5 }, { x: 0, y: 1.5 }, 0.2, 20)).toBeNull(); // low conf
  });
});

describe('Checkpoint 7.1 — Surface Drums Microphone Onset & Fusion', () => {
  it('detects sharp tap transients while suppressing background noise, continuous hum, decay, and speaker leakage', () => {
    const det = new OnsetDetector();
    const quiet = new Float32Array(128).fill(0.004);
    for (let i = 0; i < 10; i++) expect(det.processBlock(quiet, i * 3)).toBeNull();

    // Sharp percussive tap (high crest factor + sharp RMS jump)
    const tap = new Float32Array(128);
    tap[0] = 0.42;
    tap[1] = -0.35;
    tap[2] = 0.22;
    const hit = det.processBlock(tap, 50);
    expect(hit).not.toBeNull();
    expect(hit!.strength).toBeGreaterThan(0.15);

    // Acoustic decay tail inside refractory window -> 0 extra hits
    expect(det.processBlock(tap, 70)).toBeNull();

    // Speaker leakage suppression window -> 0 hits
    det.notifyPlaybackSpike(150, 50);
    expect(det.processBlock(tap, 175)).toBeNull();

    // Continuous constant hum (low crest factor, no attack jump) -> 0 hits
    const det2 = new OnsetDetector();
    const hum = new Float32Array(128).fill(0.06);
    let humHits = 0;
    for (let i = 0; i < 20; i++) {
      if (det2.processBlock(hum, i * 10)) humHits += 1;
    }
    expect(humHits).toBe(0);
  });

  it('fuses microphone onset with nearest confident stick trajectory and rejects unmatched noise', () => {
    const pads = createDrumLayoutPreset('starter');
    const snare = pads.find((p) => p.id === 'snare')!;
    const onset = { timestampMs: 120, strength: 0.72, rms: 0.14, peak: 0.38, ratio: 5.0, crest: 2.7 };

    const matchingStick = makeStick('right', snare.center.x, snare.center.y, 102, {
      velocity: { x: 0, y: 1.2 },
      trajectory: [
        { x: snare.center.x, y: snare.center.y - 0.08, timestamp: 70 },
        { x: snare.center.x, y: snare.center.y, timestamp: 102 },
      ],
    });
    const res = fuseOnsetWithSticks(onset, [matchingStick], pads, { calibrationOffsetMs: 18 });
    expect(res.accepted).toBe(true);
    expect(res.pad?.id).toBe('snare');

    // No stick near any drum -> safe rejection
    const farStick = makeStick('left', 0.05, 0.1, 102);
    const rejected = fuseOnsetWithSticks(onset, [farStick], pads, { calibrationOffsetMs: 18 });
    expect(rejected.accepted).toBe(false);
  });
});

describe('Checkpoint 7.1 — Bounded Telemetry & Percentiles', () => {
  it('computes bounded RingBuffer percentiles and LatencyTracker snapshot', () => {
    const rb = new RingBuffer<number>(3);
    rb.push(1);
    rb.push(2);
    rb.push(3);
    rb.push(4);
    expect(rb.toArray()).toEqual([2, 3, 4]);
    expect(computePercentile([10, 20, 30, 40, 50], 50)).toBe(30);
    expect(computePercentile([10, 20, 30, 40, 50], 95)).toBe(50);

    const lt = new LatencyTracker();
    lt.recordFrame({
      frameId: lt.allocateFrameId(),
      frameAvailMs: 100,
      procStartMs: 101,
      procDoneMs: 105,
      rawTipMs: 105,
      filterDoneMs: 105.2,
      strikeClassMs: 105.4,
      dispatchMs: 105.5,
      audioSchedMs: 105.6,
      renderMs: null,
    });
    const snap = lt.getSnapshot({ baseLatencyMs: 5.3, outputLatencyMs: 10.6, sampleRate: 48000 });
    expect(snap.processingMs.p50).toBeCloseTo(4, 2);
    expect(snap.audioBaseLatencyMs).toBeCloseTo(5.3, 2);
    expect(snap.audioSampleRate).toBe(48000);
  });
});
