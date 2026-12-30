/**
 * Modal pitched-percussion Xylophone synthesizer running on SharedAudioHost.
 * Supports wooden bar (rosewood-inspired marimba/xylophone) and metallic bar (glockenspiel) modes.
 */

import { SharedAudioHost, type InstrumentAudioBus } from '@/music/audio/SharedAudioHost';
import { midiToFrequency } from '@/music/theory';
import { clamp } from '@/utils/math';

export type XylophoneMaterial = 'wood' | 'metal';

export class XylophoneAudioEngine {
  private bus: InstrumentAudioBus | null = null;
  private material: XylophoneMaterial = 'wood';

  private ensureBus(): InstrumentAudioBus | null {
    if (!this.bus) {
      this.bus = SharedAudioHost.createInstrumentBus(0.85);
    }
    return this.bus;
  }

  setMaterial(mat: XylophoneMaterial): void {
    this.material = mat;
  }

  strike(midi: number, velocity = 0.85): void {
    const bus = this.ensureBus();
    if (!bus) return;
    const { ctx, output, noiseBuffer } = bus;
    const now = ctx.currentTime;
    const f0 = midiToFrequency(midi);
    const vel = clamp(velocity, 0.1, 1);

    // Classic xylophone tuned 1:3:6 modes vs bright metallic 1:2.76:5.4 modes
    const modes =
      this.material === 'wood'
        ? [
            { ratio: 1, gain: 0.72, decay: clamp(0.68 - (midi - 60) * 0.015, 0.22, 0.78) },
            { ratio: 3.0, gain: 0.26, decay: 0.14 },
            { ratio: 6.0, gain: 0.08, decay: 0.05 },
          ]
        : [
            { ratio: 1, gain: 0.62, decay: clamp(1.4 - (midi - 60) * 0.02, 0.45, 1.6) },
            { ratio: 2.756, gain: 0.22, decay: 0.45 },
            { ratio: 5.4, gain: 0.12, decay: 0.18 },
          ];

    for (const m of modes) {
      const freq = f0 * m.ratio;
      if (freq > ctx.sampleRate * 0.45) continue;
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(m.gain * vel * 0.6, now + 0.002);
      env.gain.exponentialRampToValueAtTime(0.0001, now + m.decay);
      osc.connect(env);
      env.connect(output);
      osc.start(now);
      osc.stop(now + m.decay + 0.03);
    }

    // Short mallet knock transient
    const nSrc = ctx.createBufferSource();
    nSrc.buffer = noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = this.material === 'wood' ? Math.min(3600, f0 * 3) : 6400;
    bp.Q.value = 2.2;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime((this.material === 'wood' ? 0.22 : 0.16) * vel, now);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.016);
    nSrc.connect(bp);
    bp.connect(ng);
    ng.connect(output);
    nSrc.start(now);
    nSrc.stop(now + 0.024);
  }

  dispose(): void {
    this.bus?.dispose();
    this.bus = null;
  }
}
