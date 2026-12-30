import { DEFAULT_AUDIO_CONFIG } from '@/config/defaults';
import { detectPitchAutocorrelation } from '@/engines/audio/pitchDetector';
import { StrumScheduler } from '@/engines/audio/StrumScheduler';
import type { AudioEngineMode, AudioRuntimeState, AudioStatus, PluckEvent } from '@/types';
import { clamp } from '@/utils/math';

export interface AudioDiagnostics {
  state: AudioRuntimeState;
  mode: AudioEngineMode;
  sampleRate: number | null;
  baseLatencyMs: number | null;
  outputLatencyMs: number | null;
  activeVoices: number;
  maxVoices: number;
  scheduledEvents: number;
  lastSchedulingDelayMs: number;
}

const WORKLET_PATH = '/worklets/karplus-strong-processor.js';
const WORKLET_NAME = 'karplus-strong-processor';

function synthesizeFallbackBuffer(
  ctx: AudioContext,
  frequencyHz: number,
  velocity: number,
  position: number,
  sustain: number,
  gain: number,
): AudioBuffer {
  const sr = ctx.sampleRate;
  const durationSec = 2.6;
  const totalSamples = Math.floor(sr * durationSec);
  const buffer = ctx.createBuffer(1, totalSamples, sr);
  const data = buffer.getChannelData(0);

  const period = Math.max(8, Math.floor(sr / Math.max(30, frequencyHz) - 0.5));
  const delay = new Float32Array(period);
  const pickOffset = Math.max(1, Math.min(period - 1, Math.floor(period * position)));
  const edgeProximity = Math.abs(position - 0.5) * 2;
  let prev = 0;

  for (let i = 0; i < period; i++) {
    const noise = Math.random() * 2 - 1;
    prev = prev + Math.min(0.95, 0.22 + 0.56 * velocity + 0.16 * edgeProximity) * (noise - prev);
    delay[i] = prev * Math.sin((Math.PI * i) / period) * velocity * 0.58 * gain;
  }
  for (let i = period - 1; i >= pickOffset; i--) {
    delay[i] = (delay[i] ?? 0) - 0.42 * (delay[i - pickOffset] ?? 0);
  }

  let idx = 0;
  let last = 0;
  const b = Math.min(0.92, 0.24 + 0.44 * velocity + 0.2 * edgeProximity);
  for (let i = 0; i < totalSamples; i++) {
    const cur = delay[idx] ?? 0;
    const next = (b * cur + (1 - b) * last) * sustain;
    last = cur;
    delay[idx] = next;
    idx = (idx + 1) % period;
    const fadeOut = i > totalSamples - sr * 0.15 ? (totalSamples - i) / (sr * 0.15) : 1;
    data[i] = Math.tanh(cur * fadeOut * 0.85);
  }

  return buffer;
}

/**
 * Polyphonic native Web Audio Karplus-Strong synthesis engine with temporal strum scheduling.
 * Supports up to 20 simultaneous string voices, compressor protection, per-string mute,
 * clean instrument-switch fade-out, and AudioBuffer fallback.
 */
export class KarplusStrongAudioEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private timeDomainBuffer = new Float32Array(2048);
  private workletNode: AudioWorkletNode | null = null;
  private mode: AudioEngineMode = 'none';
  private status: AudioStatus = 'idle';
  private initPromise: Promise<AudioStatus> | null = null;

  private readonly scheduler = new StrumScheduler();
  private readonly mutedStrings = new Set<string>();
  private readonly fallbackSources = new Set<AudioBufferSourceNode>();

  private volume = 0.8;
  private muted = false;
  private sustain: number = DEFAULT_AUDIO_CONFIG.defaultSustain;
  private activeVoices = 0;
  private lastError: string | null = null;

  getStatus(): AudioStatus {
    return this.status;
  }

  getMode(): AudioEngineMode {
    return this.mode;
  }

  getError(): string | null {
    return this.lastError;
  }

  async initialize(): Promise<AudioStatus> {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        try {
          await this.ctx.resume();
        } catch {
          this.status = 'suspended';
          return this.status;
        }
      }
      this.status = this.ctx.state === 'running' ? 'ready' : 'suspended';
      return this.status;
    }

    if (this.initPromise) {
      return this.initPromise;
    }

    this.status = 'initializing';
    this.initPromise = (async () => {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) {
          throw new Error('Web Audio API is not supported in this browser.');
        }

        const ctx = new AudioCtx({ latencyHint: 'interactive' });
        this.ctx = ctx;
        ctx.addEventListener('statechange', this.handleStateChange);

        // Gentle compressor controls peaks during full 16-string harp sweeps.
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -10;
        compressor.knee.value = 18;
        compressor.ratio.value = 4;
        compressor.attack.value = 0.004;
        compressor.release.value = 0.14;
        this.compressor = compressor;

        const gain = ctx.createGain();
        gain.gain.value = this.muted ? 0 : this.volume;

        const analyser = ctx.createAnalyser();
        analyser.fftSize = 2048;
        analyser.smoothingTimeConstant = 0;
        this.timeDomainBuffer = new Float32Array(analyser.fftSize);

        compressor.connect(gain);
        gain.connect(analyser);
        analyser.connect(ctx.destination);
        this.masterGain = gain;
        this.analyser = analyser;

        if (ctx.state === 'suspended') {
          await ctx.resume().catch(() => undefined);
        }

        if (ctx.audioWorklet) {
          try {
            await ctx.audioWorklet.addModule(WORKLET_PATH);
            const node = new AudioWorkletNode(ctx, WORKLET_NAME, {
              numberOfInputs: 0,
              numberOfOutputs: 1,
              outputChannelCount: [2],
            });
            node.port.onmessage = (e: MessageEvent<{ type?: string; active?: number }>) => {
              if (e.data?.type === 'voices' && typeof e.data.active === 'number') {
                this.activeVoices = e.data.active;
              }
            };
            node.connect(compressor);
            this.workletNode = node;
            this.mode = 'worklet-karplus-strong';
          } catch (workletErr) {
            console.warn(
              '[AirStrings Audio] AudioWorklet failed, using procedural buffer fallback:',
              workletErr,
            );
            this.mode = 'buffer-fallback';
          }
        } else {
          this.mode = 'buffer-fallback';
        }

        this.status = ctx.state === 'running' ? 'ready' : 'suspended';
        this.lastError = null;
        return this.status;
      } catch (err) {
        this.status = 'error';
        this.mode = 'none';
        this.lastError = err instanceof Error ? err.message : 'Failed to initialize audio engine.';
        return this.status;
      } finally {
        this.initPromise = null;
      }
    })();

    return this.initPromise;
  }

  private handleStateChange = (): void => {
    if (!this.ctx) return;
    if (this.ctx.state === 'running') {
      this.status = 'ready';
    } else if (this.ctx.state === 'suspended') {
      this.status = 'suspended';
    }
  };

  setStringMuted(stringId: string, muted: boolean): void {
    if (muted) {
      this.mutedStrings.add(stringId);
    } else {
      this.mutedStrings.delete(stringId);
    }
  }

  pluck(event: PluckEvent): void {
    this.pluckBatch([event]);
  }

  /**
   * Schedules a chronologically ordered batch of PluckEvents using StrumScheduler
   * and Web Audio timing (sample-accurate delaySamples in AudioWorklet).
   */
  pluckBatch(events: readonly PluckEvent[]): void {
    if (!this.ctx || !this.compressor || events.length === 0) return;

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }

    const playable = events.filter((e) => !this.mutedStrings.has(e.stringId));
    if (playable.length === 0) return;

    const scheduled = this.scheduler.scheduleBatch(playable, this.ctx.currentTime);
    const sr = this.ctx.sampleRate;

    for (let i = 0; i < scheduled.length; i++) {
      const item = scheduled[i]!;
      const ev = item.event;
      ev.scheduledDelayMs = item.delayMs;

      if (this.mode === 'worklet-karplus-strong' && this.workletNode) {
        const delaySamples = Math.max(0, Math.round((item.delayMs / 1000) * sr));
        this.workletNode.port.postMessage({
          type: 'pluck',
          frequencyHz: ev.frequencyHz,
          velocity: ev.velocity,
          position: ev.position,
          sustain: this.sustain,
          gain: ev.gain,
          delaySamples,
        });
      } else if (this.mode === 'buffer-fallback') {
        // Bound fallback simultaneous sources to MAX_VOICES.
        if (this.fallbackSources.size >= DEFAULT_AUDIO_CONFIG.maxVoices) {
          const oldest = this.fallbackSources.values().next().value;
          if (oldest) {
            try {
              oldest.stop();
            } catch {
              // Ignore already stopped source.
            }
            this.fallbackSources.delete(oldest);
          }
        }
        const buf = synthesizeFallbackBuffer(
          this.ctx,
          ev.frequencyHz,
          ev.velocity,
          ev.position,
          this.sustain,
          ev.gain,
        );
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.connect(this.compressor);
        src.onended = () => {
          this.fallbackSources.delete(src);
          this.activeVoices = this.fallbackSources.size;
        };
        this.fallbackSources.add(src);
        this.activeVoices = this.fallbackSources.size;
        src.start(item.audioTimeSec);
      }
    }
  }

  setVolume(value: number): void {
    this.volume = clamp(value, 0, 1);
    this.applyGain();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyGain();
  }

  setSustain(value: number): void {
    this.sustain = clamp(value, 0.955, 0.9992);
  }

  private applyGain(): void {
    if (!this.ctx || !this.masterGain) return;
    const target = this.muted ? 0 : this.volume;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(target, now, 0.012);
  }

  /** Smoothly fades out all active voices and clears scheduled timing state. */
  silence(): void {
    this.scheduler.reset();
    if (this.workletNode) {
      this.workletNode.port.postMessage({ type: 'stop' });
    }
    for (const src of this.fallbackSources) {
      try {
        src.stop();
      } catch {
        // Ignore already stopped source.
      }
    }
    this.fallbackSources.clear();
    this.activeVoices = 0;
  }

  /** Safe cleanup hook when switching instruments while preserving user volume & mute. */
  prepareInstrumentSwitch(): void {
    this.silence();
    this.mutedStrings.clear();
  }

  /**
   * Measures the live dominant output frequency (Hz) and RMS level from the Web Audio
   * AnalyserNode using autocorrelation. Zero allocations per call.
   */
  getLiveFrequency(): { frequencyHz: number | null; rms: number } {
    if (!this.ctx || !this.analyser || this.ctx.state !== 'running') {
      return { frequencyHz: null, rms: 0 };
    }
    this.analyser.getFloatTimeDomainData(this.timeDomainBuffer);
    return detectPitchAutocorrelation(this.timeDomainBuffer, this.ctx.sampleRate);
  }

  getDiagnostics(): AudioDiagnostics {
    const stats = this.scheduler.stats;
    if (!this.ctx) {
      return {
        state: 'uninitialized',
        mode: this.mode,
        sampleRate: null,
        baseLatencyMs: null,
        outputLatencyMs: null,
        activeVoices: 0,
        maxVoices: DEFAULT_AUDIO_CONFIG.maxVoices,
        scheduledEvents: stats.totalScheduled,
        lastSchedulingDelayMs: stats.lastDelayMs,
      };
    }

    const baseLatency =
      typeof this.ctx.baseLatency === 'number' ? this.ctx.baseLatency * 1000 : null;
    const outLatencyRaw = (this.ctx as AudioContext & { outputLatency?: number }).outputLatency;
    const outputLatency =
      typeof outLatencyRaw === 'number' && outLatencyRaw > 0 ? outLatencyRaw * 1000 : null;

    return {
      state: this.ctx.state,
      mode: this.mode,
      sampleRate: this.ctx.sampleRate,
      baseLatencyMs: baseLatency,
      outputLatencyMs: outputLatency,
      activeVoices: this.activeVoices,
      maxVoices: DEFAULT_AUDIO_CONFIG.maxVoices,
      scheduledEvents: stats.totalScheduled,
      lastSchedulingDelayMs: stats.lastDelayMs,
    };
  }

  dispose(): void {
    this.silence();
    if (this.workletNode) {
      this.workletNode.port.onmessage = null;
      this.workletNode.disconnect();
      this.workletNode = null;
    }
    if (this.compressor) {
      this.compressor.disconnect();
      this.compressor = null;
    }
    if (this.analyser) {
      this.analyser.disconnect();
      this.analyser = null;
    }
    if (this.masterGain) {
      this.masterGain.disconnect();
      this.masterGain = null;
    }
    if (this.ctx) {
      this.ctx.removeEventListener('statechange', this.handleStateChange);
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
    this.mode = 'none';
    this.status = 'idle';
    this.activeVoices = 0;
  }
}
