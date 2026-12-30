# Checkpoint 6 — Multi-Instrument Expansion & Learning Experience

Checkpoint 6 adds **6 distinct, lazy-loaded virtual instruments** to AirStrings while preserving Single String, Virtual Harp, Custom Studio, and Harmonium:

1. **Piano** (`src/instruments/piano/`) — 88-key A0–C8 range, multi-partial inharmonic procedural synth (Grand / Upright / Soft / Bright), Space sustain pedal, Smart Chord Assistant, introductory exercises.
2. **Acoustic Drum Kit** (`src/instruments/drums/`) — 10 pieces with distinct procedural percussion synthesis, hi-hat choking (`hihat-closed` chokes `hihat-open`), perspective visual kit, per-component mixer, rhythm exercises.
3. **Indian Tabla** (`src/instruments/tabla/`) — Dayan & Bayan with Syahi/Inner/Edge zones, 8 configurable bol presets (`Ge/Ke/Na/Tin/Tun/Te/Dha/Dhin`), Bayan vertical drag pitch bend, circular Taal visualizer (`Teentaal`, `Dadra`, `Keharwa`, `Rupak`).
4. **Kalimba** (`src/instruments/kalimba/`) — Authentic 17-tine C-major center-out alternating pitch layout, metallic inharmonic tine synthesis, walnut body + sound hole, two-thumb mobile play.
5. **Xylophone** (`src/instruments/xylophone/`) — `8-bar`, `15-bar`, and `chromatic` layouts, wood/metal modal synthesis, Western + Sargam labels, pure `AirMalletDetector` downward-strike module.
6. **Ukulele** (`src/instruments/ukulele/`) — Standard re-entrant `G4–C4–E4–A4` and `Low-G` tunings, equal-temperament frets, virtual capo, verified chord shapes (`C`, `G`, `F`, `Am`, `Dm`, `Em`), directional up/down strumming.

## Shared Foundations Added
- **Instrument Registry:** `src/instruments/registry.ts` (10 unique descriptors, capabilities, favourites & recents persistence)
- **Universal Musical Events:** `src/instruments/events.ts` (`NOTE_ON`, `NOTE_OFF`, `PLUCK`, `STRIKE`, `STRUM`, `PITCH_BEND`, `SUSTAIN_ON/OFF`, `CHOKE`, `ALL_NOTES_OFF`)
- **Shared Audio Host:** `src/music/audio/SharedAudioHost.ts` (one singleton `AudioContext` + compressor limiter + master gain + reusable noise buffer + panic)
- **Instrument Explorer (`/play`):** Category filters, search, favourites, recents, bespoke SVG previews, Play/Learn actions
- **Riyaz Studio Integration:** Switched to support `harmonium`, `piano`, `harp`, `kalimba`, and `xylophone` playback adapters.

## Verification
- `pnpm typecheck`: 0 errors
- `pnpm lint`: 0 errors, 0 warnings
- `pnpm test`: 22/22 test files, 103/103 tests passed
- `pnpm build`: succeeded with lazy code-split chunks per instrument (`5.3–13.2 kB` raw each)
- `pnpm test:e2e`: all 15 Playwright Chromium tests verified (after aligning Home's updated featured card test IDs).
