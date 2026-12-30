import { MAX_CUSTOM_STRINGS } from '@/instruments/geometry';
import { isValidStringDefinition } from '@/instruments/InstrumentModel';
import { NOTE_NAMES, SCALES, type NoteName, type ScaleId } from '@/music/theory';
import { DEFAULT_TUNING_CONFIG, type TuningConfiguration, type TuningMode } from '@/music/tuning';
import type { StringDefinition } from '@/types';
import { clamp } from '@/utils/math';

export const SAVED_INSTRUMENT_SCHEMA_VERSION = 1;
export const MAX_IMPORT_BYTES = 256 * 1024;

export interface SavedInstrument {
  schemaVersion: number;
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  tuning: TuningConfiguration;
  strings: StringDefinition[];
}

const DB_NAME = 'airstrings-studio-db';
const DB_VERSION = 1;
const STORE_NAME = 'instruments';
const FALLBACK_KEY = 'airstrings:custom-instruments:v1';

const SAFE_HEX = /^#[0-9a-fA-F]{6}$/;

function sanitizeLabel(input: unknown, fallback = 'String'): string {
  if (typeof input !== 'string') return fallback;
  const cleaned = input.replace(/[<>]/g, '').trim().slice(0, 32);
  return cleaned || fallback;
}

function sanitizeColor(input: unknown): string {
  if (typeof input === 'string' && SAFE_HEX.test(input.trim())) {
    return input.trim().toUpperCase();
  }
  return '#B9F4FF';
}

export function validateSavedInstrument(raw: unknown): {
  instrument: SavedInstrument | null;
  error?: string;
} {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { instrument: null, error: 'Invalid JSON structure (expected object).' };
  }
  const obj = raw as Record<string, unknown>;
  if (obj.schemaVersion !== SAVED_INSTRUMENT_SCHEMA_VERSION) {
    return {
      instrument: null,
      error: `Unsupported schema version (${String(obj.schemaVersion)}). Expected ${SAVED_INSTRUMENT_SCHEMA_VERSION}.`,
    };
  }
  if (typeof obj.id !== 'string' || !obj.id.trim()) {
    return { instrument: null, error: 'Missing instrument id.' };
  }
  if (!Array.isArray(obj.strings)) {
    return { instrument: null, error: 'Missing strings array.' };
  }
  if (obj.strings.length > MAX_CUSTOM_STRINGS) {
    return {
      instrument: null,
      error: `Instrument exceeds maximum supported string count (${MAX_CUSTOM_STRINGS}).`,
    };
  }

  const rawTuning =
    typeof obj.tuning === 'object' && obj.tuning !== null
      ? (obj.tuning as Record<string, unknown>)
      : {};
  const mode: TuningMode =
    rawTuning.mode === 'physical' ||
    rawTuning.mode === 'scale-snap' ||
    rawTuning.mode === 'manual'
      ? rawTuning.mode
      : DEFAULT_TUNING_CONFIG.mode;
  const scale: ScaleId =
    typeof rawTuning.scale === 'string' && rawTuning.scale in SCALES
      ? (rawTuning.scale as ScaleId)
      : DEFAULT_TUNING_CONFIG.scale;
  const rootNote: NoteName =
    typeof rawTuning.rootNote === 'string' &&
    (NOTE_NAMES as readonly string[]).includes(rawTuning.rootNote)
      ? (rawTuning.rootNote as NoteName)
      : DEFAULT_TUNING_CONFIG.rootNote;

  const tuning: TuningConfiguration = {
    mode,
    scale,
    rootNote,
    referenceFrequencyHz: clamp(
      Number(rawTuning.referenceFrequencyHz ?? 440),
      400,
      480,
    ),
    tension: clamp(Number(rawTuning.tension ?? DEFAULT_TUNING_CONFIG.tension), 10, 600),
    linearDensity: clamp(
      Number(rawTuning.linearDensity ?? DEFAULT_TUNING_CONFIG.linearDensity),
      0.0002,
      0.05,
    ),
  };

  const strings: StringDefinition[] = [];
  const seenIds = new Set<string>();
  for (let i = 0; i < obj.strings.length; i++) {
    const rawStr = obj.strings[i];
    if (typeof rawStr !== 'object' || rawStr === null) {
      return { instrument: null, error: `Invalid string entry at index ${i}.` };
    }
    const s = rawStr as Record<string, unknown>;
    const startObj = s.start as Record<string, unknown> | undefined;
    const endObj = s.end as Record<string, unknown> | undefined;
    const id = typeof s.id === 'string' && s.id.trim() ? s.id.trim().slice(0, 64) : `str-${i}`;
    if (seenIds.has(id)) {
      return { instrument: null, error: `Duplicate string id "${id}".` };
    }
    seenIds.add(id);

    const sx = Number(startObj?.x);
    const sy = Number(startObj?.y);
    const ex = Number(endObj?.x);
    const ey = Number(endObj?.y);
    if (
      !Number.isFinite(sx) || !Number.isFinite(sy) ||
      !Number.isFinite(ex) || !Number.isFinite(ey) ||
      sx < 0 || sx > 1 || sy < 0 || sy > 1 ||
      ex < 0 || ex > 1 || ey < 0 || ey > 1
    ) {
      return { instrument: null, error: `Out-of-bounds coordinates on string "${id}".` };
    }

    const candidate: StringDefinition = {
      id,
      start: { x: sx, y: sy },
      end: { x: ex, y: ey },
      midiNote: Math.round(Number(s.midiNote)),
      label: sanitizeLabel(s.label, 'C4'),
      damping: clamp(Number(s.damping ?? 2.2), 0.5, 8),
      gain: clamp(Number(s.gain ?? 0.95), 0, 1.5),
      thickness: clamp(Number(s.thickness ?? 2.0), 0.6, 5),
      color: sanitizeColor(s.color),
      enabled: typeof s.enabled === 'boolean' ? s.enabled : true,
      muted: typeof s.muted === 'boolean' ? s.muted : false,
    };

    if (!isValidStringDefinition(candidate)) {
      return { instrument: null, error: `Invalid string definition "${id}".` };
    }
    strings.push(candidate);
  }

  const nowIso = new Date().toISOString();
  return {
    instrument: {
      schemaVersion: SAVED_INSTRUMENT_SCHEMA_VERSION,
      id: obj.id.trim().slice(0, 80),
      name: sanitizeLabel(obj.name, 'Untitled Instrument'),
      createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : nowIso,
      updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : nowIso,
      tuning,
      strings,
    },
  };
}

export function serializeInstrument(instrument: SavedInstrument): string {
  return JSON.stringify(instrument, null, 2);
}

export function parseImportedInstrumentJson(jsonText: string): {
  instrument: SavedInstrument | null;
  error?: string;
} {
  if (jsonText.length > MAX_IMPORT_BYTES) {
    return { instrument: null, error: 'File exceeds 256 KB maximum import size.' };
  }
  try {
    const parsed = JSON.parse(jsonText);
    return validateSavedInstrument(parsed);
  } catch {
    return { instrument: null, error: 'File is not valid JSON.' };
  }
}

interface MinimalIDBObjectStore {
  getAll: () => { result: unknown; onsuccess: (() => void) | null; onerror: (() => void) | null };
  put: (val: unknown) => void;
  delete: (key: string) => void;
}
interface MinimalIDBTransaction {
  objectStore: (name: string) => MinimalIDBObjectStore;
  oncomplete: (() => void) | null;
  onerror: (() => void) | null;
}
interface MinimalIDBDatabase {
  objectStoreNames: { contains: (name: string) => boolean };
  createObjectStore: (name: string, opts: { keyPath: string }) => void;
  transaction: (name: string, mode: 'readonly' | 'readwrite') => MinimalIDBTransaction;
  close: () => void;
}
interface MinimalIDBFactory {
  open: (name: string, version: number) => {
    result: MinimalIDBDatabase;
    onupgradeneeded: (() => void) | null;
    onsuccess: (() => void) | null;
    onerror: (() => void) | null;
  };
}

function getIndexedDB(): MinimalIDBFactory | null {
  const idb = (globalThis as { indexedDB?: MinimalIDBFactory }).indexedDB;
  return idb ?? null;
}

function openDatabase(): Promise<MinimalIDBDatabase | null> {
  const idb = getIndexedDB();
  if (!idb) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = idb.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function readFallback(): SavedInstrument[] {
  try {
    const raw = localStorage.getItem(FALLBACK_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr
      .map((item) => validateSavedInstrument(item).instrument)
      .filter((x): x is SavedInstrument => x !== null);
  } catch {
    return [];
  }
}

function writeFallback(list: SavedInstrument[]): void {
  try {
    localStorage.setItem(FALLBACK_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors.
  }
}

export async function listSavedInstruments(): Promise<SavedInstrument[]> {
  const db = await openDatabase();
  if (!db) return readFallback();
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const raw = Array.isArray(req.result) ? req.result : [];
        const valid = raw
          .map((item) => validateSavedInstrument(item).instrument)
          .filter((x): x is SavedInstrument => x !== null)
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        db.close();
        resolve(valid);
      };
      req.onerror = () => {
        db.close();
        resolve(readFallback());
      };
    } catch {
      db.close();
      resolve(readFallback());
    }
  });
}

export async function saveInstrumentRecord(instrument: SavedInstrument): Promise<void> {
  const validated = validateSavedInstrument(instrument).instrument;
  if (!validated) {
    throw new Error('Cannot save invalid instrument definition.');
  }
  const db = await openDatabase();
  if (!db) {
    const list = readFallback().filter((i) => i.id !== validated.id);
    list.unshift(validated);
    writeFallback(list);
    return;
  }
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(validated);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(new Error('Failed to save instrument to IndexedDB.'));
      };
    } catch (err) {
      db.close();
      reject(err instanceof Error ? err : new Error('Storage error'));
    }
  });
}

export async function deleteInstrumentRecord(id: string): Promise<void> {
  const db = await openDatabase();
  if (!db) {
    writeFallback(readFallback().filter((i) => i.id !== id));
    return;
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}
