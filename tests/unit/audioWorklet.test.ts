import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

interface MockProcessor {
  voices: Array<{ active: boolean; energy: number }>;
  port: {
    onmessage: ((event: { data: Record<string, unknown> }) => void) | null;
    postMessage: (msg: Record<string, unknown>) => void;
  };
  process: (_inputs: unknown[], outputs: Float32Array[][]) => boolean;
}

function loadProcessor(sampleRate = 48000): MockProcessor {
  let ProcessorClass: (new () => MockProcessor) | null = null;
  const scriptPath = path.resolve(
    import.meta.dirname,
    '../../public/worklets/karplus-strong-processor.js',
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
    registerProcessor: (_name: string, cls: new () => MockProcessor) => {
      ProcessorClass = cls;
    },
  };

  vm.runInNewContext(code, sandbox);
  if (!ProcessorClass) throw new Error('Processor did not register');
  return new (ProcessorClass as new () => MockProcessor)();
}

describe('KarplusStrongProcessor (20-voice Polyphonic AudioWorklet)', () => {
  it('supports 16 simultaneous voices with bounded max 20, finite output, and clean decay', () => {
    const proc = loadProcessor(48000);
    for (let i = 0; i < 16; i++) {
      proc.port.onmessage?.({
        data: {
          type: 'pluck',
          frequencyHz: 261.63 * Math.pow(2, i / 12),
          velocity: 0.75,
          position: 0.45,
          sustain: 0.9965,
          gain: 0.9,
          delaySamples: i * 128,
        },
      });
    }

    const outL = new Float32Array(128);
    const outR = new Float32Array(128);
    let peak = 0;
    let firstWindowSq = 0;
    let laterWindowSq = 0;

    for (let b = 0; b < 450; b++) {
      proc.process([], [[outL, outR]]);
      for (let i = 0; i < 128; i++) {
        const s = outL[i]!;
        expect(Number.isFinite(s)).toBe(true);
        expect(Math.abs(s)).toBeLessThanOrEqual(1);
        if (Math.abs(s) > peak) peak = Math.abs(s);
        if (b < 24) firstWindowSq += s * s;
        if (b >= 350 && b < 374) laterWindowSq += s * s;
      }
    }

    expect(proc.voices.length).toBe(20);
    expect(peak).toBeGreaterThan(0.15);
    expect(laterWindowSq).toBeLessThan(firstWindowSq);
  });

  it('steals gracefully when exceeding 20 simultaneous voices and fades cleanly on stop', () => {
    const proc = loadProcessor(48000);
    for (let i = 0; i < 26; i++) {
      proc.port.onmessage?.({
        data: {
          type: 'pluck',
          frequencyHz: 220 + i * 20,
          velocity: 0.6,
          position: 0.5,
          sustain: 0.996,
          gain: 0.8,
          delaySamples: 0,
        },
      });
    }
    const outL = new Float32Array(128);
    const outR = new Float32Array(128);
    proc.process([], [[outL, outR]]);
    expect(proc.voices.filter((v) => v.active).length).toBeLessThanOrEqual(20);

    // Trigger panic/stop and confirm voices fade to inactive within ~20ms.
    proc.port.onmessage?.({ data: { type: 'stop' } });
    for (let b = 0; b < 12; b++) {
      proc.process([], [[outL, outR]]);
    }
    expect(proc.voices.filter((v) => v.active).length).toBe(0);
  });
});
