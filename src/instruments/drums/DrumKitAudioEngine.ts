/**
 * Procedural Acoustic Drum Kit synthesizer running on SharedAudioHost.
 * Includes 10 distinct percussion pieces and authentic hi-hat choking
 * (closed hi-hat dampens an actively ringing open hi-hat).
 */

import { SharedAudioHost, type InstrumentAudioBus } from '@/music/audio/SharedAudioHost';
import type { DrumArticulation } from '@/instruments/drums/air/types';
import { clamp } from '@/utils/math';

export type DrumPieceId =
  | 'kick'
  | 'snare'
  | 'hihat-closed'
  | 'hihat-open'
  | 'tom-high'
  | 'tom-mid'
  | 'tom-floor'
  | 'crash'
  | 'ride'
  | 'rimshot';

export interface DrumPieceSpec {
  id: DrumPieceId;
  label: string;
  keyCode: string;
  keyLabel: string;
  defaultVolume: number;
}

export const DRUM_PIECES: readonly DrumPieceSpec[] = [
  { id: 'kick', label: 'Kick', keyCode: 'Space', keyLabel: 'Space', defaultVolume: 1.0 },
  { id: 'snare', label: 'Snare', keyCode: 'KeyF', keyLabel: 'F', defaultVolume: 0.9 },
  { id: 'hihat-closed', label: 'Closed HH', keyCode: 'KeyD', keyLabel: 'D', defaultVolume: 0.72 },
  { id: 'hihat-open', label: 'Open HH', keyCode: 'KeyE', keyLabel: 'E', defaultVolume: 0.7 },
  { id: 'tom-high', label: 'High Tom', keyCode: 'KeyS', keyLabel: 'S', defaultVolume: 0.82 },
  { id: 'tom-mid', label: 'Mid Tom', keyCode: 'KeyG', keyLabel: 'G', defaultVolume: 0.84 },
  { id: 'tom-floor', label: 'Floor Tom', keyCode: 'KeyH', keyLabel: 'H', defaultVolume: 0.88 },
  { id: 'crash', label: 'Crash', keyCode: 'KeyW', keyLabel: 'W', defaultVolume: 0.65 },
  { id: 'ride', label: 'Ride', keyCode: 'KeyR', keyLabel: 'R', defaultVolume: 0.62 },
  { id: 'rimshot', label: 'Rimshot', keyCode: 'KeyJ', keyLabel: 'J', defaultVolume: 0.78 },
];

const METALLIC_RATIOS = [1, 1.342, 1.2312, 1.6532, 1.9523, 2.1523];

/** Pure choke helper: returns whether `incoming` should choke `activeOpenHat`. */
export function shouldChokeOpenHiHat(incoming: DrumPieceId): boolean {
  return incoming === 'hihat-closed';
}

export class DrumKitAudioEngine {
  private bus: InstrumentAudioBus | null = null;
  private readonly componentVolumes: Record<DrumPieceId, number> = {
    kick: 1,
    snare: 0.9,
    'hihat-closed': 0.72,
    'hihat-open': 0.7,
    'tom-high': 0.82,
    'tom-mid': 0.84,
    'tom-floor': 0.88,
    crash: 0.65,
    ride: 0.62,
    rimshot: 0.78,
  };
  private openHatStopper: (() => void) | null = null;
  private chokeCount = 0;

  private ensureBus(): InstrumentAudioBus | null {
    if (!this.bus) {
      this.bus = SharedAudioHost.createLivePercussionBus(0.92);
    }
    return this.bus;
  }

  /** Pre-initializes AudioContext, live zero-lookahead bus, and shared noise buffer before first hit. */
  prewarm(): boolean {
    return this.ensureBus() !== null;
  }

  getLatencyInfo() {
    return SharedAudioHost.getLatencyInfo();
  }

  setComponentVolume(piece: DrumPieceId, vol: number): void {
    this.componentVolumes[piece] = clamp(vol, 0, 1.2);
  }

  getChokeCount(): number {
    return this.chokeCount;
  }

  chokeOpenHiHat(): void {
    if (this.openHatStopper) {
      this.openHatStopper();
      this.openHatStopper = null;
      this.chokeCount += 1;
    }
  }

  strike(piece: DrumPieceId, velocity = 0.85, articulation?: DrumArticulation): void {
    const bus = this.ensureBus();
    if (!bus) return;
    const { ctx, output, noiseBuffer } = bus;
    const now = ctx.currentTime;
    const vel = clamp(velocity, 0.1, 1) * (this.componentVolumes[piece] ?? 0.8);

    // Location-based snare rimshot or hi-hat open/closed routing
    const effectivePiece: DrumPieceId =
      piece === 'snare' && articulation === 'rimshot'
        ? 'rimshot'
        : (piece === 'hihat-closed' || piece === 'hihat-open') && articulation === 'open'
          ? 'hihat-open'
          : (piece === 'hihat-closed' || piece === 'hihat-open') && articulation === 'closed'
            ? 'hihat-closed'
            : piece;

    if (shouldChokeOpenHiHat(effectivePiece)) {
      this.chokeOpenHiHat();
    }

    const isEdge = articulation === 'edge';
    const isBell = articulation === 'bell';

    switch (effectivePiece) {
      case 'kick': {
        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(145, now);
        osc.frequency.exponentialRampToValueAtTime(46, now + 0.12);
        env.gain.setValueAtTime(0.001, now);
        env.gain.linearRampToValueAtTime(0.95 * vel, now + 0.004);
        env.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
        osc.connect(env);
        env.connect(output);
        osc.start(now);
        osc.stop(now + 0.45);
        // Click beater transient
        const nSrc = ctx.createBufferSource();
        nSrc.buffer = noiseBuffer;
        const hp = ctx.createBiquadFilter();
        hp.type = 'bandpass';
        hp.frequency.value = 1800;
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(0.18 * vel, now);
        ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.02);
        nSrc.connect(hp);
        hp.connect(ng);
        ng.connect(output);
        nSrc.start(now);
        nSrc.stop(now + 0.03);
        break;
      }

      case 'snare': {
        // Snare wire noise (brighter/tighter near edge)
        const nSrc = ctx.createBufferSource();
        nSrc.buffer = noiseBuffer;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = isEdge ? 1950 : 1100;
        const ng = ctx.createGain();
        ng.gain.setValueAtTime((isEdge ? 0.48 : 0.55) * vel, now);
        ng.gain.exponentialRampToValueAtTime(0.0001, now + (isEdge ? 0.16 : 0.22));
        nSrc.connect(hp);
        hp.connect(ng);
        ng.connect(output);
        nSrc.start(now);
        nSrc.stop(now + 0.24);
        // Shell body tone
        const osc = ctx.createOscillator();
        const og = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(isEdge ? 260 : 215, now);
        osc.frequency.exponentialRampToValueAtTime(isEdge ? 175 : 140, now + 0.07);
        og.gain.setValueAtTime((isEdge ? 0.34 : 0.42) * vel, now);
        og.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
        osc.connect(og);
        og.connect(output);
        osc.start(now);
        osc.stop(now + 0.16);
        break;
      }

      case 'rimshot': {
        const osc = ctx.createOscillator();
        const og = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(920, now);
        osc.frequency.exponentialRampToValueAtTime(340, now + 0.025);
        og.gain.setValueAtTime(0.52 * vel, now);
        og.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
        osc.connect(og);
        og.connect(output);
        osc.start(now);
        osc.stop(now + 0.06);
        break;
      }

      case 'tom-high':
      case 'tom-mid':
      case 'tom-floor': {
        const pitchMult = isEdge ? 1.18 : 1.0;
        const startF = (effectivePiece === 'tom-high' ? 240 : effectivePiece === 'tom-mid' ? 165 : 112) * pitchMult;
        const endF = (effectivePiece === 'tom-high' ? 128 : effectivePiece === 'tom-mid' ? 88 : 62) * pitchMult;
        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(startF, now);
        osc.frequency.exponentialRampToValueAtTime(endF, now + 0.16);
        env.gain.setValueAtTime(0.68 * vel, now);
        env.gain.exponentialRampToValueAtTime(0.0001, now + (isEdge ? 0.28 : 0.36));
        osc.connect(env);
        env.connect(output);
        osc.start(now);
        osc.stop(now + 0.38);
        break;
      }

      case 'hihat-closed':
      case 'hihat-open':
      case 'crash':
      case 'ride': {
        const decay =
          effectivePiece === 'hihat-closed'
            ? 0.065
            : effectivePiece === 'hihat-open'
              ? 0.55
              : effectivePiece === 'ride'
                ? (isBell ? 1.05 : 0.9)
                : (isEdge ? 1.65 : 1.35);
        const baseFreq =
          effectivePiece === 'ride'
            ? (isBell ? 780 : 540)
            : effectivePiece === 'crash'
              ? (isBell ? 520 : isEdge ? 290 : 320)
              : 410;
        const bp = ctx.createBiquadFilter();
        bp.type = 'highpass';
        bp.frequency.value =
          effectivePiece === 'hihat-closed'
            ? 7200
            : effectivePiece === 'hihat-open'
              ? 6000
              : isBell
                ? 2400
                : 4200;

        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(
          (effectivePiece === 'crash' ? 0.36 : isBell ? 0.34 : 0.28) * vel,
          now + 0.003,
        );
        env.gain.exponentialRampToValueAtTime(0.0001, now + decay);
        bp.connect(env);
        env.connect(output);

        const oscs: OscillatorNode[] = [];
        for (const r of METALLIC_RATIOS) {
          const o = ctx.createOscillator();
          o.type = isBell ? 'triangle' : 'square';
          o.frequency.value = baseFreq * r;
          const og = ctx.createGain();
          og.gain.value = isBell ? 0.11 : 0.07;
          o.connect(og);
          og.connect(bp);
          o.start(now);
          o.stop(now + decay + 0.04);
          oscs.push(o);
        }

        const nSrc = ctx.createBufferSource();
        nSrc.buffer = noiseBuffer;
        const ng = ctx.createGain();
        ng.gain.value = effectivePiece === 'crash' ? 0.42 : isBell ? 0.12 : 0.28;
        nSrc.connect(ng);
        ng.connect(bp);
        nSrc.start(now);
        nSrc.stop(now + decay + 0.04);

        if (effectivePiece === 'hihat-open') {
          this.openHatStopper = () => {
            const t = ctx.currentTime;
            env.gain.cancelScheduledValues(t);
            env.gain.setValueAtTime(Math.max(0.0001, env.gain.value), t);
            env.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
            for (const o of oscs) {
              try {
                o.stop(t + 0.04);
              } catch {
                // ignore
              }
            }
            try {
              nSrc.stop(t + 0.04);
            } catch {
              // ignore
            }
          };
        }
        break;
      }
    }
  }

  silence(): void {
    this.chokeOpenHiHat();
  }

  dispose(): void {
    this.silence();
    this.bus?.dispose();
    this.bus = null;
  }
}
