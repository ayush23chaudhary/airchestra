/**
 * Microphone acquisition & AudioWorklet transient onset wrapper for Surface Drums.
 * Strictly local processing — never records, stores, or monitors mic audio to speakers.
 */

import type { OnsetEvent } from '@/instruments/drums/air/onsetDetector';
import { clamp } from '@/utils/math';

export interface MicSettingsReport {
  echoCancellation: boolean | undefined;
  autoGainControl: boolean | undefined;
  noiseSuppression: boolean | undefined;
  sampleRate: number | undefined;
}

export class MicOnsetEngine {
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private node: AudioWorkletNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private listeners = new Set<(ev: OnsetEvent) => void>();
  private status: 'idle' | 'active' | 'denied' | 'error' = 'idle';
  private error: string | null = null;
  private appliedSettings: MicSettingsReport | null = null;
  private suppressUntilMs = 0;

  onOnset(cb: (ev: OnsetEvent) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  getStatus() {
    return { status: this.status, error: this.error, settings: this.appliedSettings };
  }

  notifyPlaybackSpike(windowMs = 45): void {
    this.suppressUntilMs = Math.max(this.suppressUntilMs, performance.now() + windowMs);
  }

  async start(): Promise<boolean> {
    if (!navigator.mediaDevices?.getUserMedia) {
      this.status = 'error';
      this.error = 'Microphone API unavailable in this browser/context.';
      return false;
    }
    this.stop();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          autoGainControl: false,
          noiseSuppression: false,
        },
        video: false,
      });
      this.stream = stream;
      const track = stream.getAudioTracks()[0];
      const s = track?.getSettings?.() ?? {};
      this.appliedSettings = {
        echoCancellation: s.echoCancellation,
        autoGainControl: s.autoGainControl,
        noiseSuppression: s.noiseSuppression,
        sampleRate: s.sampleRate,
      };

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx({ latencyHint: 'interactive' });
      this.ctx = ctx;
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => undefined);
      }

      if (ctx.audioWorklet) {
        await ctx.audioWorklet.addModule('/audio/onset-processor.js');
        const node = new AudioWorkletNode(ctx, 'airdrums-onset-processor');
        const source = ctx.createMediaStreamSource(stream);
        source.connect(node);
        // Intentionally DO NOT connect `node` to `ctx.destination` (zero speaker feedback!)
        node.port.onmessage = (ev: MessageEvent<{ type: string; rms: number; peak: number; ratio: number; crest: number }>) => {
          const msg = ev.data;
          if (msg.type !== 'onset') return;
          const nowMs = performance.now();
          if (nowMs < this.suppressUntilMs) return;
          const strength = clamp((msg.rms - 0.03) / 0.25, 0.16, 1.0);
          const onset: OnsetEvent = {
            timestampMs: nowMs,
            strength,
            rms: msg.rms,
            peak: msg.peak,
            ratio: msg.ratio,
            crest: msg.crest,
          };
          for (const cb of this.listeners) cb(onset);
        };
        this.source = source;
        this.node = node;
      }

      this.status = 'active';
      this.error = null;
      return true;
    } catch (err) {
      const name = err instanceof DOMException ? err.name : '';
      this.status = name === 'NotAllowedError' || name === 'PermissionDeniedError' ? 'denied' : 'error';
      this.error =
        this.status === 'denied'
          ? 'Microphone permission denied — continuing in contactless Air Mode.'
          : err instanceof Error
            ? err.message
            : 'Unable to initialize microphone onset detector.';
      this.stop(false);
      return false;
    }
  }

  stop(resetStatus = true): void {
    try {
      this.source?.disconnect();
      this.node?.disconnect();
      this.node?.port.close();
    } catch {
      // ignore
    }
    this.source = null;
    this.node = null;
    if (this.stream) {
      for (const t of this.stream.getTracks()) t.stop();
      this.stream = null;
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
    if (resetStatus) {
      this.status = 'idle';
      this.error = null;
    }
  }
}
