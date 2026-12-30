import { detectPitchAutocorrelation } from '@/engines/audio/pitchDetector';
import { computeDroneMidiNote } from '@/instruments/harmonium/tuning/sargam';
import type {
  DroneConfiguration,
  DroneName,
  RegisterConfiguration,
} from '@/instruments/harmonium/types';
import { clamp } from '@/utils/math';

const WORKLET_PATH = '/worklets/harmonium-reed-processor.js';
const WORKLET_NAME = 'harmonium-reed-processor';

/**
 * Dedicated Web Audio free-reed harmonium synthesizer engine.
 * Separate from Karplus-Strong plucked-string synthesis.
 * Uses AudioWorkletNode -> DynamicsCompressorNode -> masterGain -> AnalyserNode -> destination.
 */
export class HarmoniumAudioEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private timeBuffer = new Float32Array(2048);

  private volume = 0.78;
  private muted = false;
  private activeVoices = 0;
  private status: 'idle' | 'initializing' | 'ready' | 'suspended' | 'error' = 'idle';
  private initPromise: Promise<boolean> | null = null;
  private error: string | null = null;

  getStatus(): string {
    return this.status;
  }

  getError(): string | null {
    return this.error;
  }

  getActiveVoices(): number {
    return this.activeVoices;
  }

  async initialize(): Promise<boolean> {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        await this.ctx.resume().catch(() => undefined);
      }
      this.status = this.ctx.state === 'running' ? 'ready' : 'suspended';
      return this.status === 'ready';
    }
    if (this.initPromise) return this.initPromise;

    this.status = 'initializing';
    this.initPromise = (async () => {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) throw new Error('Web Audio API is not supported.');

        const ctx = new AudioCtx({ latencyHint: 'interactive' });
        this.ctx = ctx;

        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -12;
        compressor.knee.value = 16;
        compressor.ratio.value = 3.5;
        compressor.attack.value = 0.008;
        compressor.release.value = 0.16;
        this.compressor = compressor;

        const gain = ctx.createGain();
        gain.gain.value = this.muted ? 0 : this.volume;
        this.masterGain = gain;

        const analyser = ctx.createAnalyser();
        analyser.fftSize = 2048;
        analyser.smoothingTimeConstant = 0;
        this.timeBuffer = new Float32Array(analyser.fftSize);
        this.analyser = analyser;

        compressor.connect(gain);
        gain.connect(analyser);
        analyser.connect(ctx.destination);

        if (ctx.state === 'suspended') {
          await ctx.resume().catch(() => undefined);
        }

        await ctx.audioWorklet.addModule(WORKLET_PATH);
        const node = new AudioWorkletNode(ctx, WORKLET_NAME, {
          numberOfInputs: 0,
          numberOfOutputs: 1,
          outputChannelCount: [2],
        });
        node.port.onmessage = (ev: MessageEvent<{ type?: string; active?: number }>) => {
          if (ev.data?.type === 'voices' && typeof ev.data.active === 'number') {
            this.activeVoices = ev.data.active;
          }
        };
        node.connect(compressor);
        this.workletNode = node;

        this.status = ctx.state === 'running' ? 'ready' : 'suspended';
        this.error = null;
        return true;
      } catch (err) {
        this.status = 'error';
        this.error = err instanceof Error ? err.message : 'Harmonium audio initialization failed.';
        return false;
      } finally {
        this.initPromise = null;
      }
    })();

    return this.initPromise;
  }

  noteOn(note: number): void {
    this.workletNode?.port.postMessage({ type: 'note-on', note });
  }

  noteOff(note: number): void {
    this.workletNode?.port.postMessage({ type: 'note-off', note });
  }

  setPressure(value: number): void {
    this.workletNode?.port.postMessage({
      type: 'pressure',
      value: clamp(value, 0, 1),
    });
  }

  applyConfig(cfg: {
    attackSec: number;
    releaseSec: number;
    referenceFreq: number;
    couplerEnabled: boolean;
    couplerDirection: 'up' | 'down';
    registers: RegisterConfiguration;
  }): void {
    this.workletNode?.port.postMessage({ type: 'config', ...cfg });
  }

  syncDrones(drones: DroneConfiguration, tonicMidi: number): void {
    if (!this.workletNode) return;
    for (const name of ['Sa', 'Pa', 'Ma', 'Ni'] as DroneName[]) {
      const setting = drones[name];
      this.workletNode.port.postMessage({
        type: 'drone',
        name,
        enabled: setting.enabled,
        volume: setting.volume,
        note: computeDroneMidiNote(name, tonicMidi),
      });
    }
  }

  setVolume(volume: number): void {
    this.volume = clamp(volume, 0, 1);
    this.applyGain();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyGain();
  }

  private applyGain(): void {
    if (!this.ctx || !this.masterGain) return;
    const target = this.muted ? 0 : this.volume;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(target, now, 0.015);
  }

  panic(): void {
    this.workletNode?.port.postMessage({ type: 'panic' });
  }

  getLiveFrequency(): { frequencyHz: number | null; rms: number } {
    if (!this.ctx || !this.analyser || this.ctx.state !== 'running') {
      return { frequencyHz: null, rms: 0 };
    }
    this.analyser.getFloatTimeDomainData(this.timeBuffer);
    return detectPitchAutocorrelation(this.timeBuffer, this.ctx.sampleRate, {
      minFreqHz: 60,
      maxFreqHz: 1800,
      rmsThreshold: 0.006,
    });
  }

  getDiagnostics(): {
    state: string;
    sampleRate: number | null;
    outputLatencyMs: number | null;
  } {
    if (!this.ctx) {
      return { state: 'uninitialized', sampleRate: null, outputLatencyMs: null };
    }
    const rawOut = (this.ctx as AudioContext & { outputLatency?: number }).outputLatency;
    return {
      state: this.ctx.state,
      sampleRate: this.ctx.sampleRate,
      outputLatencyMs: typeof rawOut === 'number' && rawOut > 0 ? rawOut * 1000 : null,
    };
  }

  dispose(): void {
    this.panic();
    if (this.workletNode) {
      this.workletNode.port.onmessage = null;
      this.workletNode.disconnect();
      this.workletNode = null;
    }
    this.compressor?.disconnect();
    this.masterGain?.disconnect();
    this.analyser?.disconnect();
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
    this.compressor = null;
    this.masterGain = null;
    this.analyser = null;
    this.status = 'idle';
    this.activeVoices = 0;
  }
}
