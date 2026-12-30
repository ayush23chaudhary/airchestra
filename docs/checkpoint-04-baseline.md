# Checkpoint 04 — Baseline Audit (AirStrings Harmonium)

## Baseline Verification (Pre-Checkpoint 4)

| Check | Result | Notes |
| --- | --- | --- |
| `pnpm typecheck` | Pass | 0 errors |
| `pnpm lint` | Pass | 0 errors, 0 warnings |
| `pnpm test` | Pass | 14 files, 66 tests |
| `pnpm build` | Pass | 335 ms |

## Architectural Findings & Separation Plan

1. **Instrument family separation:** Previous modes (`single`, `harp`, `custom`) are all **plucked-string** instruments driven through `AirStringsRuntime` (PixiJS + camera/pointer collision + Karplus-Strong `AudioWorklet`).
2. **Free-reed decoupling:** Harmonium is a **pressure-driven free-reed** instrument (`InstrumentFamily = 'free-reed'`) that requires **no webcam, no microphone, no PixiJS string collision, and no pluck events**. It mounts its own dedicated `HarmoniumEngine` + `harmonium-reed-processor.js` `AudioWorklet` when active, sharing the same clean lifecycle guarantees and design language.
3. **Top-level routing & shortcuts:** `App.tsx` previously registered global shortcuts (`C`, `P`, `E`, `D`, `M`, `R`, `Space`, `Esc`). When `instrumentType === 'harmonium'`, global string shortcuts are suppressed so harmonium keys (`KeyA`–`Quote`, `KeyW`–`KeyP`, `Space` bellows, `KeyZ`/`KeyX` octave, `KeyB` auto bellows, `KeyV` hints, `KeyN` notation, `ArrowUp`/`ArrowDown` pressure, `Escape` silence all) never collide!
4. **Shared utilities reused:** Equal-temperament pitch math (`src/music/theory.ts`), `detectPitchAutocorrelation` (`src/engines/audio/pitchDetector.ts`), and `RollingWindow` (`src/utils/math.ts`) are reused directly.
5. **Persistence:** `src/config/persistence.ts` accepts `instrumentType: 'single' | 'harp' | 'custom' | 'harmonium'`. Harmonium settings, custom keymap, and user presets persist under a dedicated versioned key (`airstrings:harmonium:v1`). Never restores held keys, never auto-starts drones at full volume, never auto-activates physical lid sensing.
