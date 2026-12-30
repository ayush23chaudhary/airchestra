import { PinchDetector, type PinchConfig, type PinchState } from '@/engines/gesture/PinchDetector';
import type { Handedness, TrackedHand } from '@/engines/tracking/HandIdentityTracker';
import type { Vector2 } from '@/types';

export type GestureEventType =
  | 'HAND_APPEARED'
  | 'HAND_UPDATED'
  | 'HAND_LOST'
  | 'PINCH_STARTED'
  | 'PINCH_MOVED'
  | 'PINCH_ENDED'
  | 'PINCH_CANCELLED';

export interface GestureEvent {
  type: GestureEventType;
  handId: string;
  handedness: Handedness;
  timestamp: number;
  /** Pinch midpoint for pinch events; index fingertip for hand updates. */
  position: Vector2;
  indexTip: Vector2;
  pinchState: PinchState;
  pinchProgress: number;
  rawPinchRatio: number;
  filteredPinchRatio: number;
  palmScale: number;
}

export interface HandGestureDiagnostic {
  handId: string;
  handedness: Handedness;
  handednessConfidence: number;
  pinchState: PinchState;
  rawPinchRatio: number;
  filteredPinchRatio: number;
  pinchProgress: number;
}

/**
 * Pure semantic gesture recognition engine.
 * Converts persistently tracked hands into typed GestureEvents with zero dependency
 * on audio, rendering, React, or instrument storage.
 */
export class GestureEngine {
  private readonly detectors = new Map<string, PinchDetector>();
  private readonly lastHands = new Map<string, TrackedHand>();
  private readonly lastDiagnostics = new Map<string, HandGestureDiagnostic>();
  private pinchConfig: Partial<PinchConfig> = {};
  private readonly listeners = new Set<(event: GestureEvent) => void>();

  constructor(initialPinchConfig: Partial<PinchConfig> = {}) {
    this.pinchConfig = { ...initialPinchConfig };
  }

  onEvent(listener: (event: GestureEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  setPinchConfig(patch: Partial<PinchConfig>): void {
    this.pinchConfig = { ...this.pinchConfig, ...patch };
    for (const detector of this.detectors.values()) {
      detector.setConfig(patch);
    }
  }

  getPinchConfig(): Partial<PinchConfig> {
    return { ...this.pinchConfig };
  }

  getHandDiagnostics(): HandGestureDiagnostic[] {
    return Array.from(this.lastDiagnostics.values());
  }

  private emit(event: GestureEvent, out: GestureEvent[]): void {
    out.push(event);
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  processFrame(
    hands: readonly TrackedHand[],
    lostIds: readonly string[],
    ambiguousIds: readonly string[],
    timestampMs: number,
  ): GestureEvent[] {
    const events: GestureEvent[] = [];

    // Cancel & clean up lost or ambiguous hands without emitting intentional PINCH_ENDED.
    const dropIds = new Set<string>([...lostIds, ...ambiguousIds]);
    for (const id of dropIds) {
      const detector = this.detectors.get(id);
      const prev = this.lastHands.get(id);
      if (detector) {
        const res = detector.notifyLost();
        if (res.transitioned === 'cancelled' && prev) {
          this.emit(
            {
              type: 'PINCH_CANCELLED',
              handId: id,
              handedness: prev.handedness,
              timestamp: timestampMs,
              position: prev.pinchPoint,
              indexTip: prev.indexTip,
              pinchState: 'TRACKING_LOST',
              pinchProgress: 0,
              rawPinchRatio: res.rawRatio,
              filteredPinchRatio: res.filteredRatio,
              palmScale: prev.palmScale,
            },
            events,
          );
        }
      }
      if (lostIds.includes(id)) {
        if (prev) {
          this.emit(
            {
              type: 'HAND_LOST',
              handId: id,
              handedness: prev.handedness,
              timestamp: timestampMs,
              position: prev.indexTip,
              indexTip: prev.indexTip,
              pinchState: 'TRACKING_LOST',
              pinchProgress: 0,
              rawPinchRatio: prev.rawPinchRatio,
              filteredPinchRatio: prev.rawPinchRatio,
              palmScale: prev.palmScale,
            },
            events,
          );
        }
        this.detectors.delete(id);
        this.lastHands.delete(id);
        this.lastDiagnostics.delete(id);
      }
    }

    // Process active hands.
    for (let i = 0; i < hands.length; i++) {
      const hand = hands[i]!;
      const isNew = !this.detectors.has(hand.id);
      let detector = this.detectors.get(hand.id);
      if (!detector) {
        detector = new PinchDetector(this.pinchConfig);
        this.detectors.set(hand.id, detector);
      }

      if (isNew) {
        this.emit(
          {
            type: 'HAND_APPEARED',
            handId: hand.id,
            handedness: hand.handedness,
            timestamp: hand.timestamp,
            position: hand.indexTip,
            indexTip: hand.indexTip,
            pinchState: 'OPEN',
            pinchProgress: 0,
            rawPinchRatio: hand.rawPinchRatio,
            filteredPinchRatio: hand.rawPinchRatio,
            palmScale: hand.palmScale,
          },
          events,
        );
      }

      const res = detector.update(hand.rawPinchRatio, hand.palmScale, hand.timestamp);
      this.lastHands.set(hand.id, hand);
      this.lastDiagnostics.set(hand.id, {
        handId: hand.id,
        handedness: hand.handedness,
        handednessConfidence: hand.handednessConfidence,
        pinchState: res.state,
        rawPinchRatio: res.rawRatio,
        filteredPinchRatio: res.filteredRatio,
        pinchProgress: res.progress,
      });

      this.emit(
        {
          type: 'HAND_UPDATED',
          handId: hand.id,
          handedness: hand.handedness,
          timestamp: hand.timestamp,
          position: hand.indexTip,
          indexTip: hand.indexTip,
          pinchState: res.state,
          pinchProgress: res.progress,
          rawPinchRatio: res.rawRatio,
          filteredPinchRatio: res.filteredRatio,
          palmScale: hand.palmScale,
        },
        events,
      );

      if (res.transitioned === 'started') {
        this.emit(
          {
            type: 'PINCH_STARTED',
            handId: hand.id,
            handedness: hand.handedness,
            timestamp: hand.timestamp,
            position: hand.pinchPoint,
            indexTip: hand.indexTip,
            pinchState: res.state,
            pinchProgress: 1,
            rawPinchRatio: res.rawRatio,
            filteredPinchRatio: res.filteredRatio,
            palmScale: hand.palmScale,
          },
          events,
        );
      } else if (res.transitioned === 'ended') {
        this.emit(
          {
            type: 'PINCH_ENDED',
            handId: hand.id,
            handedness: hand.handedness,
            timestamp: hand.timestamp,
            position: hand.pinchPoint,
            indexTip: hand.indexTip,
            pinchState: res.state,
            pinchProgress: 0,
            rawPinchRatio: res.rawRatio,
            filteredPinchRatio: res.filteredRatio,
            palmScale: hand.palmScale,
          },
          events,
        );
      } else if (res.state === 'PINCHED' || res.state === 'RELEASE_CANDIDATE') {
        this.emit(
          {
            type: 'PINCH_MOVED',
            handId: hand.id,
            handedness: hand.handedness,
            timestamp: hand.timestamp,
            position: hand.pinchPoint,
            indexTip: hand.indexTip,
            pinchState: res.state,
            pinchProgress: 1,
            rawPinchRatio: res.rawRatio,
            filteredPinchRatio: res.filteredRatio,
            palmScale: hand.palmScale,
          },
          events,
        );
      }
    }

    return events;
  }

  reset(): void {
    this.detectors.clear();
    this.lastHands.clear();
    this.lastDiagnostics.clear();
  }
}
