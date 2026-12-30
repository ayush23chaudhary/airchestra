import {
  clampToViewport,
  hitTestStrings,
  translateStringWithinBounds,
  validateStringGeometry,
} from '@/instruments/geometry';
import {
  computeStringTuning,
  DEFAULT_TUNING_CONFIG,
  type TuningConfiguration,
} from '@/music/tuning';
import type { StringDefinition, Vector2 } from '@/types';
import { clamp } from '@/utils/math';

export type EditOperationKind = 'endpoint-start' | 'endpoint-end' | 'translate';

export interface ActiveEditState {
  ownerId: string;
  stringId: string;
  kind: EditOperationKind;
  original: StringDefinition;
  current: StringDefinition;
  anchorPos: Vector2;
  valid: boolean;
  validationMessage?: string;
  inDeleteZone: boolean;
  deleteHoldProgress: number;
}

export interface DeleteZoneBounds {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

export const DEFAULT_DELETE_ZONE: DeleteZoneBounds = {
  xMin: 0.36,
  xMax: 0.64,
  yMin: 0.02,
  yMax: 0.14,
};

/**
 * Pure Edit Mode interaction controller supporting:
 * - Deterministic selection (endpoint priority over body).
 * - Endpoint dragging with real-time dynamic tuning.
 * - Whole-string translation preserving separation, angle, and pitch.
 * - Strict single-owner locking (no ownership transfer during tracking ambiguity).
 * - Deliberate deletion zone requiring hold duration + intentional release.
 */
export class StringEditController {
  private selectedId: string | null = null;
  private active: ActiveEditState | null = null;
  private deleteZoneEnteredMs: number | null = null;
  private tuning: TuningConfiguration = { ...DEFAULT_TUNING_CONFIG };
  private readonly deleteHoldMs: number;
  private readonly deleteZone: DeleteZoneBounds;

  constructor(options: { deleteHoldMs?: number; deleteZone?: DeleteZoneBounds } = {}) {
    this.deleteHoldMs = options.deleteHoldMs ?? 700;
    this.deleteZone = options.deleteZone ?? DEFAULT_DELETE_ZONE;
  }

  setTuning(tuning: TuningConfiguration): void {
    this.tuning = { ...tuning };
  }

  getSelectedId(): string | null {
    return this.selectedId;
  }

  setSelectedId(id: string | null): void {
    this.selectedId = id;
  }

  getActiveEdit(): ActiveEditState | null {
    return this.active;
  }

  getOwnerId(): string | null {
    return this.active?.ownerId ?? null;
  }

  isInDeleteZone(pt: Vector2): boolean {
    return (
      pt.x >= this.deleteZone.xMin &&
      pt.x <= this.deleteZone.xMax &&
      pt.y >= this.deleteZone.yMin &&
      pt.y <= this.deleteZone.yMax
    );
  }

  handleGrabStart(
    ownerId: string,
    point: Vector2,
    strings: readonly StringDefinition[],
    options: { endpointRadius?: number; bodyRadius?: number } = {},
  ): boolean {
    // Strict ownership lock: do not steal an active drag from another hand/pointer.
    if (this.active) return false;

    const hit = hitTestStrings(point, strings, {
      endpointRadius: options.endpointRadius,
      bodyRadius: options.bodyRadius,
      selectedId: this.selectedId,
    });
    if (!hit) {
      this.selectedId = null;
      return false;
    }

    const target = strings.find((s) => s.id === hit.stringId);
    if (!target) return false;

    this.selectedId = target.id;
    const clone: StringDefinition = {
      ...target,
      start: { ...target.start },
      end: { ...target.end },
    };
    this.active = {
      ownerId,
      stringId: target.id,
      kind:
        hit.kind === 'endpoint'
          ? hit.endpoint === 'start'
            ? 'endpoint-start'
            : 'endpoint-end'
          : 'translate',
      original: clone,
      current: {
        ...clone,
        start: { ...clone.start },
        end: { ...clone.end },
      },
      anchorPos: { ...point },
      valid: true,
      inDeleteZone: false,
      deleteHoldProgress: 0,
    };
    this.deleteZoneEnteredMs = null;
    return true;
  }

  handleGrabMove(
    ownerId: string,
    point: Vector2,
    timestampMs: number,
    strings: readonly StringDefinition[],
  ): ActiveEditState | null {
    if (!this.active || this.active.ownerId !== ownerId) return null;

    const op = this.active;
    const clamped = clampToViewport(point);

    if (op.kind === 'endpoint-start' || op.kind === 'endpoint-end') {
      const nextStart = op.kind === 'endpoint-start' ? clamped : op.original.start;
      const nextEnd = op.kind === 'endpoint-end' ? clamped : op.original.end;
      const validation = validateStringGeometry(nextStart, nextEnd, strings, {
        ignoreId: op.stringId,
      });
      op.current.start = { ...nextStart };
      op.current.end = { ...nextEnd };
      op.valid = validation.valid;
      op.validationMessage = validation.reason;

      if (validation.valid && this.tuning.mode !== 'manual') {
        const tuned = computeStringTuning(nextStart, nextEnd, this.tuning, {
          previousMidiNote: op.current.midiNote,
        });
        op.current.midiNote = tuned.midiNote;
        op.current.label = tuned.label;
      }
      op.inDeleteZone = false;
      op.deleteHoldProgress = 0;
      this.deleteZoneEnteredMs = null;
    } else {
      const delta = {
        x: point.x - op.anchorPos.x,
        y: point.y - op.anchorPos.y,
      };
      const translated = translateStringWithinBounds(op.original.start, op.original.end, delta);
      op.current.start = translated.start;
      op.current.end = translated.end;
      op.valid = true;
      op.validationMessage = undefined;

      // Deliberate delete zone applies only to whole-string drags.
      if (this.isInDeleteZone(point)) {
        if (this.deleteZoneEnteredMs === null) {
          this.deleteZoneEnteredMs = timestampMs;
        }
        op.inDeleteZone = true;
        op.deleteHoldProgress = clamp(
          (timestampMs - this.deleteZoneEnteredMs) / this.deleteHoldMs,
          0,
          1,
        );
      } else {
        op.inDeleteZone = false;
        op.deleteHoldProgress = 0;
        this.deleteZoneEnteredMs = null;
      }
    }

    return op;
  }

  handleGrabEnd(
    ownerId: string,
    timestampMs: number,
  ): {
    action: 'commit' | 'delete' | 'cancel' | 'none';
    updated?: StringDefinition;
    original?: StringDefinition;
    deletedId?: string;
  } {
    if (!this.active || this.active.ownerId !== ownerId) {
      return { action: 'none' };
    }

    const op = this.active;
    this.active = null;
    const heldMs =
      this.deleteZoneEnteredMs !== null ? timestampMs - this.deleteZoneEnteredMs : 0;
    this.deleteZoneEnteredMs = null;

    if (op.kind === 'translate' && op.inDeleteZone && heldMs >= this.deleteHoldMs) {
      this.selectedId = null;
      return { action: 'delete', deletedId: op.stringId, original: op.original };
    }

    if (!op.valid) {
      return { action: 'cancel', original: op.original };
    }

    const moved =
      Math.hypot(
        op.current.start.x - op.original.start.x,
        op.current.start.y - op.original.start.y,
      ) > 0.002 ||
      Math.hypot(
        op.current.end.x - op.original.end.x,
        op.current.end.y - op.original.end.y,
      ) > 0.002;

    if (!moved) {
      return { action: 'cancel', original: op.original };
    }

    return { action: 'commit', updated: op.current, original: op.original };
  }

  cancel(ownerId?: string): StringDefinition | null {
    if (!this.active) return null;
    if (ownerId && this.active.ownerId !== ownerId) return null;
    const orig = this.active.original;
    this.active = null;
    this.deleteZoneEnteredMs = null;
    return orig;
  }

  reset(): void {
    this.active = null;
    this.selectedId = null;
    this.deleteZoneEnteredMs = null;
  }
}
