import {
  clampToViewport,
  validateStringGeometry,
  type GeometryValidationResult,
} from '@/instruments/geometry';
import {
  computeStringTuning,
  DEFAULT_TUNING_CONFIG,
  type TuningConfiguration,
} from '@/music/tuning';
import type { StringDefinition, Vector2 } from '@/types';

export type CreationTool = 'two-hand' | 'one-hand';

export type CreationState =
  | 'IDLE'
  | 'WAITING_FOR_SECOND_HAND'
  | 'PREVIEW_ACTIVE'
  | 'FIRST_ENDPOINT_RELEASED'
  | 'CONFIRMING'
  | 'COMMITTED'
  | 'CANCELLED';

export interface CreationPreview {
  state: CreationState;
  tool: CreationTool;
  start: Vector2;
  end: Vector2;
  startFrozen: boolean;
  endFrozen: boolean;
  length: number;
  midiNote: number;
  frequencyHz: number;
  label: string;
  validation: GeometryValidationResult;
  message: string;
}

export interface CreationControllerOptions {
  /** Max window (ms) waiting for second hand after first pinch in two-hand mode. */
  secondHandWindowMs?: number;
  /** Max window (ms) after first endpoint releases while second hand finishes placing. */
  confirmationWindowMs?: number;
  /** Default damping & thickness for newly created strings. */
  defaultDamping?: number;
  defaultThickness?: number;
}

const STRING_COLORS = ['#5DE4FF', '#B9F4FF', '#A78BFA'] as const;

/**
 * Deterministic state machine for Custom Studio string creation.
 * Supports two-hand pinch stretching, one-hand pinch dragging, and pointer dragging
 * through a single shared validation and tuning pipeline.
 */
export class StringCreationController {
  private tool: CreationTool = 'two-hand';
  private tuning: TuningConfiguration = { ...DEFAULT_TUNING_CONFIG };
  private state: CreationState = 'IDLE';

  private startHandId: string | null = null;
  private endHandId: string | null = null;
  private startPos: Vector2 | null = null;
  private endPos: Vector2 | null = null;
  private startFrozen = false;
  private endFrozen = false;
  private phaseStartedMs = 0;
  private lastMidi: number | null = null;
  private cancelCount = 0;
  private nextColorIdx = 0;
  private idCounter = 1;

  private readonly secondHandWindowMs: number;
  private readonly confirmationWindowMs: number;
  private readonly defaultDamping: number;
  private readonly defaultThickness: number;

  constructor(options: CreationControllerOptions = {}) {
    this.secondHandWindowMs = options.secondHandWindowMs ?? 4500;
    this.confirmationWindowMs = options.confirmationWindowMs ?? 2400;
    this.defaultDamping = options.defaultDamping ?? 2.2;
    this.defaultThickness = options.defaultThickness ?? 2.1;
  }

  setTool(tool: CreationTool): void {
    if (this.tool !== tool) {
      this.cancel();
      this.tool = tool;
    }
  }

  getTool(): CreationTool {
    return this.tool;
  }

  setTuning(tuning: TuningConfiguration): void {
    this.tuning = { ...tuning };
  }

  getState(): CreationState {
    return this.state;
  }

  getCancelCount(): number {
    return this.cancelCount;
  }

  getOwnerIds(): string[] {
    const out: string[] = [];
    if (this.startHandId) out.push(this.startHandId);
    if (this.endHandId && this.endHandId !== this.startHandId) out.push(this.endHandId);
    return out;
  }

  private colorForMidi(midiNote: number): string {
    const pc = ((midiNote % 12) + 12) % 12;
    if (pc === 0) return STRING_COLORS[0];
    if (pc === 5) return STRING_COLORS[2];
    return STRING_COLORS[this.nextColorIdx % 2 === 0 ? 1 : 0];
  }

  private buildString(start: Vector2, end: Vector2): StringDefinition {
    const tuned = computeStringTuning(start, end, this.tuning, { previousMidiNote: this.lastMidi });
    const id = `custom-${Date.now().toString(36)}-${this.idCounter++}`;
    this.nextColorIdx += 1;
    return {
      id,
      start: { ...start },
      end: { ...end },
      midiNote: tuned.midiNote,
      label: tuned.label,
      damping: this.defaultDamping,
      gain: 0.96,
      thickness: this.defaultThickness,
      color: this.colorForMidi(tuned.midiNote),
      enabled: true,
      muted: false,
    };
  }

  getPreview(existingStrings: readonly StringDefinition[]): CreationPreview | null {
    if (
      this.state === 'IDLE' ||
      this.state === 'COMMITTED' ||
      this.state === 'CANCELLED' ||
      !this.startPos
    ) {
      return null;
    }
    const end = this.endPos ?? this.startPos;
    const validation = validateStringGeometry(this.startPos, end, existingStrings);
    const tuned = computeStringTuning(this.startPos, end, this.tuning, {
      previousMidiNote: this.lastMidi,
    });
    this.lastMidi = tuned.midiNote;

    const message =
      this.state === 'WAITING_FOR_SECOND_HAND'
        ? 'Pinch with your other hand'
        : !validation.valid
          ? (validation.reason ?? 'Invalid placement')
          : this.state === 'FIRST_ENDPOINT_RELEASED'
            ? 'Release other hand to place string'
            : 'Release to place string';

    return {
      state: this.state,
      tool: this.tool,
      start: { ...this.startPos },
      end: { ...end },
      startFrozen: this.startFrozen,
      endFrozen: this.endFrozen,
      length: validation.length,
      midiNote: tuned.midiNote,
      frequencyHz: tuned.frequencyHz,
      label: tuned.label,
      validation,
      message,
    };
  }

  /** Checks time-based waiting windows. */
  tick(timestampMs: number): void {
    if (
      this.state === 'WAITING_FOR_SECOND_HAND' &&
      timestampMs - this.phaseStartedMs > this.secondHandWindowMs
    ) {
      this.cancel();
    } else if (
      this.state === 'FIRST_ENDPOINT_RELEASED' &&
      timestampMs - this.phaseStartedMs > this.confirmationWindowMs
    ) {
      this.cancel();
    }
  }

  handlePinchStarted(
    actorId: string,
    pos: Vector2,
    timestampMs: number,
    effectiveTool: CreationTool = this.tool,
  ): void {
    const clamped = clampToViewport(pos);

    if (effectiveTool === 'one-hand') {
      if (this.state !== 'IDLE' && this.state !== 'COMMITTED' && this.state !== 'CANCELLED') {
        return;
      }
      this.startHandId = actorId;
      this.endHandId = actorId;
      this.startPos = clamped;
      this.endPos = clamped;
      this.startFrozen = true;
      this.endFrozen = false;
      this.state = 'PREVIEW_ACTIVE';
      this.phaseStartedMs = timestampMs;
      this.lastMidi = null;
      return;
    }

    // Two-hand creation
    if (this.state === 'IDLE' || this.state === 'COMMITTED' || this.state === 'CANCELLED') {
      this.startHandId = actorId;
      this.endHandId = null;
      this.startPos = clamped;
      this.endPos = clamped;
      this.startFrozen = false;
      this.endFrozen = false;
      this.state = 'WAITING_FOR_SECOND_HAND';
      this.phaseStartedMs = timestampMs;
      this.lastMidi = null;
      return;
    }

    if (this.state === 'WAITING_FOR_SECOND_HAND' && actorId !== this.startHandId) {
      this.endHandId = actorId;
      this.endPos = clamped;
      this.endFrozen = false;
      this.state = 'PREVIEW_ACTIVE';
      this.phaseStartedMs = timestampMs;
    }
  }

  handlePinchMoved(actorId: string, pos: Vector2): void {
    const clamped = clampToViewport(pos);
    if (this.state === 'WAITING_FOR_SECOND_HAND' && actorId === this.startHandId) {
      this.startPos = clamped;
      this.endPos = clamped;
      return;
    }
    if (this.state === 'PREVIEW_ACTIVE' || this.state === 'FIRST_ENDPOINT_RELEASED') {
      if (this.startHandId === this.endHandId && actorId === this.endHandId) {
        // One-hand / pointer drag: start stays anchored, end follows.
        this.endPos = clamped;
        return;
      }
      if (actorId === this.startHandId && !this.startFrozen) {
        this.startPos = clamped;
      } else if (actorId === this.endHandId && !this.endFrozen) {
        this.endPos = clamped;
      }
    }
  }

  handlePinchEnded(
    actorId: string,
    pos: Vector2,
    timestampMs: number,
    existingStrings: readonly StringDefinition[],
  ): { committed: StringDefinition | null; cancelled: boolean } {
    const clamped = clampToViewport(pos);

    // One-hand / pointer drag finishes on single release.
    if (
      this.state === 'PREVIEW_ACTIVE' &&
      this.startHandId === actorId &&
      this.endHandId === actorId &&
      this.startPos
    ) {
      this.endPos = clamped;
      return this.tryCommit(existingStrings);
    }

    if (this.state === 'WAITING_FOR_SECOND_HAND' && actorId === this.startHandId) {
      this.cancel();
      return { committed: null, cancelled: true };
    }

    if (this.state === 'PREVIEW_ACTIVE') {
      if (actorId === this.startHandId) {
        this.startPos = clamped;
        this.startFrozen = true;
        this.state = 'FIRST_ENDPOINT_RELEASED';
        this.phaseStartedMs = timestampMs;
        return { committed: null, cancelled: false };
      }
      if (actorId === this.endHandId) {
        this.endPos = clamped;
        this.endFrozen = true;
        this.state = 'FIRST_ENDPOINT_RELEASED';
        this.phaseStartedMs = timestampMs;
        return { committed: null, cancelled: false };
      }
    }

    if (this.state === 'FIRST_ENDPOINT_RELEASED') {
      if (actorId === this.startHandId && !this.startFrozen) {
        this.startPos = clamped;
        this.startFrozen = true;
        return this.tryCommit(existingStrings);
      }
      if (actorId === this.endHandId && !this.endFrozen) {
        this.endPos = clamped;
        this.endFrozen = true;
        return this.tryCommit(existingStrings);
      }
    }

    return { committed: null, cancelled: false };
  }

  private tryCommit(existingStrings: readonly StringDefinition[]): {
    committed: StringDefinition | null;
    cancelled: boolean;
  } {
    if (!this.startPos || !this.endPos) {
      this.cancel();
      return { committed: null, cancelled: true };
    }
    const validation = validateStringGeometry(this.startPos, this.endPos, existingStrings);
    if (!validation.valid) {
      this.cancel();
      return { committed: null, cancelled: true };
    }
    const created = this.buildString(this.startPos, this.endPos);
    this.clearPointers();
    this.state = 'COMMITTED';
    return { committed: created, cancelled: false };
  }

  handleTrackingCancelled(actorId: string): boolean {
    if (actorId === this.startHandId || actorId === this.endHandId) {
      this.cancel();
      return true;
    }
    return false;
  }

  cancel(): void {
    const wasActive =
      this.state !== 'IDLE' && this.state !== 'COMMITTED' && this.state !== 'CANCELLED';
    if (wasActive) {
      this.cancelCount += 1;
    }
    this.clearPointers();
    this.state = 'CANCELLED';
  }

  reset(): void {
    this.clearPointers();
    this.state = 'IDLE';
  }

  private clearPointers(): void {
    this.startHandId = null;
    this.endHandId = null;
    this.startPos = null;
    this.endPos = null;
    this.startFrozen = false;
    this.endFrozen = false;
    this.lastMidi = null;
  }
}
