import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

interface MockHarmoniumProcessor {
  port: {
    onmessage: ((event: { data: Record<string, unknown> }) => void) | null;
    postMessage: (msg: Record<string, unknown>) => void;
  };
  process: (_inputs: unknown[], outputs: Float32Array[][]) => boolean;
}

function loadHarmoniumProcessor(sampleRate = 48000): MockHarmoniumProcessor {
  let ProcessorClass: (new () => MockHarmoniumProcessor) | null = null;
  const scriptPath = path.resolve(
    import.meta.dirname,
    '../../public/worklets/harmonium-reed-processor.js',
  );
  const code = fs.readFileSync(scriptPath, 'utf8');
  const sandbox = {
    sampleRate,
    Float32Array,
    Math,
    Number,
    AudioWorkletProcessor: class {
      port = { onmessage: null, postMessage: () => undefined };
    },
    registerProcessor: (_name: string, cls: new () => MockHarmoniumProcessor) => {
      ProcessorClass = cls;
    },
  };
  vm.runInNewContext(code, sandbox);
  if (!ProcessorClass) throw new Error('Harmonium processor failed to register');
  return new (ProcessorClass as new () => MockHarmoniumProcessor)();
}

describe('HarmoniumReedProcessor (AudioWorklet)', () => {
  it('outputs silence at zero pressure even when keys are held, then sounds when pressure rises', () => {
    const proc = loadHarmoniumProcessor(48000);
    const outL = new Float32Array(128);
    const outR = new Float32Array(128);

    proc.port.onmessage?.({ data: { type: 'note-on', note: 60 } });
    proc.port.onmessage?.({ data: { type: 'pressure', value: 0 } });
    for (let b = 0; b < 20; b++) {
      proc.process([], [[outL, outR]]);
    }
    const silentPeak = Math.max(...Array.from(outL, (v) => Math.abs(v)));
    expect(silentPeak).toBeLessThan(0.001);

    // Raise pressure while note remains held -> warm sustained reed sound appears
    proc.port.onmessage?.({ data: { type: 'pressure', value: 0.85 } });
    let peak = 0;
    for (let b = 0; b < 80; b++) {
      proc.process([], [[outL, outR]]);
      for (let i = 0; i < 128; i++) {
        const s = outL[i]!;
        expect(Number.isFinite(s)).toBe(true);
        expect(Math.abs(s)).toBeLessThanOrEqual(1);
        if (Math.abs(s) > peak) peak = Math.abs(s);
      }
    }
    expect(peak).toBeGreaterThan(0.08);
  });

  it('produces silence when all registers are disabled and supports drone + panic cleanly', () => {
    const proc = loadHarmoniumProcessor(48000);
    const outL = new Float32Array(128);
    const outR = new Float32Array(128);

    proc.port.onmessage?.({ data: { type: 'pressure', value: 0.8 } });
    proc.port.onmessage?.({
      data: {
        type: 'config',
        registers: {
          bass: { enabled: false, volume: 0.7 },
          male: { enabled: false, volume: 0.9 },
          female: { enabled: false, volume: 0.5 },
        },
      },
    });
    proc.port.onmessage?.({ data: { type: 'note-on', note: 64 } });
    for (let b = 0; b < 40; b++) proc.process([], [[outL, outR]]);
    expect(Math.max(...Array.from(outL, (v) => Math.abs(v)))).toBeLessThan(0.001);

    // Enable drone Sa -> audible sustained tone
    proc.port.onmessage?.({ data: { type: 'drone', name: 'Sa', enabled: true, volume: 0.6, note: 48 } });
    let dronePeak = 0;
    for (let b = 0; b < 120; b++) {
      proc.process([], [[outL, outR]]);
      for (let i = 0; i < 128; i++) dronePeak = Math.max(dronePeak, Math.abs(outL[i]!));
    }
    expect(dronePeak).toBeGreaterThan(0.03);

    // Panic fades out cleanly
    proc.port.onmessage?.({ data: { type: 'panic' } });
    for (let b = 0; b < 200; b++) proc.process([], [[outL, outR]]);
    expect(Math.max(...Array.from(outL, (v) => Math.abs(v)))).toBeLessThan(0.002);
  });
});
