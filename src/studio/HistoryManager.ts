import type { StringDefinition } from '@/types';

export interface HistorySnapshot {
  strings: StringDefinition[];
  selectedId: string | null;
}

function cloneStrings(strings: readonly StringDefinition[]): StringDefinition[] {
  return strings.map((s) => ({
    ...s,
    start: { ...s.start },
    end: { ...s.end },
  }));
}

/**
 * Bounded transaction-based Undo/Redo history manager.
 * One completed drag or property edit creates exactly one history entry.
 */
export class HistoryManager {
  private readonly undoStack: HistorySnapshot[] = [];
  private readonly redoStack: HistorySnapshot[] = [];
  private readonly maxEntries: number;

  constructor(maxEntries = 50) {
    this.maxEntries = Math.max(5, maxEntries);
  }

  get undoDepth(): number {
    return this.undoStack.length;
  }

  get redoDepth(): number {
    return this.redoStack.length;
  }

  push(snapshot: HistorySnapshot): void {
    this.undoStack.push({
      strings: cloneStrings(snapshot.strings),
      selectedId: snapshot.selectedId,
    });
    if (this.undoStack.length > this.maxEntries) {
      this.undoStack.shift();
    }
    this.redoStack.length = 0;
  }

  undo(current: HistorySnapshot): HistorySnapshot | null {
    const prev = this.undoStack.pop();
    if (!prev) return null;
    this.redoStack.push({
      strings: cloneStrings(current.strings),
      selectedId: current.selectedId,
    });
    return {
      strings: cloneStrings(prev.strings),
      selectedId: prev.selectedId,
    };
  }

  redo(current: HistorySnapshot): HistorySnapshot | null {
    const next = this.redoStack.pop();
    if (!next) return null;
    this.undoStack.push({
      strings: cloneStrings(current.strings),
      selectedId: current.selectedId,
    });
    return {
      strings: cloneStrings(next.strings),
      selectedId: next.selectedId,
    };
  }

  clear(): void {
    this.undoStack.length = 0;
    this.redoStack.length = 0;
  }
}
