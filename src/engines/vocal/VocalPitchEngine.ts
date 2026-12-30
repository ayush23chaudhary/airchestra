/**
 * Optional local microphone vocal pitch analyzer for Riyaz Studio.
 *
 * Privacy & Hardware Guarantees:
 * - Requests microphone access ONLY after explicit user action (`start()`).
 * - All DSP runs strictly locally inside the browser — zero audio is uploaded.
 * - Releases all MediaStream tracks cleanly on `stop()` and `dispose()`.
 * - Handles permission denial, missing hardware, and interruptions gracefully.
 */

import { detectPitchYin, PitchSmoother } from '@/engines/vocal/yinPitchDetector';

export type VocalMicStatus = 'idle' | 'requesting' | 'active' | 'denied' | 'unavailable' | 'error';

export interface VocalPitchSample {
  timestampMs: number;
  rawFrequencyHz: number | null;
  smoothedFrequencyHz: number | null;
  confidence: number;
  rms: number;
  voiced: boolean;
}

export class VocalPitchEngine {
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private buffer = new Float32Array(2048);
  private smoother = new PitchSmoother(5);
  private rafId: number | null = null;
  private status: VocalMicStatus = 'idle';
  private error: string | null = null;
  private readonly listeners = new Set<(sample: VocalPitchSample) => void>();
  private readonly statusListeners = new Set<(status: VocalMicStatus, err: string | null) => void>();
  private lastPushMs = 0;

  getStatus(): VocalMicStatus {
    return this.status;
  }

  getError(): string | null {
    return this.error;
  }

  onSample(listener: (sample: VocalPitchSample) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  onStatus(listener: (status: VocalMicStatus, err: string | null) => void): () => void {
    this.statusListeners.add(listener);
    listener(this.status, this.error);
    return () => this.statusListeners.delete(listener);
  }

  private setStatus(status: VocalMicStatus, error: string | null = null): void {
    this.status = status;
    this.error = error;
    for (const fn of this.statusListeners) fn(status, error);
  }

  async start(): Promise<boolean> {
    if (this.status === 'active') return true;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.setStatus(
        'unavailable',
        'Microphone access is not supported in this browser environment.',
      );
      return false;
    }

    this.setStatus('requesting', null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
        video: false,
      });

      this.stream = stream;
      const track = stream.getAudioTracks()[0];
      if (track) {
        track.addEventListener('ended', this.handleTrackEnded);
      }

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx({ latencyHint: 'interactive' });
      this.ctx = ctx;

      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0;
      source.connect(analyser);

      this.source = source;
      this.analyser = analyser;
      this.buffer = new Float32Array(analyser.fftSize);
      this.smoother.reset();

      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => undefined);
      }

      this.setStatus('active', null);
      this.startLoop();
      return true;
    } catch (err) {
      this.stop();
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        this.setStatus(
          'denied',
          'Microphone permission was denied. You can still practice without live vocal feedback.',
        );
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        this.setStatus('unavailable', 'No microphone device was found.');
      } else {
        this.setStatus(
          'error',
          err instanceof Error ? err.message : 'Unable to start microphone input.',
        );
      }
      return false;
    }
  }

  private handleTrackEnded = (): void => {
    this.stop();
    this.setStatus('idle', 'Microphone stream ended.');
  };

  private startLoop(): void {
    if (this.rafId !== null) return;
    const tick = (nowMs: number) => {
      if (!this.analyser || !this.ctx || this.status !== 'active') return;
      if (nowMs - this.lastPushMs >= 33) {
        this.lastPushMs = nowMs;
        this.analyser.getFloatTimeDomainData(this.buffer);
        const res = detectPitchYin(this.buffer, this.ctx.sampleRate);
        const smoothed = this.smoother.push(res.frequencyHz);
        const sample: VocalPitchSample = {
          timestampMs: nowMs,
          rawFrequencyHz: res.frequencyHz,
          smoothedFrequencyHz: smoothed,
          confidence: res.confidence,
          rms: res.rms,
          voiced: res.voiced,
        };
        for (const fn of this.listeners) fn(sample);
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.source?.disconnect();
    this.source = null;
    this.analyser?.disconnect();
    this.analyser = null;
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.removeEventListener('ended', this.handleTrackEnded);
        track.stop();
      }
      this.stream = null;
    }
    this.smoother.reset();
    if (this.status === 'active' || this.status === 'requesting') {
      this.setStatus('idle', null);
    }
  }

  dispose(): void {
    this.stop();
    this.listeners.clear();
    this.statusListeners.clear();
  }
}
