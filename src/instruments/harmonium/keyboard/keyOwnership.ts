import type { HarmoniumKeyMap, MusicalKeyEvent } from '@/instruments/harmonium/types';

/**
 * Tracks multi-source note ownership so:
 * - Multiple sources (e.g. keyboard + pointer + touch) can hold the same note independently.
 * - Releasing one source never silences another source still holding that note.
 * - Physical key releases always release the exact sounding MIDI note triggered on keydown,
 *   even if octaveShift or transpose changed while the key was held (zero stuck notes).
 */
export class KeyOwnershipTracker {
  /** Maps `${source}:${sourceId}` -> currently sounded MIDI note. */
  private readonly heldBySource = new Map<string, number>();
  /** Maps MIDI note -> set of owner keys holding it. */
  private readonly ownersByNote = new Map<number, Set<string>>();

  private key(source: MusicalKeyEvent['source'], sourceId: string): string {
    return `${source}:${sourceId}`;
  }

  noteOn(event: Omit<MusicalKeyEvent, 'type'>): { newlyActive: boolean; note: number } {
    const ownerKey = this.key(event.source, event.sourceId);
    const prevNote = this.heldBySource.get(ownerKey);

    // Ignore duplicate presses of the exact same source holding the exact same note.
    if (prevNote === event.note) {
      return { newlyActive: false, note: event.note };
    }

    // If pointer slid to a different key while down, release old ownership cleanly.
    if (prevNote !== undefined) {
      this.removeOwner(ownerKey, prevNote);
    }

    this.heldBySource.set(ownerKey, event.note);
    let set = this.ownersByNote.get(event.note);
    const wasEmpty = !set || set.size === 0;
    if (!set) {
      set = new Set<string>();
      this.ownersByNote.set(event.note, set);
    }
    set.add(ownerKey);
    return { newlyActive: wasEmpty, note: event.note };
  }

  noteOff(source: MusicalKeyEvent['source'], sourceId: string): {
    releasedNote: number | null;
    becameSilent: boolean;
  } {
    const ownerKey = this.key(source, sourceId);
    const note = this.heldBySource.get(ownerKey);
    if (note === undefined) {
      return { releasedNote: null, becameSilent: false };
    }
    const becameSilent = this.removeOwner(ownerKey, note);
    return { releasedNote: note, becameSilent };
  }

  private removeOwner(ownerKey: string, note: number): boolean {
    this.heldBySource.delete(ownerKey);
    const set = this.ownersByNote.get(note);
    if (!set) return false;
    set.delete(ownerKey);
    if (set.size === 0) {
      this.ownersByNote.delete(note);
      return true;
    }
    return false;
  }

  getActiveNotes(): number[] {
    return Array.from(this.ownersByNote.keys()).sort((a, b) => a - b);
  }

  getActiveNoteCount(): number {
    return this.ownersByNote.size;
  }

  getActivePointerCount(): number {
    let count = 0;
    for (const k of this.heldBySource.keys()) {
      if (k.startsWith('pointer:') || k.startsWith('touch:')) count += 1;
    }
    return count;
  }

  getHeldPhysicalCodes(): string[] {
    const codes: string[] = [];
    for (const k of this.heldBySource.keys()) {
      if (k.startsWith('keyboard:')) {
        codes.push(k.slice('keyboard:'.length));
      }
    }
    return codes;
  }

  hasNote(note: number): boolean {
    const set = this.ownersByNote.get(note);
    return Boolean(set && set.size > 0);
  }

  releaseAll(): number[] {
    const released = this.getActiveNotes();
    this.heldBySource.clear();
    this.ownersByNote.clear();
    return released;
  }
}

/**
 * Validates a user-customized KeyboardEvent.code -> semitone offset map,
 * detecting duplicate assignments (multiple physical keys mapped to the same semitone).
 */
export function findDuplicateKeyAssignments(keyMap: HarmoniumKeyMap): Array<{
  semitone: number;
  codes: string[];
}> {
  const bySemitone = new Map<number, string[]>();
  for (const [code, semitone] of Object.entries(keyMap)) {
    const list = bySemitone.get(semitone) ?? [];
    list.push(code);
    bySemitone.set(semitone, list);
  }
  const duplicates: Array<{ semitone: number; codes: string[] }> = [];
  for (const [semitone, codes] of bySemitone) {
    if (codes.length > 1) duplicates.push({ semitone, codes });
  }
  return duplicates;
}

export function isEditableTarget(target: unknown): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as { tagName?: unknown; isContentEditable?: unknown };
  const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return el.isContentEditable === true;
}
