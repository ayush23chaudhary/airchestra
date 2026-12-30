# Checkpoint 5 — Riyaz Studio & Complete Product Experience

Checkpoint 5 evolves AirStrings from standalone instrument prototypes into a unified personal music creation, learning, and practice studio while preserving **Single String**, **Virtual Harp**, **Custom Studio**, and **Harmonium**.

## What Was Delivered

- **Activity-Based Navigation (`react-router-dom`):** `/`, `/play`, `/play/:id`, `/create`, `/riyaz`, `/riyaz/:id`, `/library`, `/progress`, `/settings`, and a 404 fallback.
- **Unified Design System:** Warm-dark studio palette (`#0D0E12`, `#17191F`, `#20232B`, `#F3F0E9`, `#9599A5`, `#DDB77A`, `#72D9C2`, `#A995EF`, `#E9A36B`, `#E47878`) with locally bundled OFL fonts (`Instrument Serif`, `Manrope`, `IBM Plex Mono`).
- **Home (`/`) & Instrument Hub (`/play`):** Bespoke SVG instrument previews, honest empty states, continue-last-session card grounded in real history, quick import & practice actions.
- **Universal Musical Timeline (`src/music/timeline/types.ts`):** Beat-authoritative `MusicArrangement`, `MusicTrack`, `MusicNote`, piecewise tempo maps, exact beat/second/tick/pixel conversions, sustained note recovery at seek beat, chord onset grouping.
- **Notation Parser (`src/music/notation/parser.ts`):** Western and Indian Sargam tokenizer/parser/validator with line/column/token errors preserving original input, chords, rests, repeats, durations, and metadata headers.
- **Original Seed Exercises (`src/music/library/seedLibrary.ts`):** 5 original practice patterns only — zero copyrighted melodies.
- **MIDI, MusicXML & Local Audio Import:** `@tonejs/midi` importer with size/note limits; pure `DOMParser` MusicXML `score-partwise` importer; local WAV/MP3/M4A Blob storage in IndexedDB with waveform player, seek, A–B loop, and pitch-preserving playback speed where supported.
- **Unified Playback Engine (`src/music/playback/`):** `PlayableInstrument` adapters for Harmonium and Plucked Strings; look-ahead scheduler (`0.25x–2.00x` speed preserving pitch, independent transposition, A–B loop, count-in, synthesized metronome, safe cancellation & mid-note seek recovery).
- **Riyaz Studio (`/riyaz`, `/riyaz/:id`):** 4 modes (`LISTEN`, `SING ALONG`, `GUIDED PLAY`, `WAIT FOR ME`), Canvas scrolling timeline with Sargam/Western/Both notation & zoom/seek/A–B handles, live instrument sync (Harmonium keyboard + Harp strings), progressive tempo rules, focus mode.
- **Optional Local Vocal Pitch Analysis (`src/engines/vocal/`):** Opt-in microphone access, YIN pitch detector with silence/confidence gating, parabolic interpolation, median smoother, cents deviation, headphone bleed recommendation, real-time pitch contour graph.
- **Music Library (`/library`) & Practice Analytics (`/progress`):** IndexedDB storage (`airstrings-library-db`), fuzzy search with honest unavailable message, favourites, duplicate, export JSON, deliberate delete confirmation, practice analytics strictly excluding passive listening.
- **Settings (`/settings`):** Unified volume, damping, labels, trail, reduced motion, camera mirror/opacity, and data clearing.

## Quality Verification

- `pnpm typecheck`: 0 errors
- `pnpm lint`: 0 errors, 0 warnings
- `pnpm test`: 21 test files, 95 tests passed
- `pnpm build`: succeeded with locally bundled fonts
- `pnpm test:e2e`: 12/12 Playwright Chromium tests passed
- Responsive screenshots inspected visually across `1440×900`, `1280×800`, `1024×768`, `390×844`, and `844×390`.
