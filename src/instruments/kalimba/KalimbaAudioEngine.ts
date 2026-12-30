/**
 * Metallic plucked-tine Kalimba synthesizer running on SharedAudioHost.
 * Distinct from harp: bright click transient + inharmonic upper metallic partials
 * + gentle wooden body resonance + smooth natural sustain.
 */

import { SharedAudioHost, type InstrumentAudioBus } from '@/music/audio/SharedAudioHost';
import { midiToFrequency } from '@/music/theory';
import { clamp } from '@/utils/math';

export class KalimbaAudioEngine {
  private bus: InstrumentAudioBus | null = null;
  private sustainSec = 1.9;

  private ensureBus(): InstrumentAudioBus | null {
    if (!this.bus) {
      this.bus = SharedAudioHost.createInstrumentBus(0.8);
    }
    return this.bus;
  }

  setSustainSec(sec: number): void {
    this.sustainSec = clamp(sec, 0.7, 3.6);
  }

  pluck(midi: number, velocity = 0.85): void {
    const bus = this.ensureBus();
    if (!bus) return;
    const { ctx, output, noiseBuffer } = bus;
    const now = ctx.currentTime;
    const f0 = midiToFrequency(midi);
    const vel = clamp(velocity, 0.1, 1);

    // Metallic beam overtones (distinct clamped-free bar ratios)
    const partials = [
      { ratio: 1, gain: 0.65, decayMult: 1.0 },
      { ratio: 2.756, gain: 0.16, decayMult: 0.25 },
      { ratio: 5.404, gain: 0.06, decayMult: 0.1 },
    ];

    for (const p of partials) {
      const freq = f0 * p.ratio;
      if (freq > ctx.sampleRate * 0.45) continue;
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(p.gain * vel * 0.55, now + 0.003);
      env.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.08, this.sustainSec * p.decayMult));
      osc.connect(env);
      env.connect(output);
      osc.start(now);
      osc.stop(now + Math.max(0.12, this.sustainSec * p.decayMult) + 0.04);
    }

    // Gentle fingernail/thumb transient
    const nSrc = ctx.createBufferSource();
    nSrc.buffer = noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = Math.min(4800, f0 * 4);
    bp.Q.value = 3;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.14 * vel, now);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.018);
    nSrc.connect(bp);
    bp.connect(ng);
    ng.connect(output);
    nSrc.start(now);
    nSrc.stop(now + 0.025);
  }

  dispose(): void {
    this.bus?.dispose();
    this.bus = null;
  }
}
