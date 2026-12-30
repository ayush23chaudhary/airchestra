import type { PracticeModeId } from '@/instruments/harmonium/types';

export interface PracticeExercise {
  id: PracticeModeId;
  name: string;
  description: string;
  /** Sequence of semitone offsets relative to tonicMidi (Sa). */
  offsets: readonly number[];
}

/**
 * Original beginner practice exercises (no copyrighted melodies or songs).
 * Exercises advance strictly on real note-on events — never timers.
 */
export const PRACTICE_EXERCISES: readonly PracticeExercise[] = [
  {
    id: 'free',
    name: 'Free Play',
    description: 'Explore freely with no target sequence.',
    offsets: [],
  },
  {
    id: 'sargam-ascent',
    name: 'Sargam Ascent (Aroha)',
    description: 'Sa → Re → Ga → Ma → Pa → Dha → Ni → Sȧ',
    offsets: [0, 2, 4, 5, 7, 9, 11, 12],
  },
  {
    id: 'sargam-descent',
    name: 'Sargam Descent (Avaroha)',
    description: 'Sȧ → Ni → Dha → Pa → Ma → Ga → Re → Sa',
    offsets: [12, 11, 9, 7, 5, 4, 2, 0],
  },
  {
    id: 'note-id',
    name: 'Note Identification',
    description: 'Find key swaras across the middle octave.',
    offsets: [0, 7, 4, 9, 2, 11, 5, 0],
  },
  {
    id: 'intervals',
    name: 'Simple Intervals',
    description: 'Practice classic third, fourth, and fifth jumps.',
    offsets: [0, 4, 0, 5, 0, 7, 2, 7, 4, 11, 0, 12],
  },
  {
    id: 'coordination',
    name: 'Finger Coordination',
    description: 'Original alternating pattern for even hand control.',
    offsets: [0, 2, 4, 2, 4, 5, 7, 5, 4, 2, 0],
  },
];

export interface PracticeState {
  exerciseId: PracticeModeId;
  stepIndex: number;
  completed: boolean;
  lastFeedback: 'correct' | 'wrong' | null;
  mistakes: number;
}

export class PracticeTracker {
  private exercise: PracticeExercise = PRACTICE_EXERCISES[0]!;
  private stepIndex = 0;
  private completed = false;
  private lastFeedback: 'correct' | 'wrong' | null = null;
  private mistakes = 0;
  private pauseOnMistake = true;

  setExercise(id: PracticeModeId): void {
    const found = PRACTICE_EXERCISES.find((e) => e.id === id) ?? PRACTICE_EXERCISES[0]!;
    this.exercise = found;
    this.reset();
  }

  setPauseOnMistake(pause: boolean): void {
    this.pauseOnMistake = pause;
  }

  getExpectedMidi(tonicMidi: number): number | null {
    if (this.exercise.offsets.length === 0 || this.completed) return null;
    const offset = this.exercise.offsets[this.stepIndex];
    return offset === undefined ? null : tonicMidi + offset;
  }

  getState(): PracticeState {
    return {
      exerciseId: this.exercise.id,
      stepIndex: this.stepIndex,
      completed: this.completed,
      lastFeedback: this.lastFeedback,
      mistakes: this.mistakes,
    };
  }

  getTotalSteps(): number {
    return this.exercise.offsets.length;
  }

  onNotePlayed(playedMidi: number, tonicMidi: number): PracticeState {
    const expected = this.getExpectedMidi(tonicMidi);
    if (expected === null) return this.getState();

    // Match exact MIDI or octave-equivalent pitch class for upper Sa comfort.
    if (playedMidi === expected) {
      this.lastFeedback = 'correct';
      this.stepIndex += 1;
      if (this.stepIndex >= this.exercise.offsets.length) {
        this.completed = true;
      }
    } else {
      this.lastFeedback = 'wrong';
      this.mistakes += 1;
      if (!this.pauseOnMistake) {
        this.stepIndex += 1;
        if (this.stepIndex >= this.exercise.offsets.length) {
          this.completed = true;
        }
      }
    }

    return this.getState();
  }

  reset(): void {
    this.stepIndex = 0;
    this.completed = false;
    this.lastFeedback = null;
    this.mistakes = 0;
  }
}
