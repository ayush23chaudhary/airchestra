/**
 * Ghost Drummer learning mode & original basic percussion exercises.
 * Zero copyrighted musical passages.
 * Never counts automatically played demonstration hits as user score.
 */

import type {
  GhostBeatStep,
  GhostExercise,
  GhostHitGrade,
  StrikeEvent,
} from '@/instruments/drums/air/types';

export const GHOST_EXERCISES: readonly GhostExercise[] = [
  {
    id: 'gd-steady-pulse',
    title: 'Steady 4-Beat Snare Pulse',
    description: 'Practice relaxed alternating downstrokes on the snare keeping even spacing.',
    bpm: 76,
    beatsPerBar: 4,
    totalBeats: 8,
    difficulty: 'beginner',
    steps: [
      { beat: 0, padId: 'snare', pieceId: 'snare', hand: 'right' },
      { beat: 1, padId: 'snare', pieceId: 'snare', hand: 'left' },
      { beat: 2, padId: 'snare', pieceId: 'snare', hand: 'right' },
      { beat: 3, padId: 'snare', pieceId: 'snare', hand: 'left' },
      { beat: 4, padId: 'snare', pieceId: 'snare', hand: 'right' },
      { beat: 5, padId: 'snare', pieceId: 'snare', hand: 'left' },
      { beat: 6, padId: 'snare', pieceId: 'snare', hand: 'right' },
      { beat: 7, padId: 'snare', pieceId: 'snare', hand: 'left' },
    ],
  },
  {
    id: 'gd-basic-rock',
    title: 'Basic Kick, Hat & Snare Pattern',
    description: 'Right hand holds steady hats while left hand hits backbeats 2 and 4.',
    bpm: 84,
    beatsPerBar: 4,
    totalBeats: 8,
    difficulty: 'beginner',
    steps: [
      { beat: 0, padId: 'hihat', pieceId: 'hihat-closed', hand: 'right' },
      { beat: 1, padId: 'snare', pieceId: 'snare', hand: 'left' },
      { beat: 2, padId: 'hihat', pieceId: 'hihat-closed', hand: 'right' },
      { beat: 3, padId: 'snare', pieceId: 'snare', hand: 'left' },
      { beat: 4, padId: 'hihat', pieceId: 'hihat-closed', hand: 'right' },
      { beat: 5, padId: 'snare', pieceId: 'snare', hand: 'left' },
      { beat: 6, padId: 'hihat', pieceId: 'hihat-closed', hand: 'right' },
      { beat: 7, padId: 'crash', pieceId: 'crash', hand: 'right' },
    ],
  },
  {
    id: 'gd-tom-walk',
    title: 'Alternating Tom Walk',
    description: 'Move comfortably across Snare → High Tom → Mid Tom → Floor Tom.',
    bpm: 88,
    beatsPerBar: 4,
    totalBeats: 8,
    difficulty: 'intermediate',
    steps: [
      { beat: 0, padId: 'snare', pieceId: 'snare', hand: 'left' },
      { beat: 1, padId: 'snare', pieceId: 'snare', hand: 'right' },
      { beat: 2, padId: 'tom-high', pieceId: 'tom-high', hand: 'left' },
      { beat: 3, padId: 'tom-high', pieceId: 'tom-high', hand: 'right' },
      { beat: 4, padId: 'tom-mid', pieceId: 'tom-mid', hand: 'left' },
      { beat: 5, padId: 'tom-mid', pieceId: 'tom-mid', hand: 'right' },
      { beat: 6, padId: 'tom-floor', pieceId: 'tom-floor', hand: 'right' },
      { beat: 7, padId: 'crash', pieceId: 'crash', hand: 'right' },
    ],
  },
];

export type GhostModeKind = 'demo' | 'follow-along' | 'wait';

export interface GhostScoreSummary {
  correct: number;
  early: number;
  late: number;
  missed: number;
  extra: number;
  avgErrorMs: number | null;
}

export function gradeTimingError(errorMs: number, windowMs = 150): GhostHitGrade {
  const abs = Math.abs(errorMs);
  if (abs <= windowMs * 0.48) return 'correct';
  if (errorMs < 0 && abs <= windowMs) return 'early';
  if (errorMs > 0 && abs <= windowMs) return 'late';
  return 'extra';
}

export class GhostDrummerSession {
  private exercise: GhostExercise = GHOST_EXERCISES[0]!;
  private mode: GhostModeKind = 'follow-along';
  private handFilter: 'both' | 'left' | 'right' = 'both';
  private bpm = 80;
  private waitIndex = 0;
  private matchedSteps = new Set<number>();
  private grades: Array<{ grade: GhostHitGrade; errorMs?: number }> = [];

  load(exercise: GhostExercise, mode: GhostModeKind, handFilter: 'both' | 'left' | 'right' = 'both'): void {
    this.exercise = exercise;
    this.mode = mode;
    this.handFilter = handFilter;
    this.bpm = exercise.bpm;
    this.reset();
  }

  getSteps(): GhostBeatStep[] {
    if (this.handFilter === 'both') return this.exercise.steps;
    return this.exercise.steps.filter((s) => s.hand === this.handFilter || s.hand === 'both');
  }

  setBpm(bpm: number): void {
    this.bpm = Math.max(40, Math.min(180, bpm));
  }

  getBpm(): number {
    return this.bpm;
  }

  getExpectedWaitStep(): GhostBeatStep | null {
    const steps = this.getSteps();
    return steps[this.waitIndex] ?? null;
  }

  /** Scores a genuine user strike against the active exercise (never called for auto demos). */
  recordUserStrike(strike: StrikeEvent, currentBeat: number): { grade: GhostHitGrade; errorMs?: number } {
    if (this.mode === 'demo') {
      return { grade: 'extra' };
    }
    const steps = this.getSteps();
    if (steps.length === 0) return { grade: 'extra' };

    if (this.mode === 'wait') {
      const target = steps[this.waitIndex];
      if (!target) return { grade: 'extra' };
      const hitMatch =
        strike.padId === target.padId || strike.pieceId === target.pieceId;
      if (hitMatch) {
        this.waitIndex = (this.waitIndex + 1) % steps.length;
        this.grades.push({ grade: 'correct', errorMs: 0 });
        return { grade: 'correct', errorMs: 0 };
      }
      this.grades.push({ grade: 'extra' });
      return { grade: 'extra' };
    }

    // Follow-along mode: find closest unmatched step within timing window
    const secPerBeat = 60 / this.bpm;
    let bestIdx = -1;
    let bestErrMs = Infinity;
    for (let i = 0; i < steps.length; i++) {
      if (this.matchedSteps.has(i)) continue;
      const s = steps[i]!;
      if (s.padId !== strike.padId && s.pieceId !== strike.pieceId) continue;
      const errMs = (currentBeat - s.beat) * secPerBeat * 1000;
      if (Math.abs(errMs) < Math.abs(bestErrMs)) {
        bestErrMs = errMs;
        bestIdx = i;
      }
    }

    if (bestIdx >= 0 && Math.abs(bestErrMs) <= 220) {
      this.matchedSteps.add(bestIdx);
      const grade = gradeTimingError(bestErrMs, 220);
      this.grades.push({ grade, errorMs: bestErrMs });
      return { grade, errorMs: bestErrMs };
    }

    this.grades.push({ grade: 'extra' });
    return { grade: 'extra' };
  }

  getSummary(): GhostScoreSummary {
    let correct = 0;
    let early = 0;
    let late = 0;
    let missed = 0;
    let extra = 0;
    const errs: number[] = [];
    for (const g of this.grades) {
      if (g.grade === 'correct') correct += 1;
      else if (g.grade === 'early') early += 1;
      else if (g.grade === 'late') late += 1;
      else if (g.grade === 'missed') missed += 1;
      else extra += 1;
      if (g.errorMs !== undefined) errs.push(Math.abs(g.errorMs));
    }
    return {
      correct,
      early,
      late,
      missed,
      extra,
      avgErrorMs: errs.length > 0 ? Math.round(errs.reduce((a, b) => a + b, 0) / errs.length) : null,
    };
  }

  reset(): void {
    this.waitIndex = 0;
    this.matchedSteps.clear();
    this.grades = [];
  }
}
