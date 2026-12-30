/**
 * Riyaz Studio Practice Mode Engine.
 * Supports:
 * - LISTEN (passive playback — NEVER counted toward practice scores)
 * - SING ALONG (accompaniment + optional vocal pitch tracking)
 * - GUIDED PLAY (real-time playback with illuminated target keys/strings + timing grading)
 * - WAIT FOR ME (pauses at each chord/note onset until user plays the required notes)
 *
 * Also manages Progressive Tempo advancement rules.
 */

import type {
  PracticeActivityMode,
  PracticeInputKind,
  PracticeNoteAttempt,
  PracticeSessionRecord,
} from '@/music/library/libraryStorage';
import {
  getAllVisibleNotes,
  groupNotesByOnset,
  type MusicArrangement,
  type NoteOnsetGroup,
} from '@/music/timeline/types';
import { clamp } from '@/utils/math';

export interface ProgressiveTempoConfig {
  enabled: boolean;
  startBpm: number;
  targetBpm: number;
  stepBpm: number;
  requiredReps: number;
  accuracyThresholdPct: number;
}

export const DEFAULT_PROGRESSIVE_TEMPO: ProgressiveTempoConfig = {
  enabled: false,
  startBpm: 72,
  targetBpm: 112,
  stepBpm: 6,
  requiredReps: 2,
  accuracyThresholdPct: 85,
};

export interface WaitForMeSnapshot {
  groupIndex: number;
  totalGroups: number;
  expectedMidis: number[];
  matchedMidis: number[];
  currentBeat: number;
  completed: boolean;
  lastOutcome: 'hit' | 'miss' | 'skip' | null;
  repsCompleted: number;
  currentTempoBpm: number;
  progressiveMessage: string | null;
}

export interface PracticeLiveStats {
  notesAttempted: number;
  notesCorrect: number;
  notesMissed: number;
  extraNotes: number;
  accuracyPct: number;
  avgTimingErrorMs: number | null;
  avgCentsDeviation: number | null;
  missedNotesMidi: number[];
}

export class RiyazPracticeController {
  private mode: PracticeActivityMode = 'listen';
  private inputKind: PracticeInputKind = 'keyboard';
  private groups: NoteOnsetGroup[] = [];
  private transposeSemitones = 0;
  private groupIndex = 0;
  private matchedMidis = new Set<number>();
  private completed = false;
  private lastOutcome: 'hit' | 'miss' | 'skip' | null = null;
  private startedAtIso = new Date().toISOString();
  private startedMs = Date.now();
  private attempts: PracticeNoteAttempt[] = [];
  private progressive: ProgressiveTempoConfig = { ...DEFAULT_PROGRESSIVE_TEMPO };
  private currentTempoBpm = 80;
  private repsCompleted = 0;
  private progressiveMessage: string | null = null;
  private chordToleranceMs = 220;
  private firstChordHitMs: number | null = null;
  private matchedInChordWindow = new Set<number>();

  loadArrangement(arrangement: MusicArrangement, transposeSemitones = 0): void {
    const notes = getAllVisibleNotes(arrangement);
    this.groups = groupNotesByOnset(notes);
    this.transposeSemitones = transposeSemitones;
    const baseBpm = arrangement.tempoMap[0]?.bpm ?? 80;
    this.currentTempoBpm = this.progressive.enabled ? this.progressive.startBpm : baseBpm;
    this.resetProgress();
  }

  setMode(mode: PracticeActivityMode): void {
    this.mode = mode;
    this.resetProgress();
  }

  getMode(): PracticeActivityMode {
    return this.mode;
  }

  setInputKind(kind: PracticeInputKind): void {
    this.inputKind = kind;
  }

  setTranspose(semitones: number): void {
    this.transposeSemitones = Math.round(clamp(semitones, -12, 12));
    this.matchedMidis.clear();
  }

  setProgressiveTempo(cfg: ProgressiveTempoConfig): void {
    this.progressive = { ...cfg };
    if (cfg.enabled) {
      this.currentTempoBpm = cfg.startBpm;
    }
  }

  getProgressiveTempo(): ProgressiveTempoConfig {
    return this.progressive;
  }

  getCurrentTempoBpm(): number {
    return this.currentTempoBpm;
  }

  resetProgress(): void {
    this.groupIndex = 0;
    this.matchedMidis.clear();
    this.matchedInChordWindow.clear();
    this.firstChordHitMs = null;
    this.completed = false;
    this.lastOutcome = null;
    this.attempts = [];
    this.startedAtIso = new Date().toISOString();
    this.startedMs = Date.now();
    this.progressiveMessage = null;
  }

  /**
   * Handles a genuine manual user note input (never automatic playback!).
   * Returns whether the note matched an expected note in the active mode.
   */
  recordUserNote(
    midi: number,
    options?: { timingErrorMs?: number; centsDeviation?: number; nowMs?: number },
  ): { matched: boolean; advanced: boolean; completedRep: boolean } {
    if (this.mode === 'listen') {
      // Passive listening NEVER scores user input.
      return { matched: false, advanced: false, completedRep: false };
    }

    const nowMs = options?.nowMs ?? Date.now();
    const expectedGroup = this.groups[this.groupIndex];
    if (!expectedGroup || this.completed) {
      return { matched: false, advanced: false, completedRep: false };
    }

    const expectedMidis = expectedGroup.notes.map((n) =>
      clamp(n.midi + this.transposeSemitones, 24, 108),
    );
    const uniqueExpected = [...new Set(expectedMidis)];

    if (this.mode === 'wait-for-me') {
      const normalized = Math.round(midi);
      // Allow exact MIDI match OR octave-equivalent check if pitch class matches?
      // Stick to exact MIDI match for accuracy, clearly showing target key/octave.
      if (uniqueExpected.includes(normalized)) {
        if (this.firstChordHitMs === null || nowMs - this.firstChordHitMs > this.chordToleranceMs) {
          this.firstChordHitMs = nowMs;
          this.matchedInChordWindow.clear();
        }
        this.matchedInChordWindow.add(normalized);
        this.matchedMidis.add(normalized);
        this.attempts.push({
          midi: normalized,
          expectedBeat: expectedGroup.beat,
          outcome: 'correct',
          timingErrorMs: options?.timingErrorMs,
          centsDeviation: options?.centsDeviation,
        });
        this.lastOutcome = 'hit';

        const allMatched = uniqueExpected.every((m) => this.matchedMidis.has(m));
        if (allMatched) {
          this.groupIndex += 1;
          this.matchedMidis.clear();
          this.matchedInChordWindow.clear();
          this.firstChordHitMs = null;

          if (this.groupIndex >= this.groups.length) {
            this.completed = true;
            this.evaluateRepCompletion();
            return { matched: true, advanced: true, completedRep: true };
          }
          return { matched: true, advanced: true, completedRep: false };
        }
        return { matched: true, advanced: false, completedRep: false };
      } else {
        this.attempts.push({
          midi: normalized,
          expectedBeat: expectedGroup.beat,
          outcome: 'extra',
        });
        this.lastOutcome = 'miss';
        return { matched: false, advanced: false, completedRep: false };
      }
    }

    // GUIDED PLAY or SING ALONG: match against nearest expected pitch
    const normalized = Math.round(midi);
    const isHit = uniqueExpected.includes(normalized);
    this.attempts.push({
      midi: normalized,
      expectedBeat: expectedGroup.beat,
      outcome: isHit ? 'correct' : 'extra',
      timingErrorMs: options?.timingErrorMs,
      centsDeviation: options?.centsDeviation,
    });
    this.lastOutcome = isHit ? 'hit' : 'miss';
    if (isHit && this.groupIndex < this.groups.length - 1) {
      this.groupIndex += 1;
    }
    return { matched: isHit, advanced: isHit, completedRep: false };
  }

  recordVocalPitchSample(
    detectedMidi: number,
    expectedMidi: number,
    centsDeviation: number,
    expectedBeat: number,
  ): void {
    if (this.mode !== 'sing-along') return;
    const withinHalfSemitone = Math.abs(centsDeviation) <= 45;
    this.attempts.push({
      midi: Math.round(detectedMidi),
      expectedBeat,
      outcome: withinHalfSemitone ? 'correct' : 'missed',
      centsDeviation,
    });
    void expectedMidi;
  }

  skipCurrentGroup(): void {
    if (this.mode !== 'wait-for-me' || this.completed) return;
    const group = this.groups[this.groupIndex];
    if (group) {
      for (const n of group.notes) {
        this.attempts.push({
          midi: clamp(n.midi + this.transposeSemitones, 24, 108),
          expectedBeat: group.beat,
          outcome: 'missed',
        });
      }
    }
    this.groupIndex += 1;
    this.matchedMidis.clear();
    this.lastOutcome = 'skip';
    if (this.groupIndex >= this.groups.length) {
      this.completed = true;
      this.evaluateRepCompletion();
    }
  }

  retryCurrent(): void {
    this.groupIndex = 0;
    this.matchedMidis.clear();
    this.completed = false;
    this.lastOutcome = null;
    this.progressiveMessage = null;
  }

  private evaluateRepCompletion(): void {
    this.repsCompleted += 1;
    const stats = this.getLiveStats();
    if (!this.progressive.enabled) return;

    if (
      stats.accuracyPct >= this.progressive.accuracyThresholdPct &&
      this.repsCompleted >= this.progressive.requiredReps
    ) {
      const nextBpm = Math.min(
        this.progressive.targetBpm,
        this.currentTempoBpm + this.progressive.stepBpm,
      );
      if (nextBpm > this.currentTempoBpm) {
        this.progressiveMessage = `Accuracy ${stats.accuracyPct}% met threshold — tempo increased to ${nextBpm} BPM.`;
        this.currentTempoBpm = nextBpm;
        this.repsCompleted = 0;
      } else {
        this.progressiveMessage = `Target tempo ${this.progressive.targetBpm} BPM reached at ${stats.accuracyPct}% accuracy.`;
      }
    } else if (stats.accuracyPct < this.progressive.accuracyThresholdPct) {
      this.progressiveMessage = `Rep complete (${stats.accuracyPct}%). Reach ${this.progressive.accuracyThresholdPct}% to step up tempo.`;
    } else {
      this.progressiveMessage = `Great rep (${stats.accuracyPct}%). ${this.progressive.requiredReps - this.repsCompleted} more to advance tempo.`;
    }
  }

  getWaitSnapshot(): WaitForMeSnapshot {
    const group = this.groups[this.groupIndex];
    const expectedMidis = group
      ? [...new Set(group.notes.map((n) => clamp(n.midi + this.transposeSemitones, 24, 108)))]
      : [];
    return {
      groupIndex: this.groupIndex,
      totalGroups: this.groups.length,
      expectedMidis,
      matchedMidis: [...this.matchedMidis],
      currentBeat: group?.beat ?? 0,
      completed: this.completed,
      lastOutcome: this.lastOutcome,
      repsCompleted: this.repsCompleted,
      currentTempoBpm: this.currentTempoBpm,
      progressiveMessage: this.progressiveMessage,
    };
  }

  getLiveStats(): PracticeLiveStats {
    let correct = 0;
    let missed = 0;
    let extra = 0;
    const timings: number[] = [];
    const cents: number[] = [];
    const missedMidiSet: number[] = [];

    for (const a of this.attempts) {
      if (a.outcome === 'correct') correct += 1;
      else if (a.outcome === 'missed') {
        missed += 1;
        missedMidiSet.push(a.midi);
      } else {
        extra += 1;
      }
      if (a.timingErrorMs !== undefined && Number.isFinite(a.timingErrorMs)) {
        timings.push(Math.abs(a.timingErrorMs));
      }
      if (a.centsDeviation !== undefined && Number.isFinite(a.centsDeviation)) {
        cents.push(Math.abs(a.centsDeviation));
      }
    }

    const attempted = correct + missed + extra;
    const denom = correct + missed;
    const accuracyPct = denom > 0 ? Math.round((correct / denom) * 100) : attempted > 0 ? Math.round((correct / attempted) * 100) : 0;

    return {
      notesAttempted: attempted,
      notesCorrect: correct,
      notesMissed: missed,
      extraNotes: extra,
      accuracyPct,
      avgTimingErrorMs:
        timings.length > 0 ? Math.round(timings.reduce((s, v) => s + v, 0) / timings.length) : null,
      avgCentsDeviation:
        cents.length > 0 ? Math.round(cents.reduce((s, v) => s + v, 0) / cents.length) : null,
      missedNotesMidi: missedMidiSet,
    };
  }

  buildSessionRecord(params: {
    arrangement: MusicArrangement;
    instrumentId: string;
    speedMultiplier: number;
  }): PracticeSessionRecord {
    const endedAt = new Date().toISOString();
    const durationSec = Math.max(1, Math.round((Date.now() - this.startedMs) / 1000));
    const stats = this.getLiveStats();
    const countsTowardScore = this.mode !== 'listen' && stats.notesAttempted > 0;

    return {
      id: `sess-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)}`,
      arrangementId: params.arrangement.id,
      arrangementTitle: params.arrangement.title,
      instrumentId: params.instrumentId,
      mode: this.mode,
      inputKind: this.mode === 'listen' ? 'listening' : this.inputKind,
      startedAt: this.startedAtIso,
      endedAt,
      durationSec,
      tempoBpm: this.currentTempoBpm,
      speedMultiplier: params.speedMultiplier,
      transposeSemitones: this.transposeSemitones,
      notesAttempted: stats.notesAttempted,
      notesCorrect: stats.notesCorrect,
      notesMissed: stats.notesMissed,
      extraNotes: stats.extraNotes,
      avgTimingErrorMs: stats.avgTimingErrorMs,
      avgCentsDeviation: stats.avgCentsDeviation,
      missedNotesMidi: stats.missedNotesMidi,
      countsTowardScore,
    };
  }
}
