# Checkpoint 6 — Baseline Audit & Architectural Plan

## Existing Verified Baseline
- Checkpoints 0–5 verified green prior to Checkpoint 6:
  - `pnpm typecheck`: 0 errors
  - `pnpm lint`: 0 errors, 0 warnings
  - `pnpm test`: 21 test files, 95 tests passed
  - `pnpm build`: succeeded with locally bundled fonts (`Instrument Serif`, `Manrope`, `IBM Plex Mono`)
  - `pnpm test:e2e`: 12/12 Playwright Chromium tests passed

## Preserved Instruments
1. **Single String** (Karplus-Strong AudioWorklet, PixiJS WebGL)
2. **Virtual Harp** (4–16 strings, `t`-sorted multi-string continuous collision, 20-voice AudioWorklet)
3. **Custom Studio** (Two-hand MediaPipe tracking, pinch creation, IndexedDB storage)
4. **Harmonium** (Free-reed AudioWorklet, physical keyboard, bellows/reservoir, optional macOS lid companion)

## Architectural Gaps Identified for Multi-Instrument Expansion
1. **No centralized instrument registry:** `PlayHubPage.tsx` and `InstrumentPlayPage.tsx` hardcoded the 4 existing IDs (`single`, `harp`, `custom`, `harmonium`).
2. **No shared `AudioContext` host:** Existing engines create their own `AudioContext` on mount. The 6 new instruments (Piano, Drum Kit, Tabla, Kalimba, Xylophone, Ukulele) will all share one singleton `SharedAudioHost` (`AudioContext` + `DynamicsCompressorNode` peak limiter + master `GainNode` + `AnalyserNode` + shared white-noise buffer + `panic()`).
3. **Limited event taxonomy:** Only `PluckEvent` (strings) and `MusicalKeyEvent` (harmonium) existed; unpitched percussion (`STRIKE`, `CHOKE`), `STRUM`, `PITCH_BEND`, and `SUSTAIN_ON/OFF` need a universal event model (`src/instruments/events.ts`).
4. **No explorer discovery features:** `/play` lacked category filtering, search, favourites, recently played persistence, difficulty badges, and per-instrument exercise counts.
5. **Shortcut isolation across instruments:** `Space` means sustain on Piano, kick on Drum Kit, and bellows on Harmonium — each instrument mounts/unmounts its own scoped `keydown`/`keyup`/`blur` listener, clears held state on blur/unmount, and always ignores editable fields.

## Milestone Plan
- **6A:** Extensible registry, universal musical events, `SharedAudioHost`, redesigned Instrument Explorer (`/play`), bespoke SVG previews for all 10 instruments.
- **6B:** Virtual **Piano** (88-key range A0–C8, multi-partial inharmonic procedural synth, Grand/Upright/Soft/Bright presets, Space sustain, Smart Chord Assistant).
- **6C:** **Acoustic Drum Kit** (10 pieces, distinct procedural synthesis, hi-hat choking, perspective SVG kit, rhythm exercises).
- **6D:** **Indian Tabla** (Dayan + Bayan regions, 8 configurable bol presets, Bayan pitch drag, circular Teentaal/Dadra/Keharwa/Rupak taal visualizer).
- **6E:** **Kalimba** (17-tine alternating layout, metallic inharmonic synthesis, two-thumb layout) & **Xylophone** (8/15/chromatic bars, wood/metal modes, Sargam/Western + Air Mallet downward-strike module).
- **6F:** **Ukulele** (re-entrant G4–C4–E4–A4 + low-G, equal-temperament frets, virtual capo, verified chord calculator & diagrams, upstroke/downstroke strumming).
- **6G:** Universal learning modes + Riyaz Studio integration + lazy-loaded instrument workspaces.
- **6H:** Unit tests, Playwright E2E + responsive screenshots across all new instruments, docs, and final quality gates.
