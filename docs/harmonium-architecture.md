# Harmonium Architecture (`src/instruments/harmonium/`)

AirStrings Harmonium runs as a decoupled **free-reed instrument family** alongside the existing plucked-string family (`Single`, `Harp`, `Custom Studio`). It requires **zero webcam, microphone, or PixiJS collision**.

- `engine/HarmoniumEngine.ts` — Headless controller owning `requestAnimationFrame`, keyboard/blur/visibility listeners, bellows stepping, and throttled UI/diagnostics emission.
- `audio/HarmoniumAudioEngine.ts` & `public/worklets/harmonium-reed-processor.js` — Dedicated band-limited free-reed `AudioWorklet` synthesizer (14 key voices + 4 drone voices).
- `bellows/BellowsEngine.ts` — Air reservoir simulation (`automatic`, `keyboard`, `virtual`, `physical-lid`).
- `bellows/LidSensorProvider.ts` — Honest platform-independent lid bridge + `LidMovementMapper`.
- `keyboard/keyOwnership.ts` — Multi-source note ownership & duplicate keymap validation.
- `tuning/sargam.ts` — Movable-tonic Sargam labels, Western pitch conversion, drone offsets.
- `engine/practice.ts` — Original beginner exercises advancing strictly on real note events.
- `engine/storage.ts` — Versioned `localStorage` persistence (`airstrings:harmonium:v1`) with safety rules.
- `components/` — Walnut/brass `HarmoniumView`, chromatic `HarmoniumKeyboard`, `HarmoniumSettingsDrawer`, `HarmoniumDiagnostics`.
