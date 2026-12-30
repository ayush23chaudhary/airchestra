import { performance } from 'node:perf_hooks';
import { StringInteractionEngine } from '../src/engines/interaction/StringInteractionEngine.ts';
import {
  createSingleStringInstrument,
  createVirtualHarpInstrument,
} from '../src/instruments/InstrumentModel.ts';
import { generateReplayTrajectory, type ReplayScenarioId } from '../src/testing/replay.ts';

const STRING_COUNTS = [1, 4, 6, 8, 12, 16] as const;
const FPS_RATES = [15, 24, 30, 60, 120] as const;
const SWEEP_SCENARIOS: ReplayScenarioId[] = [
  'slow-ltr-sweep',
  'fast-ltr-sweep',
  'fast-rtl-sweep',
  'diagonal-sweep',
  'rapid-strum',
];

interface BenchmarkRow {
  stringCount: number;
  fps: number;
  scenario: ReplayScenarioId;
  expectedPlucks: number;
  actualPlucks: number;
  missingEvents: number;
  duplicateEvents: number;
  orderOk: boolean;
  invalidTimestamps: number;
  durationMs: number;
}

const rows: BenchmarkRow[] = [];

for (const count of STRING_COUNTS) {
  const instrument =
    count === 1
      ? createSingleStringInstrument()
      : createVirtualHarpInstrument({ stringCount: count });

  const expectedIdsAsc = instrument.strings.map((s) => s.id);
  const expectedIdsDesc = [...expectedIdsAsc].reverse();

  for (const fps of FPS_RATES) {
    for (const scenario of SWEEP_SCENARIOS) {
      const engine = new StringInteractionEngine(instrument.strings);
      const trajectory = generateReplayTrajectory({ scenario, fps, seed: 1337 });

      const t0 = performance.now();
      const emitted = [];
      for (const pt of trajectory) {
        const batch = engine.processPoint(pt);
        for (const ev of batch) emitted.push(ev);
      }
      const durationMs = performance.now() - t0;

      const isRapid = scenario === 'rapid-strum';
      const expectedPlucks = isRapid ? count * 3 : count;
      const actualIds = emitted.map((e) => e.stringId);

      const expectedOrder = isRapid
        ? [...expectedIdsAsc, ...expectedIdsDesc, ...expectedIdsAsc]
        : scenario === 'fast-rtl-sweep'
          ? expectedIdsDesc
          : expectedIdsAsc;
      const orderOk =
        actualIds.length === expectedOrder.length &&
        actualIds.every((id, idx) => id === expectedOrder[idx]);

      let invalidTimestamps = 0;
      for (let i = 0; i < emitted.length; i++) {
        if (!Number.isFinite(emitted[i]!.timestamp)) invalidTimestamps += 1;
        if (i > 0 && emitted[i]!.timestamp < emitted[i - 1]!.timestamp) invalidTimestamps += 1;
      }

      rows.push({
        stringCount: count,
        fps,
        scenario,
        expectedPlucks,
        actualPlucks: emitted.length,
        missingEvents: Math.max(0, expectedPlucks - emitted.length),
        duplicateEvents: Math.max(0, emitted.length - expectedPlucks),
        orderOk,
        invalidTimestamps,
        durationMs: Number(durationMs.toFixed(4)),
      });
    }
  }
}

const summary = {
  timestamp: new Date().toISOString(),
  nodeVersion: process.version,
  totalScenarios: rows.length,
  passedScenarios: rows.filter(
    (r) => r.missingEvents === 0 && r.duplicateEvents === 0 && r.orderOk && r.invalidTimestamps === 0,
  ).length,
  totalMissingEvents: rows.reduce((sum, r) => sum + r.missingEvents, 0),
  totalDuplicateEvents: rows.reduce((sum, r) => sum + r.duplicateEvents, 0),
  orderFailures: rows.filter((r) => !r.orderOk).length,
  invalidTimestamps: rows.reduce((sum, r) => sum + r.invalidTimestamps, 0),
  maxScenarioDurationMs: Math.max(...rows.map((r) => r.durationMs)),
  avgScenarioDurationMs: Number(
    (rows.reduce((sum, r) => sum + r.durationMs, 0) / rows.length).toFixed(4),
  ),
  failures: rows.filter(
    (r) => r.missingEvents > 0 || r.duplicateEvents > 0 || !r.orderOk || r.invalidTimestamps > 0,
  ),
};

console.log(JSON.stringify(summary, null, 2));
if (summary.passedScenarios !== summary.totalScenarios) {
  process.exitCode = 1;
}
