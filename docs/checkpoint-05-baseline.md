# Checkpoint 5 — Baseline Audit & Architectural Assessment

## Quality Gate Baseline

Verified before modifying any source code:

| Gate | Command | Result |
|------|---------|--------|
| Type checking | `pnpm typecheck` | Passed — 0 errors |
| Linting | `pnpm lint` | Passed — 0 errors, 0 warnings |
| Unit tests | `pnpm test` | Passed — 16 test files, 79 tests (406 ms) |
| Production build | `pnpm build` | Passed — built in 340 ms |

Existing instruments present and working:
- **Single String** (Karplus-Strong AudioWorklet, PixiJS WebGL + Canvas2D fallback, mouse/touch/webcam)
- **Virtual Harp** (4/6/8/12/16 strings, `t`-sorted multi-string continuous collision, per-string/pointer rearming, `StrumScheduler`)
- **Custom Studio** (two-hand MediaPipe tracking, pinch gestures, Create/Play/Edit, IndexedDB instrument storage)
- **Harmonium** (camera-free free-reed AudioWorklet, physical keyboard + multi-touch, bellows/reservoir simulation, optional macOS native lid companion)

---

## Key Audit Findings

### 1. Navigation & Routing
- `src/app/App.tsx` currently acts as a monolithic single-view shell switching instruments solely via Zustand `config.instrumentType`.
- There is no URL routing, no browser back/forward history, no deep linking, no Home dashboard, no Music Library, no Practice Analytics, and no Riyaz Studio workspace.
- **Plan:** Introduce `react-router-dom` with activity-based routes (`/`, `/play`, `/play/:id`, `/create`, `/riyaz`, `/riyaz/:id`, `/library`, `/progress`, `/settings`, and 404 fallback).

### 2. Design System & Visual Consistency
- Current tokens in `src/styles/index.css` use cold cyan `#5DE4FF` on `#080A0F` for plucked strings while Harmonium uses a standalone walnut/brass palette.
- Typography relies solely on system fallback stacks with no locally bundled editorial display, sans, or mono fonts.
- **Plan:** Adopt the unified warm-dark studio design system (`#0D0E12`, `#17191F`, `#20232B`, `#F3F0E9`, `#9599A5`, `#DDB77A`, `#72D9C2`, `#A995EF`, `#E9A36B`, `#E47878`) with locally bundled `@fontsource/instrument-serif`, `@fontsource/manrope`, and `@fontsource/ibm-plex-mono` (SIL Open Font License 1.1). Preserve the handcrafted walnut/brass character of the Harmonium inside the unified app shell.

### 3. AudioContext Lifecycle & Duplicate Audio Systems
- `KarplusStrongAudioEngine` and `HarmoniumAudioEngine` each instantiate and dispose their own `AudioContext` independently when mounted. Only one is mounted at a time today, so they do not conflict in standalone `/play/:id`.
- Neither engine exposes a unified `PlayableInstrument` contract (`noteOn`, `noteOff`, `allNotesOff`, `setVolume`, `getSupportedRange`, `dispose`).
- **Plan:** Provide a shared audio host helper (`src/music/audio/SharedAudioHost.ts`) for Riyaz Studio's transport, metronome, drone, and vocal analyzer, plus allow `KarplusStrongAudioEngine` / `HarmoniumAudioEngine` to either own a context (existing standalone mode) or attach to an external shared `AudioContext`. Wrap Harmonium, Virtual Harp/Single String, and Custom Studio behind `PlayableInstrument` adapters.

### 4. Keyboard Shortcut Isolation
- In `src/app/App.tsx`, `D`, `M`, `R`, `Space`, `C`, `P`, `E` are bound on `window` whenever Harmonium is inactive.
- In `HarmoniumEngine.ts`, plain `KeyA..Quote` / `KeyW..KeyP` / `Space` / `KeyZ` / `KeyX` / `KeyB` / `KeyV` / `KeyN` / `ArrowUp` / `ArrowDown` are bound on `window`.
- **Plan:** Scope all keyboard listeners strictly to the mounted workspace component and active route; ensure editable inputs (`input`, `textarea`, `select`, `contenteditable`) always bypass instrument shortcuts; keep `Escape` safe for cancelling dialogs or silencing active notes.

### 5. Instrument Assumptions & Range Handling
- Plucked strings decay naturally after pluck and only exist at discrete string pitches (`Virtual Harp`: scale degrees; `Custom Studio`: user-drawn strings; `Single String`: 1 note).
- Harmonium sustains continuously across C3–C6 (MIDI 48–84) under bellows pressure.
- **Plan:** In `PlayableInstrument`, each adapter exposes `getSupportedRange()` and handles out-of-range notes explicitly via a reported warning/count rather than silently dropping or altering the arrangement.

### 6. Reusable Modules Kept Intact
- `src/music/theory.ts` (equal temperament, scales, MIDI/frequency conversions)
- `src/instruments/harmonium/tuning/sargam.ts` (movable-tonic Sargam labels, swara definitions)
- `src/instruments/InstrumentModel.ts` (harp & single string factories)
- `src/studio/instrumentStorage.ts` (IndexedDB pattern with `tsconfig.node.json`-safe minimal interfaces)
- `src/engines/audio/pitchDetector.ts` (baseline autocorrelation helper; will add a dedicated YIN/MPM vocal pitch detector in `src/engines/vocal/`)
- `src/engines/runtime/AirStringsRuntime.ts` (plucked-string engine + camera + studio)
- `src/instruments/harmonium/engine/HarmoniumEngine.ts` (free-reed harmonium engine)

### 7. Phased Implementation Plan
1. **Dependencies, Routing & Design System:** Install `react-router-dom`, `lucide-react`, `@tonejs/midi`, and `@fontsource` fonts; configure design tokens, `AppShell` (collapsible desktop sidebar + mobile bottom nav & More sheet), shared UI primitives, and routes.
2. **Home (`/`) & Instrument Hub (`/play`):** Real-data Home dashboard with honest empty state, contextual greeting, instrument cards with original SVG previews, quick practice & import actions.
3. **Music Domain Core:** Universal timeline types & exact beat/second/tick/pixel math (`src/music/timeline/`), Western + Sargam notation tokenizer/parser/validator (`src/music/notation/`), MIDI importer (`src/music/import/midiImport.ts`), MusicXML basic importer (`src/music/import/musicXmlImport.ts`), IndexedDB music library & practice history storage (`src/music/library/libraryStorage.ts`).
4. **Unified Playback & Transport Engine:** `PlayableInstrument` interface & adapters for Harmonium, Harp/Single, and Custom Studio; look-ahead Web Audio `PlaybackEngine` supporting play/pause/stop/seek/A-B loop/count-in/metronome/0.25x–2.00x speed/transposition/track mute & solo.
5. **Riyaz Studio (`/riyaz`, `/riyaz/:id`):** 4 practice modes (`LISTEN`, `SING ALONG`, `GUIDED PLAY`, `WAIT FOR ME`), Canvas horizontal scrolling + falling-note timeline, Add Music modal (Library search with honest unavailable state, notation paste, MIDI/MusicXML/audio import, manual entry), progressive tempo & adaptive practice controls, live instrument sync (Harmonium + Harp + Custom).
6. **Optional Local Vocal Pitch Analysis & Audio File Playback:** Explicit mic enable, YIN pitch detection with confidence/silence gating & cents deviation, Canvas pitch curve overlay, headphone bleed warning, WAV/MP3/M4A local waveform playback with seek/A-B loop.
7. **Library (`/library`), Progress (`/progress`), & Settings (`/settings`):** Full CRUD local library (search, fuzzy match, filters, favourites, collections, export, delete), honest practice analytics (never counting passive listening, accessible SVG charts, delete history), unified preferences.
8. **Verification & Documentation:** Unit tests, Playwright E2E + responsive screenshots (`1440×900`, `1280×800`, `1024×768`, `390×844`, `844×390`), full quality gates, and Checkpoint 5 docs.
