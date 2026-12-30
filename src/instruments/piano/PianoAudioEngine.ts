/**
 * Multi-partial inharmonic procedural Piano synthesis engine running on SharedAudioHost.
 * Supports 4 distinct tonal presets: Grand, Upright-inspired, Soft, and Bright.
 * Note: This is an original procedural approximation — not a sampled acoustic piano.
 */

import { SharedAudioHost, type InstrumentAudioBus } from '@/music/audio/SharedAudioHost';
import { midiToFrequency } from '@/music/theory';
import { clamp } from '@/utils/math';

export type PianoPresetId = 'grand' | 'upright' | 'soft' | 'bright';

interface PianoPresetParams {
  label: string;
  description: string;
  partials: readonly { ratio: number; gain: number; decayMult: number }[];
  inharmonicity: number;
  baseDecaySec: number;
  filterMult: number;
  hammerGain: number;
}

export const PIANO_PRESETS: Record<PianoPresetId, PianoPresetParams> = {
  grand: {
    label: 'Grand (Synthesized)',
    description: 'Balanced harmonics with subtle string inharmonicity and warm decay.',
    partials: [
      { ratio: 1, gain: 0.62, decayMult: 1.0 },
      { ratio: 2, gain: 0.28, decayMult: 0.62 },
      { ratio: 3, gain: 0.14, decayMult: 0.42 },
      { ratio: 4, gain: 0.08, decayMult: 0.28 },
    ],
    inharmonicity: 0.00035,
    baseDecaySec: 2.8,
    filterMult: 8.5,
    hammerGain: 0.12,
  },
  upright: {
    label: 'Upright-Inspired',
    description: 'Slightly tighter mid-focus decay and softer upper partials.',
    partials: [
      { ratio: 1, gain: 0.66, decayMult: 0.85 },
      { ratio: 2, gain: 0.3, decayMult: 0.5 },
      { ratio: 3, gain: 0.1, decayMult: 0.32 },
    ],
    inharmonicity: 0.0006,
    baseDecaySec: 2.1,
    filterMult: 5.5,
    hammerGain: 0.15,
  },
  soft: {
    label: 'Soft / Felt',
    description: 'Muted high harmonics and mellow rounded hammer attack.',
    partials: [
      { ratio: 1, gain: 0.72, decayMult: 1.05 },
      { ratio: 2, gain: 0.16, decayMult: 0.5 },
    ],
    inharmonicity: 0.0002,
    baseDecaySec: 2.4,
    filterMult: 3.1,
    hammerGain: 0.04,
  },
  bright: {
    label: 'Bright',
    description: 'Crisp upper partials and pronounced attack transient.',
    partials: [
      { ratio: 1, gain: 0.52, decayMult: 0.95 },
      { ratio: 2, gain: 0.32, decayMult: 0.7 },
      { ratio: 3, gain: 0.2, decayMult: 0.52 },
      { ratio: 4, gain: 0.14, decayMult: 0.38 },
      { ratio: 5, gain: 0.08, decayMult: 0.25 },
    ],
    inharmonicity: 0.00045,
    baseDecaySec: 2.6,
    filterMult: 11.5,
    hammerGain: 0.18,
  },
};

interface ActivePianoVoice {
  midi: number;
  stop(releaseSec: number): void;
  sustainedByPedal: boolean;
}

const MAX_PIANO_VOICES = 24;

export class PianoAudioEngine {
  private bus: InstrumentAudioBus | null = null;
  private preset: PianoPresetId = 'grand';
  private sustainDown = false;
  private readonly activeVoices = new Map<number, ActivePianoVoice>();
  private unsubPanic: (() => void) | null = null;

  private ensureBus(): InstrumentAudioBus | null {
    if (!this.bus) {
      this.bus = SharedAudioHost.createInstrumentBus(0.75);
      if (this.bus && !this.unsubPanic) {
        this.unsubPanic = SharedAudioHost.onPanic(() => this.allNotesOff());
      }
    }
    return this.bus;
  }

  setPreset(preset: PianoPresetId): void {
    this.preset = preset;
  }

  setVolume(vol: number): void {
    this.bus?.setVolume(vol);
  }

  setSustain(down: boolean): void {
    if (this.sustainDown === down) return;
    this.sustainDown = down;
    if (!down) {
      // Release notes that were only held by the sustain pedal
      for (const [midi, voice] of this.activeVoices) {
        if (voice.sustainedByPedal) {
          voice.stop(0.24);
          this.activeVoices.delete(midi);
        }
      }
    }
  }

  noteOn(midi: number, velocity = 0.78): void {
    const bus = this.ensureBus();
    if (!bus) return;
    const { ctx, output, noiseBuffer } = bus;
    const safeMidi = clamp(Math.round(midi), 21, 108);
    const vel = clamp(velocity, 0.1, 1);

    // Retrigger existing key cleanly
    const prev = this.activeVoices.get(safeMidi);
    if (prev) {
      prev.stop(0.03);
      this.activeVoices.delete(safeMidi);
    }

    // Bounded polyphony: steal oldest voice if full
    if (this.activeVoices.size >= MAX_PIANO_VOICES) {
      const oldestKey = this.activeVoices.keys().next().value;
      if (oldestKey !== undefined) {
        this.activeVoices.get(oldestKey)?.stop(0.04);
        this.activeVoices.delete(oldestKey);
      }
    }

    const p = PIANO_PRESETS[this.preset];
    const now = ctx.currentTime;
    const f0 = midiToFrequency(safeMidi);
    // Higher keys decay faster like a real piano soundboard
    const registerScale = clamp(1.35 - (safeMidi - 21) / 88, 0.3, 1.45);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.32 * vel, now + 0.006);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    const cutoff = clamp(f0 * p.filterMult * (0.5 + vel * 0.75), 350, 14000);
    filter.frequency.setValueAtTime(cutoff, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(220, cutoff * 0.25), now + p.baseDecaySec * registerScale);

    filter.connect(env);
    env.connect(output);

    const oscs: OscillatorNode[] = [];
    for (const part of p.partials) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      // Authentic stretched partial inharmonicity: f_n = n * f0 * sqrt(1 + B * n^2)
      const stretched = part.ratio * f0 * Math.sqrt(1 + p.inharmonicity * part.ratio * part.ratio);
      if (stretched > ctx.sampleRate * 0.45) continue;
      osc.frequency.setValueAtTime(stretched, now);

      const pGain = ctx.createGain();
      const peak = part.gain * vel;
      const decaySec = Math.max(0.18, p.baseDecaySec * registerScale * part.decayMult);
      pGain.gain.setValueAtTime(peak, now);
      pGain.gain.exponentialRampToValueAtTime(0.0001, now + decaySec);

      osc.connect(pGain);
      pGain.connect(filter);
      osc.start(now);
      osc.stop(now + decaySec + 0.35);
      oscs.push(osc);
    }

    // Subtle hammer transient burst
    let hammerSrc: AudioBufferSourceNode | null = null;
    if (p.hammerGain > 0.01) {
      hammerSrc = ctx.createBufferSource();
      hammerSrc.buffer = noiseBuffer;
      const hFilter = ctx.createBiquadFilter();
      hFilter.type = 'bandpass';
      hFilter.frequency.value = clamp(f0 * 3.5, 500, 4500);
      hFilter.Q.value = 1.4;
      const hGain = ctx.createGain();
      hGain.gain.setValueAtTime(p.hammerGain * vel, now);
      hGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.025);
      hammerSrc.connect(hFilter);
      hFilter.connect(hGain);
      hGain.connect(filter);
      hammerSrc.start(now);
      hammerSrc.stop(now + 0.04);
    }

    let stopped = false;
    const stop = (releaseSec: number) => {
      if (stopped) return;
      stopped = true;
      const t = ctx.currentTime;
      env.gain.cancelScheduledValues(t);
      env.gain.setValueAtTime(Math.max(0.0001, env.gain.value), t);
      env.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.02, releaseSec));
      for (const o of oscs) {
        try {
          o.stop(t + Math.max(0.03, releaseSec) + 0.03);
        } catch {
          // ignore
        }
      }
      if (hammerSrc) {
        try {
          hammerSrc.stop(t + 0.03);
        } catch {
          // ignore
        }
      }
    };

    this.activeVoices.set(safeMidi, { midi: safeMidi, stop, sustainedByPedal: false });
  }

  noteOff(midi: number): void {
    const safeMidi = clamp(Math.round(midi), 21, 108);
    const voice = this.activeVoices.get(safeMidi);
    if (!voice) return;
    if (this.sustainDown) {
      voice.sustainedByPedal = true;
      return;
    }
    voice.stop(0.22);
    this.activeVoices.delete(safeMidi);
  }

  allNotesOff(): void {
    for (const voice of this.activeVoices.values()) {
      voice.stop(0.06);
    }
    this.activeVoices.clear();
  }

  dispose(): void {
    this.allNotesOff();
    this.unsubPanic?.();
    this.unsubPanic = null;
    this.bus?.dispose();
    this.bus = null;
  }
}
