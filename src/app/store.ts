import { create } from 'zustand';
import {
  DEFAULT_PERSISTED_CONFIG,
  loadPersistedConfig,
  savePersistedConfig,
  type PersistedConfig,
} from '@/config/persistence';
import type { VisualPreferences } from '@/types';

const initialConfig = (() => {
  const loaded = loadPersistedConfig();
  if (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  ) {
    return {
      ...loaded,
      visual: { ...loaded.visual, reducedMotion: true },
    };
  }
  return loaded;
})();

interface AppStoreState {
  config: PersistedConfig;
  showSettings: boolean;
  showDiagnostics: boolean;
  welcomeDismissed: boolean;

  updateConfig: (patch: Partial<Omit<PersistedConfig, 'schemaVersion' | 'visual'>>) => void;
  updateVisual: (patch: Partial<VisualPreferences>) => void;
  toggleMuted: () => void;
  setShowSettings: (show: boolean) => void;
  toggleSettings: () => void;
  toggleDiagnostics: () => void;
  dismissWelcome: () => void;
  resetDefaults: () => void;
}

function persist(next: PersistedConfig): void {
  savePersistedConfig(next);
}

/**
 * Low-frequency UI preference store with versioned localStorage persistence.
 * Never stores camera frames, landmarks, or high-frequency runtime data.
 */
export const useAppStore = create<AppStoreState>((set) => ({
  config: initialConfig,
  showSettings: false,
  showDiagnostics: false,
  welcomeDismissed: false,

  updateConfig: (patch) =>
    set((s) => {
      const next: PersistedConfig = { ...s.config, ...patch };
      persist(next);
      return { config: next };
    }),

  updateVisual: (patch) =>
    set((s) => {
      const next: PersistedConfig = {
        ...s.config,
        visual: { ...s.config.visual, ...patch },
      };
      persist(next);
      return { config: next };
    }),

  toggleMuted: () =>
    set((s) => {
      const next: PersistedConfig = { ...s.config, muted: !s.config.muted };
      persist(next);
      return { config: next };
    }),

  setShowSettings: (showSettings) => set({ showSettings }),
  toggleSettings: () => set((s) => ({ showSettings: !s.showSettings })),
  toggleDiagnostics: () => set((s) => ({ showDiagnostics: !s.showDiagnostics })),
  dismissWelcome: () => set({ welcomeDismissed: true }),

  resetDefaults: () =>
    set(() => {
      const next: PersistedConfig = {
        ...DEFAULT_PERSISTED_CONFIG,
        visual: { ...DEFAULT_PERSISTED_CONFIG.visual },
      };
      persist(next);
      return { config: next };
    }),
}));
