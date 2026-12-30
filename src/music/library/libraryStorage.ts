/**
 * Local IndexedDB storage for AirStrings Music Library, Audio Assets (Blobs),
 * Practice Sessions, Collections, and Recent Preferences.
 *
 * Uses minimal globalThis-guarded IndexedDB interfaces so Vitest (tsconfig.node.json,
 * ES2022-only) can import and test with an in-memory fallback without DOM lib errors.
 * Large audio files are stored as Blobs in IndexedDB — never in localStorage.
 */

import { ORIGINAL_EXERCISES } from '@/music/library/seedLibrary';
import type { MusicArrangement } from '@/music/timeline/types';

export const LIBRARY_DB_NAME = 'airstrings-library-db';
export const LIBRARY_DB_VERSION = 1;

export type PracticeActivityMode =
  | 'listen'
  | 'sing-along'
  | 'guided-play'
  | 'wait-for-me'
  | 'free-play';

export type PracticeInputKind = 'singing' | 'keyboard' | 'gesture' | 'pointer' | 'listening';

export interface PracticeNoteAttempt {
  midi: number;
  expectedBeat: number;
  outcome: 'correct' | 'missed' | 'extra';
  timingErrorMs?: number;
  centsDeviation?: number;
}

export interface PracticeSessionRecord {
  id: string;
  arrangementId: string;
  arrangementTitle: string;
  instrumentId: string;
  mode: PracticeActivityMode;
  inputKind: PracticeInputKind;
  startedAt: string;
  endedAt: string;
  durationSec: number;
  tempoBpm: number;
  speedMultiplier: number;
  transposeSemitones: number;
  notesAttempted: number;
  notesCorrect: number;
  notesMissed: number;
  extraNotes: number;
  avgTimingErrorMs: number | null;
  avgCentsDeviation: number | null;
  missedNotesMidi: number[];
  /** Passive listening sessions are NEVER counted toward accuracy scores. */
  countsTowardScore: boolean;
}

export interface AudioAssetRecord {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  durationSec: number;
  createdAt: string;
  blob: Blob;
}

export interface LibraryPrefs {
  recentSearches: string[];
  lastRoute?: string;
  lastArrangementId?: string;
  lastInstrumentId?: string;
  lastUpdatedAt?: string;
}

const PREFS_KEY = 'airstrings:library-prefs:v1';

// In-memory fallback for non-browser environments (Node/Vitest)
const memArrangements = new Map<string, MusicArrangement>();
const memSessions = new Map<string, PracticeSessionRecord>();
const memAssets = new Map<string, AudioAssetRecord>();
let memPrefs: LibraryPrefs = { recentSearches: [] };

interface MinimalIDBRequest<T = unknown> {
  result: T;
  error: unknown;
  onsuccess: (() => void) | null;
  onerror: (() => void) | null;
}

interface MinimalIDBObjectStore {
  get(key: string): MinimalIDBRequest;
  getAll(): MinimalIDBRequest<unknown[]>;
  put(value: unknown): MinimalIDBRequest;
  delete(key: string): MinimalIDBRequest;
  clear(): MinimalIDBRequest;
}

interface MinimalIDBTransaction {
  objectStore(name: string): MinimalIDBObjectStore;
  oncomplete: (() => void) | null;
  onerror: (() => void) | null;
}

interface MinimalIDBDatabase {
  objectStoreNames: { contains(name: string): boolean };
  createObjectStore(name: string, opts: { keyPath: string }): MinimalIDBObjectStore;
  transaction(storeNames: string[], mode: 'readonly' | 'readwrite'): MinimalIDBTransaction;
}

interface MinimalIDBOpenRequest extends MinimalIDBRequest<MinimalIDBDatabase> {
  onupgradeneeded: (() => void) | null;
}

function getIndexedDB(): { open(name: string, version: number): MinimalIDBOpenRequest } | null {
  const g = globalThis as {
    indexedDB?: { open(name: string, version: number): MinimalIDBOpenRequest };
  };
  return g.indexedDB ?? null;
}

const STORE_ARRANGEMENTS = 'arrangements';
const STORE_SESSIONS = 'sessions';
const STORE_ASSETS = 'audioAssets';

let dbPromise: Promise<MinimalIDBDatabase | null> | null = null;

function openLibraryDB(): Promise<MinimalIDBDatabase | null> {
  const idb = getIndexedDB();
  if (!idb) return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = idb.open(LIBRARY_DB_NAME, LIBRARY_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_ARRANGEMENTS)) {
          db.createObjectStore(STORE_ARRANGEMENTS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_SESSIONS)) {
          db.createObjectStore(STORE_SESSIONS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_ASSETS)) {
          db.createObjectStore(STORE_ASSETS, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

function runTx<T>(
  db: MinimalIDBDatabase,
  storeName: string,
  mode: 'readonly' | 'readwrite',
  op: (store: MinimalIDBObjectStore) => MinimalIDBRequest<T>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction([storeName], mode);
    const store = tx.objectStore(storeName);
    const req = op(store);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB operation failed.'));
  });
}

export async function listUserArrangements(): Promise<MusicArrangement[]> {
  const db = await openLibraryDB();
  if (!db) {
    return [...memArrangements.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  const rows = (await runTx(db, STORE_ARRANGEMENTS, 'readonly', (s) => s.getAll())) as MusicArrangement[];
  return rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function listAllArrangements(): Promise<MusicArrangement[]> {
  const user = await listUserArrangements();
  const userIds = new Set(user.map((u) => u.id));
  const combined = [...user];
  for (const ex of ORIGINAL_EXERCISES) {
    if (!userIds.has(ex.id)) {
      combined.push(ex);
    }
  }
  return combined;
}

export async function getArrangementById(id: string): Promise<MusicArrangement | null> {
  const db = await openLibraryDB();
  if (db) {
    const found = (await runTx(db, STORE_ARRANGEMENTS, 'readonly', (s) =>
      s.get(id),
    )) as MusicArrangement | undefined;
    if (found) return found;
  } else {
    const mem = memArrangements.get(id);
    if (mem) return mem;
  }
  return ORIGINAL_EXERCISES.find((e) => e.id === id) ?? null;
}

export async function saveArrangement(arr: MusicArrangement): Promise<void> {
  const stamped: MusicArrangement = {
    ...arr,
    updatedAt: new Date().toISOString(),
  };
  const db = await openLibraryDB();
  if (!db) {
    memArrangements.set(stamped.id, stamped);
    return;
  }
  await runTx(db, STORE_ARRANGEMENTS, 'readwrite', (s) => s.put(stamped));
}

export async function deleteArrangement(id: string): Promise<void> {
  const db = await openLibraryDB();
  if (!db) {
    memArrangements.delete(id);
    return;
  }
  await runTx(db, STORE_ARRANGEMENTS, 'readwrite', (s) => s.delete(id));
}

export async function saveAudioAsset(asset: AudioAssetRecord): Promise<void> {
  const db = await openLibraryDB();
  if (!db) {
    memAssets.set(asset.id, asset);
    return;
  }
  await runTx(db, STORE_ASSETS, 'readwrite', (s) => s.put(asset));
}

export async function getAudioAsset(id: string): Promise<AudioAssetRecord | null> {
  const db = await openLibraryDB();
  if (!db) {
    return memAssets.get(id) ?? null;
  }
  const found = (await runTx(db, STORE_ASSETS, 'readonly', (s) =>
    s.get(id),
  )) as AudioAssetRecord | undefined;
  return found ?? null;
}

export async function deleteAudioAsset(id: string): Promise<void> {
  const db = await openLibraryDB();
  if (!db) {
    memAssets.delete(id);
    return;
  }
  await runTx(db, STORE_ASSETS, 'readwrite', (s) => s.delete(id));
}

export async function listPracticeSessions(): Promise<PracticeSessionRecord[]> {
  const db = await openLibraryDB();
  if (!db) {
    return [...memSessions.values()].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }
  const rows = (await runTx(db, STORE_SESSIONS, 'readonly', (s) =>
    s.getAll(),
  )) as PracticeSessionRecord[];
  return rows.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export async function savePracticeSession(session: PracticeSessionRecord): Promise<void> {
  const db = await openLibraryDB();
  if (!db) {
    memSessions.set(session.id, session);
    return;
  }
  await runTx(db, STORE_SESSIONS, 'readwrite', (s) => s.put(session));
}

export async function clearPracticeHistory(): Promise<void> {
  const db = await openLibraryDB();
  if (!db) {
    memSessions.clear();
    return;
  }
  await runTx(db, STORE_SESSIONS, 'readwrite', (s) => s.clear());
}

export function loadLibraryPrefs(): LibraryPrefs {
  const g = globalThis as { localStorage?: { getItem(k: string): string | null } };
  if (!g.localStorage) return { ...memPrefs };
  try {
    const raw = g.localStorage.getItem(PREFS_KEY);
    if (!raw) return { recentSearches: [] };
    const parsed = JSON.parse(raw) as Partial<LibraryPrefs>;
    return {
      recentSearches: Array.isArray(parsed.recentSearches)
        ? parsed.recentSearches.filter((s): s is string => typeof s === 'string').slice(0, 8)
        : [],
      lastRoute: typeof parsed.lastRoute === 'string' ? parsed.lastRoute : undefined,
      lastArrangementId:
        typeof parsed.lastArrangementId === 'string' ? parsed.lastArrangementId : undefined,
      lastInstrumentId:
        typeof parsed.lastInstrumentId === 'string' ? parsed.lastInstrumentId : undefined,
      lastUpdatedAt: typeof parsed.lastUpdatedAt === 'string' ? parsed.lastUpdatedAt : undefined,
    };
  } catch {
    return { recentSearches: [] };
  }
}

export function saveLibraryPrefs(patch: Partial<LibraryPrefs>): LibraryPrefs {
  const next: LibraryPrefs = {
    ...loadLibraryPrefs(),
    ...patch,
    lastUpdatedAt: new Date().toISOString(),
  };
  memPrefs = next;
  const g = globalThis as { localStorage?: { setItem(k: string, v: string): void } };
  try {
    g.localStorage?.setItem(PREFS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

/**
 * Simple case-insensitive fuzzy match across arrangement title, artist, source label, and tags.
 */
export function fuzzyScoreArrangement(arr: MusicArrangement, query: string): number {
  const q = query.trim().toLowerCase();
  if (!q) return 1;
  const haystack = [
    arr.title,
    arr.source.artist ?? '',
    arr.source.originLabel,
    ...(arr.tags ?? []),
    ...(arr.collections ?? []),
  ]
    .join(' ')
    .toLowerCase();

  if (haystack.includes(q)) {
    return arr.title.toLowerCase().startsWith(q) ? 100 : 80;
  }

  // Subsequence match score
  let qi = 0;
  let score = 0;
  for (let i = 0; i < haystack.length && qi < q.length; i++) {
    if (haystack[i] === q[qi]) {
      qi += 1;
      score += 2;
    }
  }
  return qi === q.length ? score : 0;
}

export function searchArrangements(
  arrangements: readonly MusicArrangement[],
  query: string,
): MusicArrangement[] {
  if (!query.trim()) return [...arrangements];
  return arrangements
    .map((arr) => ({ arr, score: fuzzyScoreArrangement(arr, query) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.arr);
}
