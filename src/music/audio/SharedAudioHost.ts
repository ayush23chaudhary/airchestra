/**
 * Shared singleton Web Audio host for Checkpoint 6 instruments
 * (Piano, Drum Kit, Tabla, Kalimba, Xylophone, Ukulele).
 *
 * Guarantees ONE AudioContext across all instruments with:
 * - DynamicsCompressorNode peak limiter preventing clipping during dense chords/rolls
 * - Master GainNode with click-free ramping
 * - Shared white-noise AudioBuffer (allocated once, reused by drums/tabla/mallet transients)
 * - AnalyserNode for live frequency/energy telemetry
 * - Scoped `createInstrumentBus()` so each instrument disposes cleanly on unmount
 */

import { clamp } from '@/utils/math';

export interface InstrumentAudioBus {
  ctx: AudioContext;
  output: GainNode;
  noiseBuffer: AudioBuffer;
  setVolume(vol: number): void;
  dispose(): void;
}

class SharedAudioHostImpl {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private masterVolume = 0.8;
  private muted = false;
  private readonly activeBuses = new Set<GainNode>();
  private readonly panicListeners = new Set<() => void>();

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 1.5;
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;

      const ctx = new AudioCtx({ latencyHint: 'interactive' });
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -10;
      compressor.knee.value = 14;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.12;

      const masterGain = ctx.createGain();
      masterGain.gain.value = this.muted ? 0 : this.masterVolume;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0;

      compressor.connect(masterGain);
      masterGain.connect(analyser);
      analyser.connect(ctx.destination);

      this.ctx = ctx;
      this.compressor = compressor;
      this.masterGain = masterGain;
      this.analyser = analyser;
      this.noiseBuffer = this.createNoiseBuffer(ctx);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  /**
   * Zero-lookahead live percussion bus bypassing DynamicsCompressorNode's ~6ms Web Audio
   * lookahead. Uses a gentle soft-clipping WaveShaperNode peak guard for clip-free hits.
   */
  createLivePercussionBus(initialVolume = 0.9): InstrumentAudioBus | null {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return null;

    const bus = ctx.createGain();
    bus.gain.value = clamp(initialVolume, 0, 1.5);

    const clipper = ctx.createWaveShaper();
    const n = 512;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / (n - 1) - 1;
      curve[i] = Math.tanh(x * 1.15) / Math.tanh(1.15);
    }
    clipper.curve = curve;
    clipper.oversample = 'none';

    bus.connect(clipper);
    clipper.connect(this.masterGain);
    this.activeBuses.add(bus);

    return {
      ctx,
      output: bus,
      noiseBuffer: this.noiseBuffer,
      setVolume: (vol: number) => {
        const now = ctx.currentTime;
        bus.gain.cancelScheduledValues(now);
        bus.gain.setTargetAtTime(clamp(vol, 0, 1.5), now, 0.015);
      },
      dispose: () => {
        this.activeBuses.delete(bus);
        try {
          bus.disconnect();
          clipper.disconnect();
        } catch {
          // ignore already disconnected
        }
      },
    };
  }

  getLatencyInfo(): {
    baseLatencyMs: number | null;
    outputLatencyMs: number | null;
    sampleRate: number | null;
    state: string;
  } {
    const ctx = this.ctx;
    if (!ctx) {
      return { baseLatencyMs: null, outputLatencyMs: null, sampleRate: null, state: 'idle' };
    }
    const rawBase = (ctx as AudioContext & { baseLatency?: number }).baseLatency;
    const rawOut = (ctx as AudioContext & { outputLatency?: number }).outputLatency;
    return {
      baseLatencyMs: typeof rawBase === 'number' && Number.isFinite(rawBase) ? rawBase * 1000 : null,
      outputLatencyMs: typeof rawOut === 'number' && Number.isFinite(rawOut) ? rawOut * 1000 : null,
      sampleRate: ctx.sampleRate,
      state: ctx.state,
    };
  }

  createInstrumentBus(initialVolume = 0.85): InstrumentAudioBus | null {
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor || !this.noiseBuffer) return null;

    const bus = ctx.createGain();
    bus.gain.value = clamp(initialVolume, 0, 1.5);
    bus.connect(this.compressor);
    this.activeBuses.add(bus);

    return {
      ctx,
      output: bus,
      noiseBuffer: this.noiseBuffer,
      setVolume: (vol: number) => {
        const now = ctx.currentTime;
        bus.gain.cancelScheduledValues(now);
        bus.gain.setTargetAtTime(clamp(vol, 0, 1.5), now, 0.015);
      },
      dispose: () => {
        this.activeBuses.delete(bus);
        try {
          bus.disconnect();
        } catch {
          // ignore already disconnected
        }
      },
    };
  }

  setMasterVolume(vol: number): void {
    this.masterVolume = clamp(vol, 0, 1);
    this.applyMasterGain();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyMasterGain();
  }

  private applyMasterGain(): void {
    if (!this.ctx || !this.masterGain) return;
    const target = this.muted ? 0 : this.masterVolume;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(target, now, 0.012);
  }

  onPanic(listener: () => void): () => void {
    this.panicListeners.add(listener);
    return () => this.panicListeners.delete(listener);
  }

  panic(): void {
    for (const fn of this.panicListeners) {
      fn();
    }
  }

  getState(): string {
    return this.ctx?.state ?? 'idle';
  }

  getAnalyser(): AnalyserNode | null {
    return this.analyser;
  }

  getSampleRate(): number | null {
    return this.ctx?.sampleRate ?? null;
  }
}

export const SharedAudioHost = new SharedAudioHostImpl();
