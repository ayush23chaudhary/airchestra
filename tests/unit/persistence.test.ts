import { describe, expect, it } from 'vitest';
import {
  CONFIG_SCHEMA_VERSION,
  DEFAULT_PERSISTED_CONFIG,
  loadPersistedConfig,
  savePersistedConfig,
  validatePersistedConfig,
} from '@/config/persistence';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

describe('persistence', () => {
  it('saves and restores a valid configuration', () => {
    const storage = createMemoryStorage();
    const custom = {
      ...DEFAULT_PERSISTED_CONFIG,
      instrumentType: 'harp' as const,
      stringCount: 12,
      rootNote: 'D' as const,
      scale: 'natural-minor' as const,
      volume: 0.65,
      pitchOrder: 'descending' as const,
    };
    savePersistedConfig(custom, storage);
    const loaded = loadPersistedConfig(storage);
    expect(loaded.stringCount).toBe(12);
    expect(loaded.rootNote).toBe('D');
    expect(loaded.scale).toBe('natural-minor');
    expect(loaded.volume).toBeCloseTo(0.65, 5);
    expect(loaded.pitchOrder).toBe('descending');
  });

  it('falls back safely on corrupted JSON or mismatched schema version', () => {
    const storage = createMemoryStorage();
    storage.setItem('airstrings:config:v2', '{broken json');
    expect(loadPersistedConfig(storage).schemaVersion).toBe(CONFIG_SCHEMA_VERSION);

    const old = validatePersistedConfig({ schemaVersion: 1, stringCount: 16 });
    expect(old.stringCount).toBe(DEFAULT_PERSISTED_CONFIG.stringCount);
  });

  it('clamps out-of-range numeric settings', () => {
    const validated = validatePersistedConfig({
      schemaVersion: CONFIG_SCHEMA_VERSION,
      stringCount: 99,
      volume: 5,
      damping: -1,
    });
    expect(validated.stringCount).toBe(16);
    expect(validated.volume).toBe(1);
    expect(validated.damping).toBe(0.8);
  });
});
