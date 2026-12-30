/**
 * Synthesized Web Audio metronome click generator.
 * Uses a single lightweight AudioContext created on demand (zero external audio files).
 */

import type { MetronomeSink } from '@/music/playback/PlaybackEngine';

export class WebAudioMetronome implements MetronomeSink {
  private ctx: AudioContext | null = null;
  private gainLevel = 0.28;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx({ latencyHint: 'interactive' });
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  getCurrentTime(): number {
    return this.ctx?.currentTime ?? performance.now() / 1000;
  }

  setVolume(vol: number): void {
    this.gainLevel = Math.max(0, Math.min(1, vol)) * 0.4;
  }

  click(accent: boolean, _timeSec?: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(accent ? 1180 : 820, now);
    osc.frequency.exponentialRampToValueAtTime(accent ? 420 : 320, now + 0.032);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(accent ? this.gainLevel : this.gainLevel * 0.6, now + 0.003);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
    osc.connect(env);
    env.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
  }
}
