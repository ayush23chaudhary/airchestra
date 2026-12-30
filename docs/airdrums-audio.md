# AirDrums Audio Integration

AirDrums reuses the existing Checkpoint 6 `DrumKitAudioEngine` (`src/instruments/drums/DrumKitAudioEngine.ts`) hosted on the singleton `SharedAudioHost` (`src/music/audio/SharedAudioHost.ts`) — zero duplicate `AudioContext` instances.

## Immediate Dispatch

When `DrumStrikeEngine.processStick()` emits a `StrikeEvent`, `AirDrumsView.dispatchStrike()` invokes `audioRef.current?.strike(pieceId, velocity, articulation)` immediately inside the frame handler without waiting for React state reconciliation or a `requestAnimationFrame` cycle.

## Supported Articulations

- **Snare:** `center`, `edge`, `rimshot`
- **Toms (High / Mid / Floor):** `center`, `edge`
- **Cymbals (Crash / Ride):** `bell`, `bow`, `edge`
- **Hi-Hat:** `closed`, `open`, `choked` (closing the hi-hat chokes a ringing open hi-hat according to the existing choke policy)
- **Kick alternatives:** On-screen **Kick (Space)** pad, `Space` keyboard shortcut (scoped exclusively to AirDrums), and optional **Auto Kick Accompaniment** (explicitly flagged `isAuto = true`, excluded from Ghost Drummer scoring and event replays).

All synthesis is approximate procedural Web Audio drum and metallic cymbal modeling; no copyrighted sample packs are bundled.
