/**
 * Approximate procedural Indian Tabla synthesizer on SharedAudioHost.
 * Models distinct Dayan (resonant Na/Tin/Tun + muted Te), Bayan (resonant Ge + muted Ke),
 * and composite strokes (Dha = Ge+Na, Dhin = Ge+Tin) with optional Bayan pitch bend.
 * Note: This is an approximate procedural teaching model — not sampled acoustic tabla recordings.
 */

import { SharedAudioHost, type InstrumentAudioBus } from '@/music/audio/SharedAudioHost';
import { midiToFrequency } from '@/music/theory';
import { clamp } from '@/utils/math';

export type TablaBolId = 'ge' | 'ke' | 'na' | 'tin' | 'tun' | 'te' | 'dha' | 'dhin';

export interface TablaBolSpec {
  id: TablaBolId;
  label: string;
  drum: 'bayan' | 'dayan' | 'both';
  keyCode: string;
  keyLabel: string;
  hint: string;
}

export const TABLA_BOLS: readonly TablaBolSpec[] = [
  { id: 'ge', label: 'Ge', drum: 'bayan', keyCode: 'KeyA', keyLabel: 'A', hint: 'Open Bayan bass' },
  { id: 'ke', label: 'Ke', drum: 'bayan', keyCode: 'KeyS', keyLabel: 'S', hint: 'Muted Bayan slap' },
  { id: 'na', label: 'Na', drum: 'dayan', keyCode: 'KeyD', keyLabel: 'D', hint: 'Dayan edge ring' },
  { id: 'tin', label: 'Tin', drum: 'dayan', keyCode: 'KeyF', keyLabel: 'F', hint: 'Dayan inner resonant' },
  { id: 'tun', label: 'Tun', drum: 'dayan', keyCode: 'KeyG', keyLabel: 'G', hint: 'Dayan open syahi' },
  { id: 'te', label: 'Te', drum: 'dayan', keyCode: 'KeyH', keyLabel: 'H', hint: 'Muted Dayan stroke' },
  { id: 'dha', label: 'Dha', drum: 'both', keyCode: 'KeyJ', keyLabel: 'J', hint: 'Composite Ge + Na' },
  { id: 'dhin', label: 'Dhin', drum: 'both', keyCode: 'KeyK', keyLabel: 'K', hint: 'Composite Ge + Tin' },
];

export class TablaAudioEngine {
  private bus: InstrumentAudioBus | null = null;
  private dayanMidi = 60; // C4 default Dayan tuning
  private bayanBendSemitones = 0;

  private ensureBus(): InstrumentAudioBus | null {
    if (!this.bus) {
      this.bus = SharedAudioHost.createInstrumentBus(0.9);
    }
    return this.bus;
  }

  setDayanTuningMidi(midi: number): void {
    this.dayanMidi = clamp(Math.round(midi), 55, 69);
  }

  setBayanBend(semitones: number): void {
    this.bayanBendSemitones = clamp(semitones, -3, 5);
  }

  private playBayan(resonant: boolean, vel: number): void {
    const bus = this.ensureBus();
    if (!bus) return;
    const { ctx, output, noiseBuffer } = bus;
    const now = ctx.currentTime;

    if (resonant) {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      const baseF = 88 * Math.pow(2, this.bayanBendSemitones / 12);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseF * 0.92, now);
      osc.frequency.exponentialRampToValueAtTime(baseF * 1.18, now + 0.08);
      osc.frequency.exponentialRampToValueAtTime(baseF * 0.96, now + 0.45);
      env.gain.setValueAtTime(0.001, now);
      env.gain.linearRampToValueAtTime(0.8 * vel, now + 0.008);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.65);
      osc.connect(env);
      env.connect(output);
      osc.start(now);
      osc.stop(now + 0.68);
    } else {
      // Muted Ke slap
      const nSrc = ctx.createBufferSource();
      nSrc.buffer = noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 340;
      bp.Q.value = 2.0;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.55 * vel, now);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
      nSrc.connect(bp);
      bp.connect(env);
      env.connect(output);
      nSrc.start(now);
      nSrc.stop(now + 0.09);
    }
  }

  private playDayan(variant: 'na' | 'tin' | 'tun' | 'te', vel: number): void {
    const bus = this.ensureBus();
    if (!bus) return;
    const { ctx, output, noiseBuffer } = bus;
    const now = ctx.currentTime;
    const f0 = midiToFrequency(this.dayanMidi);

    if (variant === 'te') {
      const nSrc = ctx.createBufferSource();
      nSrc.buffer = noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = f0 * 2.2;
      bp.Q.value = 2.8;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.45 * vel, now);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
      nSrc.connect(bp);
      bp.connect(env);
      env.connect(output);
      nSrc.start(now);
      nSrc.stop(now + 0.08);
      return;
    }

    const partials =
      variant === 'na'
        ? [
            { r: 1, g: 0.55, d: 0.55 },
            { r: 2, g: 0.34, d: 0.36 },
            { r: 3.01, g: 0.16, d: 0.24 },
          ]
        : variant === 'tin'
          ? [
              { r: 1, g: 0.62, d: 0.72 },
              { r: 2, g: 0.22, d: 0.44 },
            ]
          : [
              { r: 1, g: 0.68, d: 0.95 },
              { r: 1.5, g: 0.18, d: 0.55 },
            ];

    for (const p of partials) {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f0 * p.r, now);
      env.gain.setValueAtTime(0.001, now);
      env.gain.linearRampToValueAtTime(p.g * vel * 0.72, now + 0.004);
      env.gain.exponentialRampToValueAtTime(0.0001, now + p.d);
      osc.connect(env);
      env.connect(output);
      osc.start(now);
      osc.stop(now + p.d + 0.03);
    }
  }

  playBol(bol: TablaBolId, velocity = 0.85): void {
    const vel = clamp(velocity, 0.1, 1);
    switch (bol) {
      case 'ge':
        this.playBayan(true, vel);
        break;
      case 'ke':
        this.playBayan(false, vel);
        break;
      case 'na':
        this.playDayan('na', vel);
        break;
      case 'tin':
        this.playDayan('tin', vel);
        break;
      case 'tun':
        this.playDayan('tun', vel);
        break;
      case 'te':
        this.playDayan('te', vel);
        break;
      case 'dha':
        this.playBayan(true, vel * 0.92);
        this.playDayan('na', vel * 0.9);
        break;
      case 'dhin':
        this.playBayan(true, vel * 0.92);
        this.playDayan('tin', vel * 0.9);
        break;
    }
  }

  dispose(): void {
    this.bus?.dispose();
    this.bus = null;
  }
}
