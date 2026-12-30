/**
 * Universal musical event model separating musical intent from audio synthesis & rendering.
 * Supports pitched instruments, unpitched percussion, strumming, sustain, pitch bend, and choke.
 */

export type UniversalEventType =
  | 'NOTE_ON'
  | 'NOTE_OFF'
  | 'PLUCK'
  | 'STRIKE'
  | 'STRUM'
  | 'PITCH_BEND'
  | 'SUSTAIN_ON'
  | 'SUSTAIN_OFF'
  | 'CHOKE'
  | 'ALL_NOTES_OFF';

export type UniversalInputSource =
  | 'keyboard'
  | 'mouse'
  | 'touch'
  | 'webcam'
  | 'playback'
  | 'midi';

export interface UniversalMusicalEvent {
  eventId: string;
  instrumentId: string;
  type: UniversalEventType;
  source: UniversalInputSource;
  timestampMs: number;
  /** Optional MIDI pitch for pitched instruments (undefined for unpitched drums/tabla bols). */
  midiNote?: number;
  /** Optional articulation identifier for percussion (e.g. 'kick', 'hihat-closed', 'dha'). */
  articulation?: string;
  /** Normalized velocity 0..1. */
  velocity: number;
  /** Optional duration in milliseconds (for scheduled/auto playback). */
  durationMs?: number;
  /** Stable pointer/key/hand ownership ID. */
  ownerId: string;
  /** Optional normalized interaction position (e.g. strike zone radius or pluck position 0..1). */
  position?: number;
  /** Optional pitch bend offset in semitones. */
  bendSemitones?: number;
  /** Optional strum direction for stringed instruments. */
  direction?: 'up' | 'down';
}

let eventSeq = 1;

export function createMusicalEvent(
  partial: Omit<UniversalMusicalEvent, 'eventId' | 'timestampMs'> & { timestampMs?: number },
): UniversalMusicalEvent {
  return {
    ...partial,
    eventId: `ev-${eventSeq++}`,
    timestampMs: partial.timestampMs ?? Date.now(),
    velocity: Math.max(0, Math.min(1, partial.velocity)),
  };
}

/**
 * Deterministic event comparator sorting by timestamp, then event sequence ID.
 */
export function sortMusicalEvents(
  events: readonly UniversalMusicalEvent[],
): UniversalMusicalEvent[] {
  return [...events].sort(
    (a, b) => a.timestampMs - b.timestampMs || a.eventId.localeCompare(b.eventId),
  );
}
