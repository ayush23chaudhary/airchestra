/**
 * Bright nylon-inspired individual-string Ukulele synthesizer on SharedAudioHost.
 * Generates each strum from its actual individual string pitches with directional timing.
 */

import { SharedAudioHost, type InstrumentAudioBus } from '@/music/audio/SharedAudioHost';
import { midiToFrequency } from '@/music/theory';
import { getUkuleleStrumOrder } from '@/instruments/ukulele/ukuleleTheory';
import { clamp } from '@/utils/math';

export class UkuleleAudioEngine {
  private bus: InstrumentAudioBus | null = null;
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();

  private ensureBus(): InstrumentAudioBus | null {
    if (!this.bus) {
      this.bus = SharedAudioHost.createInstrumentBus(0.85);
    }
    return this.bus;
  }

  pluckString(midi: number, velocity = 0.8): void {
    const bus = this.ensureBus();
    if (!bus) return;
    const { ctx, output, noiseBuffer } = bus;
    const now = ctx.currentTime;
    const f0 = midiToFrequency(midi);
    const vel = clamp(velocity, 0.1, 1);

    // Bright nylon fundamental + gentle upper harmonics with shorter woody sustain
    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc.type = 'triangle';
    osc2.type = 'sine';
    osc.frequency.setValueAtTime(f0, now);
    osc2.frequency.setValueAtTime(f0 * 2, now);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(clamp(f0 * 9, 1200, 6500), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(450, f0 * 2.1), now + 0.55);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.38 * vel, now + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 1.05);

    const g2 = ctx.createGain();
    g2.gain.value = 0.28;

    osc.connect(filter);
    osc2.connect(g2);
    g2.connect(filter);
    filter.connect(env);
    env.connect(output);

    osc.start(now);
    osc2.start(now);
    osc.stop(now + 1.1);
    osc2.stop(now + 1.1);

    // Crisp finger-on-nylon pluck transient
    const nSrc = ctx.createBufferSource();
    nSrc.buffer = noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = Math.min(4200, f0 * 3.5);
    bp.Q.value = 1.6;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.14 * vel, now);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.015);
    nSrc.connect(bp);
    bp.connect(ng);
    ng.connect(filter);
    nSrc.start(now);
    nSrc.stop(now + 0.025);
  }

  strum(
    midis: readonly (number | null)[],
    direction: 'down' | 'up',
    velocity = 0.85,
    onStringPluck?: (stringIdx: number) => void,
  ): void {
    const order = getUkuleleStrumOrder(direction);
    order.forEach((strIdx, step) => {
      const m = midis[strIdx];
      if (m === null || m === undefined) return;
      const delayMs = step * 22;
      const timer = setTimeout(() => {
        this.timers.delete(timer);
        this.pluckString(m, velocity * (direction === 'down' ? 1 - step * 0.05 : 0.92 - step * 0.04));
        onStringPluck?.(strIdx);
      }, delayMs);
      this.timers.add(timer);
    });
  }

  silence(): void {
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
  }

  dispose(): void {
    this.silence();
    this.bus?.dispose();
    this.bus = null;
  }
}
