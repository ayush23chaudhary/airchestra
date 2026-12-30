/**
 * Precision look-ahead playback transport engine for AirStrings Riyaz Studio.
 *
 * Uses a single authoritative clock (AudioContext.currentTime when running, otherwise
 * a monotonic fallback clock) and beat-authoritative positioning so speed changes
 * (0.25x..2.00x) preserve pitch and pitch transposition preserves tempo.
 *
 * Guarantees:
 * - Bounded look-ahead scheduling (default 140 ms).
 * - Safe cancellation of all pending notes on pause, stop, seek, loop wrap, or switch.
 * - Restores sustained notes when seeking into the middle of a note.
 * - Zero stuck notes, zero duplicate triggers, zero cumulative timing drift.
 */

import {
  beatsToSeconds,
  getActiveNotesAtBeat,
  getAllVisibleNotes,
  getArrangementDurationBeats,
  getTempoAtBeat,
  getTimeSignatureAtBeat,
  secondsToBeats,
  type MusicArrangement,
  type MusicNote,
} from '@/music/timeline/types';
import type { PlayableInstrument } from '@/music/playback/PlayableInstrument';
import { clamp } from '@/utils/math';

export type TransportStatus = 'stopped' | 'count-in' | 'playing' | 'paused';

export interface TransportSnapshot {
  status: TransportStatus;
  currentBeat: number;
  totalBeats: number;
  currentSeconds: number;
  totalSeconds: number;
  speedMultiplier: number;
  bpm: number;
  transposeSemitones: number;
  loopEnabled: boolean;
  loopStartBeat: number;
  loopEndBeat: number;
  countInBars: number;
  countInRemainingBeats: number;
  metronomeEnabled: boolean;
  activeNoteIds: string[];
  activeMidis: number[];
}

export interface MetronomeSink {
  click(accent: boolean, timeSec: number): void;
}

const LOOKAHEAD_SEC = 0.14;
const TICK_INTERVAL_MS = 25;

interface ScheduledActiveNote {
  note: MusicNote;
  soundedMidi: number;
  sourceId: string;
  endBeat: number;
}

export class PlaybackEngine {
  private arrangement: MusicArrangement | null = null;
  private instrument: PlayableInstrument | null = null;
  private metronomeSink: MetronomeSink | null = null;
  private getClockTimeSec: () => number;

  private status: TransportStatus = 'stopped';
  private anchorClockSec = 0;
  private anchorBeat = 0;
  private currentBeat = 0;
  private countInRemainingBeats = 0;
  private lastScheduledBeat = -0.0001;
  private lastMetronomeBeatIndex = -1;

  private speedMultiplier = 1.0;
  private transposeSemitones = 0;
  private loopEnabled = false;
  private loopStartBeat = 0;
  private loopEndBeat = 4;
  private countInBars = 0;
  private metronomeEnabled = false;

  private readonly activeNotes = new Map<string, ScheduledActiveNote>();
  private readonly firedNoteIds = new Set<string>();
  private readonly pendingTimers = new Set<ReturnType<typeof setTimeout>>();
  private readonly listeners = new Set<(snap: TransportSnapshot) => void>();
  private readonly onEndedListeners = new Set<() => void>();
  private schedulerTimer: ReturnType<typeof setInterval> | null = null;

  constructor(options?: {
    getClockTimeSec?: () => number;
    metronomeSink?: MetronomeSink | null;
  }) {
    this.getClockTimeSec =
      options?.getClockTimeSec ??
      (() => (typeof performance !== 'undefined' ? performance.now() / 1000 : Date.now() / 1000));
    this.metronomeSink = options?.metronomeSink ?? null;
  }

  setClockProvider(fn: () => number): void {
    this.getClockTimeSec = fn;
    if (this.status === 'playing' || this.status === 'count-in') {
      this.anchorClockSec = fn();
      this.anchorBeat = this.currentBeat;
    }
  }

  setMetronomeSink(sink: MetronomeSink | null): void {
    this.metronomeSink = sink;
  }

  onSnapshot(listener: (snap: TransportSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => this.listeners.delete(listener);
  }

  onEnded(listener: () => void): () => void {
    this.onEndedListeners.add(listener);
    return () => this.onEndedListeners.delete(listener);
  }

  loadArrangement(arrangement: MusicArrangement | null): void {
    this.stop();
    this.arrangement = arrangement;
    this.currentBeat = 0;
    this.anchorBeat = 0;
    this.loopStartBeat = 0;
    this.loopEndBeat = arrangement ? Math.min(8, Math.max(4, getArrangementDurationBeats(arrangement))) : 4;
    this.emit();
  }

  updateArrangementInPlace(arrangement: MusicArrangement): void {
    this.arrangement = arrangement;
    if (this.status === 'playing') {
      this.releaseAllActiveNotes();
      this.firedNoteIds.clear();
      this.restoreSustainedNotesAt(this.currentBeat);
    }
    this.emit();
  }

  setInstrument(instrument: PlayableInstrument | null): void {
    if (this.instrument === instrument) return;
    this.releaseAllActiveNotes();
    this.instrument = instrument;
    if (this.status === 'playing' && instrument) {
      this.restoreSustainedNotesAt(this.currentBeat);
    }
    this.emit();
  }

  setSpeed(multiplier: number): void {
    const safe = clamp(Number.isFinite(multiplier) ? multiplier : 1, 0.25, 2.0);
    if (Math.abs(safe - this.speedMultiplier) < 1e-4) return;
    if (this.status === 'playing') {
      this.advanceBeatFromClock();
      this.anchorClockSec = this.getClockTimeSec();
      this.anchorBeat = this.currentBeat;
      this.clearPendingTimers();
    }
    this.speedMultiplier = safe;
    this.emit();
  }

  setBpm(targetBpm: number): void {
    if (!this.arrangement || !Number.isFinite(targetBpm) || targetBpm <= 0) return;
    const baseBpm = getTempoAtBeat(this.arrangement.tempoMap, this.currentBeat);
    if (baseBpm <= 0) return;
    this.setSpeed(targetBpm / baseBpm);
  }

  setTranspose(semitones: number): void {
    const next = Math.round(clamp(semitones, -12, 12));
    if (next === this.transposeSemitones) return;
    this.releaseAllActiveNotes();
    this.transposeSemitones = next;
    if (this.status === 'playing') {
      this.restoreSustainedNotesAt(this.currentBeat);
    }
    this.emit();
  }

  setLoop(enabled: boolean, startBeat?: number, endBeat?: number): void {
    this.loopEnabled = enabled;
    const total = this.arrangement ? Math.max(1, getArrangementDurationBeats(this.arrangement)) : 4;
    if (startBeat !== undefined) this.loopStartBeat = clamp(startBeat, 0, total - 0.5);
    if (endBeat !== undefined) this.loopEndBeat = clamp(endBeat, this.loopStartBeat + 0.5, total);
    this.emit();
  }

  setCountInBars(bars: number): void {
    this.countInBars = Math.round(clamp(bars, 0, 2));
    this.emit();
  }

  setMetronomeEnabled(enabled: boolean): void {
    this.metronomeEnabled = enabled;
    this.lastMetronomeBeatIndex = -1;
    this.emit();
  }

  async play(): Promise<void> {
    if (!this.arrangement) return;
    await this.instrument?.initialize();

    const total = getArrangementDurationBeats(this.arrangement);
    if (this.currentBeat >= total - 0.01) {
      this.currentBeat = this.loopEnabled ? this.loopStartBeat : 0;
    }

    this.clearPendingTimers();
    this.firedNoteIds.clear();
    this.lastMetronomeBeatIndex = -1;

    if (this.countInBars > 0 && this.status === 'stopped') {
      const sig = getTimeSignatureAtBeat(this.arrangement.timeSignatures, this.currentBeat);
      this.countInRemainingBeats = sig.numerator * this.countInBars;
      this.status = 'count-in';
      this.anchorClockSec = this.getClockTimeSec();
      this.anchorBeat = 0;
      this.lastScheduledBeat = -0.0001;
    } else {
      this.status = 'playing';
      this.anchorClockSec = this.getClockTimeSec();
      this.anchorBeat = this.currentBeat;
      this.lastScheduledBeat = this.currentBeat - 0.0001;
      this.restoreSustainedNotesAt(this.currentBeat);
    }

    this.startSchedulerLoop();
    this.emit();
  }

  pause(): void {
    if (this.status !== 'playing' && this.status !== 'count-in') return;
    if (this.status === 'playing') {
      this.advanceBeatFromClock();
    }
    this.status = 'paused';
    this.stopSchedulerLoop();
    this.clearPendingTimers();
    this.releaseAllActiveNotes();
    this.emit();
  }

  stop(): void {
    this.stopSchedulerLoop();
    this.clearPendingTimers();
    this.releaseAllActiveNotes();
    this.firedNoteIds.clear();
    this.status = 'stopped';
    this.countInRemainingBeats = 0;
    this.currentBeat = this.loopEnabled ? this.loopStartBeat : 0;
    this.anchorBeat = this.currentBeat;
    this.lastScheduledBeat = -0.0001;
    this.lastMetronomeBeatIndex = -1;
    this.emit();
  }

  restart(): void {
    const target = this.loopEnabled ? this.loopStartBeat : 0;
    this.seek(target);
    if (this.status !== 'playing') {
      void this.play();
    }
  }

  seek(beat: number): void {
    if (!this.arrangement) return;
    const total = getArrangementDurationBeats(this.arrangement);
    const nextBeat = clamp(beat, 0, Math.max(0, total));
    this.clearPendingTimers();
    this.releaseAllActiveNotes();
    this.firedNoteIds.clear();
    this.currentBeat = nextBeat;
    this.anchorBeat = nextBeat;
    this.anchorClockSec = this.getClockTimeSec();
    this.lastScheduledBeat = nextBeat - 0.0001;
    this.lastMetronomeBeatIndex = Math.floor(nextBeat) - 1;
    if (this.status === 'playing') {
      this.restoreSustainedNotesAt(nextBeat);
    }
    this.emit();
  }

  /** Step forward for deterministic unit testing without real intervals. */
  stepNow(): void {
    this.tick();
  }

  private startSchedulerLoop(): void {
    if (this.schedulerTimer !== null) return;
    this.schedulerTimer = setInterval(() => this.tick(), TICK_INTERVAL_MS);
  }

  private stopSchedulerLoop(): void {
    if (this.schedulerTimer !== null) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }

  private clearPendingTimers(): void {
    for (const t of this.pendingTimers) clearTimeout(t);
    this.pendingTimers.clear();
  }

  private releaseAllActiveNotes(): void {
    const now = this.getClockTimeSec();
    for (const active of this.activeNotes.values()) {
      this.instrument?.noteOff(active.soundedMidi, now, active.sourceId);
    }
    this.activeNotes.clear();
    this.instrument?.allNotesOff();
  }

  private restoreSustainedNotesAt(beat: number): void {
    if (!this.arrangement || !this.instrument) return;
    const now = this.getClockTimeSec();
    const sustained = getActiveNotesAtBeat(this.arrangement, beat);
    for (const note of sustained) {
      const soundedMidi = clamp(note.midi + this.transposeSemitones, 24, 108);
      const sourceId = `note-${note.id}`;
      this.firedNoteIds.add(note.id);
      this.activeNotes.set(note.id, {
        note,
        soundedMidi,
        sourceId,
        endBeat: note.startBeat + note.durationBeats,
      });
      this.instrument.noteOn(soundedMidi, note.velocity, now, sourceId);
    }
  }

  private advanceBeatFromClock(): void {
    if (!this.arrangement) return;
    const nowSec = this.getClockTimeSec();
    const elapsedSec = Math.max(0, nowSec - this.anchorClockSec);
    const baseSec = beatsToSeconds(this.anchorBeat, this.arrangement.tempoMap, this.speedMultiplier);
    this.currentBeat = secondsToBeats(
      baseSec + elapsedSec,
      this.arrangement.tempoMap,
      this.speedMultiplier,
    );
  }

  private tick(): void {
    if (!this.arrangement) return;
    const nowSec = this.getClockTimeSec();

    if (this.status === 'count-in') {
      const bpm = getTempoAtBeat(this.arrangement.tempoMap, this.currentBeat) * this.speedMultiplier;
      const beatsElapsed = ((nowSec - this.anchorClockSec) * bpm) / 60;
      const sig = getTimeSignatureAtBeat(this.arrangement.timeSignatures, this.currentBeat);
      const totalCountIn = sig.numerator * this.countInBars;
      const curIdx = Math.floor(beatsElapsed);
      if (curIdx > this.lastMetronomeBeatIndex && curIdx < totalCountIn) {
        this.lastMetronomeBeatIndex = curIdx;
        this.metronomeSink?.click(curIdx % sig.numerator === 0, nowSec);
      }
      this.countInRemainingBeats = Math.max(0, Math.ceil(totalCountIn - beatsElapsed));
      if (beatsElapsed >= totalCountIn) {
        this.status = 'playing';
        this.countInRemainingBeats = 0;
        this.anchorClockSec = nowSec;
        this.anchorBeat = this.currentBeat;
        this.lastScheduledBeat = this.currentBeat - 0.0001;
        this.lastMetronomeBeatIndex = -1;
        this.restoreSustainedNotesAt(this.currentBeat);
      }
      this.emit();
      return;
    }

    if (this.status !== 'playing') return;

    this.advanceBeatFromClock();
    const totalBeats = getArrangementDurationBeats(this.arrangement);

    // Loop wraparound
    if (this.loopEnabled && this.currentBeat >= this.loopEndBeat) {
      this.releaseAllActiveNotes();
      this.clearPendingTimers();
      this.firedNoteIds.clear();
      this.currentBeat = this.loopStartBeat;
      this.anchorBeat = this.loopStartBeat;
      this.anchorClockSec = nowSec;
      this.lastScheduledBeat = this.loopStartBeat - 0.0001;
      this.lastMetronomeBeatIndex = Math.floor(this.loopStartBeat) - 1;
      this.restoreSustainedNotesAt(this.currentBeat);
      this.emit();
      return;
    }

    // End of arrangement
    if (!this.loopEnabled && this.currentBeat >= totalBeats) {
      this.releaseAllActiveNotes();
      this.clearPendingTimers();
      this.status = 'stopped';
      this.currentBeat = 0;
      this.stopSchedulerLoop();
      this.emit();
      for (const fn of this.onEndedListeners) fn();
      return;
    }

    // Release expired active notes
    for (const [id, active] of this.activeNotes) {
      if (this.currentBeat >= active.endBeat) {
        this.instrument?.noteOff(active.soundedMidi, nowSec, active.sourceId);
        this.activeNotes.delete(id);
      }
    }

    // Metronome click scheduling
    if (this.metronomeEnabled && this.metronomeSink) {
      const beatIdx = Math.floor(this.currentBeat);
      if (beatIdx > this.lastMetronomeBeatIndex) {
        this.lastMetronomeBeatIndex = beatIdx;
        const sig = getTimeSignatureAtBeat(this.arrangement.timeSignatures, this.currentBeat);
        this.metronomeSink.click(beatIdx % sig.numerator === 0, nowSec);
      }
    }

    // Look-ahead note scheduling
    const nowWall = beatsToSeconds(this.currentBeat, this.arrangement.tempoMap, this.speedMultiplier);
    const horizonBeat = secondsToBeats(
      nowWall + LOOKAHEAD_SEC,
      this.arrangement.tempoMap,
      this.speedMultiplier,
    );
    const notes = getAllVisibleNotes(this.arrangement);

    for (let i = 0; i < notes.length; i++) {
      const note = notes[i]!;
      if (note.startBeat > horizonBeat) break;
      if (this.loopEnabled && note.startBeat >= this.loopEndBeat) break;
      if (note.startBeat < this.lastScheduledBeat || this.firedNoteIds.has(note.id)) continue;

      this.firedNoteIds.add(note.id);
      const onsetSec = beatsToSeconds(note.startBeat, this.arrangement.tempoMap, this.speedMultiplier);
      const delayMs = Math.max(0, (onsetSec - nowWall) * 1000);
      const soundedMidi = clamp(note.midi + this.transposeSemitones, 24, 108);
      const sourceId = `note-${note.id}`;

      const fire = () => {
        if (this.status !== 'playing') return;
        this.instrument?.noteOn(soundedMidi, note.velocity, this.getClockTimeSec(), sourceId);
        this.activeNotes.set(note.id, {
          note,
          soundedMidi,
          sourceId,
          endBeat: note.startBeat + note.durationBeats,
        });
      };

      if (delayMs <= 4) {
        fire();
      } else {
        const timer = setTimeout(() => {
          this.pendingTimers.delete(timer);
          fire();
        }, delayMs);
        this.pendingTimers.add(timer);
      }
    }

    this.lastScheduledBeat = horizonBeat;
    this.emit();
  }

  getSnapshot(): TransportSnapshot {
    const totalBeats = this.arrangement ? getArrangementDurationBeats(this.arrangement) : 0;
    const baseBpm = this.arrangement
      ? getTempoAtBeat(this.arrangement.tempoMap, this.currentBeat)
      : 90;
    const totalSeconds = this.arrangement
      ? beatsToSeconds(totalBeats, this.arrangement.tempoMap, this.speedMultiplier)
      : 0;
    const currentSeconds = this.arrangement
      ? beatsToSeconds(this.currentBeat, this.arrangement.tempoMap, this.speedMultiplier)
      : 0;

    return {
      status: this.status,
      currentBeat: this.currentBeat,
      totalBeats,
      currentSeconds,
      totalSeconds,
      speedMultiplier: this.speedMultiplier,
      bpm: Math.round(baseBpm * this.speedMultiplier),
      transposeSemitones: this.transposeSemitones,
      loopEnabled: this.loopEnabled,
      loopStartBeat: this.loopStartBeat,
      loopEndBeat: this.loopEndBeat,
      countInBars: this.countInBars,
      countInRemainingBeats: this.countInRemainingBeats,
      metronomeEnabled: this.metronomeEnabled,
      activeNoteIds: [...this.activeNotes.keys()],
      activeMidis: [...this.activeNotes.values()].map((a) => a.soundedMidi),
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const fn of this.listeners) fn(snap);
  }

  dispose(): void {
    this.stop();
    this.listeners.clear();
    this.onEndedListeners.clear();
    this.instrument = null;
  }
}
