# Polyphonic Audio Engine & Temporal Strum Scheduling

## Architecture

1. **`StrumScheduler`** (`src/engines/audio/StrumScheduler.ts`)
   - Maps historical estimated crossing timestamps (`performance.now()` ms) onto the Web Audio clock (`AudioContext.currentTime` s) without `setTimeout`.
   - Never schedules in the past (`audioNow + lookaheadMs`).
   - Preserves relative inter-string timing, smoothly compressing spans that exceed `maxReconstructionWindowMs` (`42 ms`) so latency stays bounded and never drifts.

2. **`KarplusStrongProcessor`** (`public/worklets/karplus-strong-processor.js`)
   - **20 independent voices** with dedicated `Float32Array(4096)` delay lines.
   - Sample-accurate `delaySamples` countdown directly inside `process()` (zero allocations).
   - Quietest/oldest decaying voice stealing when all 20 voices are occupied.
   - Fractional linear delay interpolation compensating for the loop filter's ~0.5 sample phase delay.
   - Pluck-location timbre approximation: plucking closer to an anchor increases excitation brightness and shifts the comb notch.
   - DC blocker (`R = 0.995`), soft `Math.tanh` limiter, and ~10 ms fade-out on `stop`/panic.

3. **`KarplusStrongAudioEngine`** (`src/engines/audio/KarplusStrongAudioEngine.ts`)
   - Graph: `AudioWorkletNode → DynamicsCompressorNode → masterGain → destination`.
   - Provides global mute, per-string mute (`setStringMuted`), `silence()` panic, and `prepareInstrumentSwitch()` safe teardown.
   - Includes a bounded 20-source procedural `AudioBuffer` fallback honoring `source.start(audioTimeSec)`.
