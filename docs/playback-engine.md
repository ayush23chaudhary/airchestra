# Universal Musical Timeline & Playback Engine

## Timeline Representation (`src/music/timeline/types.ts`)

Beats are the authoritative musical coordinate to avoid cumulative floating-point drift across tempo changes:
- `MusicArrangement` (`schemaVersion: 1`)
- `MusicTrack` (`muted`, `solo`, `volume`, `instrumentId`, `notes`)
- `MusicNote` (`id`, `midi`, `startBeat`, `durationBeats`, `velocity`, `trackId`, `label`)
- `TempoEvent[]` and `TimeSignatureEvent[]`

Pure conversion utilities: `beatsToSeconds`, `secondsToBeats`, `beatsToTicks`, `ticksToBeats`, `beatsToPixels`, `pixelsToBeats`, `getActiveNotesAtBeat`, `generateDefaultSections`, `groupNotesByOnset`.

## Playback Transport (`src/music/playback/PlaybackEngine.ts`)

- Bounded 140 ms look-ahead scheduler ticking every 25 ms.
- Speed presets `0.25x` to `2.00x` preserve musical pitch.
- Independent semitone transposition (`-12` to `+12`) preserves tempo.
- Supports Play, Pause, Stop, Restart, Seek, Prev/Next Section, A–B Loop, 0/1/2-bar Count-in, and synthesized Web Audio Metronome (`src/music/playback/metronome.ts`).
- Safe cancellation of all pending timers and active notes on pause, stop, seek, loop wrap, and instrument switch.
- Restores sustained notes when seeking into the middle of an active note.

## Unified `PlayableInstrument` API (`src/music/playback/PlayableInstrument.ts`)

- `HarmoniumPlayableAdapter`: wraps `HarmoniumEngine` using distinct `auto:*` source IDs so automatic playback never corrupts manual keyboard/touch ownership.
- `StringPlayableAdapter`: wraps discrete-pitch plucked-string targets (`Virtual Harp`, `Single String`, `Custom Studio`) and exposes `findOutOfRangeNotes()` so out-of-range pitches are transparently flagged.
