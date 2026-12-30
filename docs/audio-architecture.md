# Shared Audio Architecture

Checkpoint 6 introduces **`SharedAudioHost`** (`src/music/audio/SharedAudioHost.ts`) — a single singleton Web Audio context shared across Piano, Acoustic Drum Kit, Indian Tabla, Kalimba, Xylophone, and Ukulele.

- **Signal Chain:** `Instrument Bus (GainNode)` → `DynamicsCompressorNode` (peak limiter, threshold `-10 dB`, ratio `6:1`) → `Master GainNode` → `AnalyserNode` → `ctx.destination`
- **Reusable Noise Buffer:** One 1.5 s white-noise `AudioBuffer` allocated once and reused by hammer, drum, snare, tabla, and mallet transients.
- **Disposal:** Each instrument calls `bus.dispose()` and stops active oscillators on unmount, preventing leaked nodes or duplicate AudioContexts.
- **Global Panic:** `SharedAudioHost.panic()` invokes every registered instrument's silence callback.
- Existing AudioWorklet engines (`KarplusStrongAudioEngine` and `HarmoniumAudioEngine`) remain preserved and isolated on their standalone workspaces.
