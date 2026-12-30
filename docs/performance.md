# Performance & Diagnostics (Checkpoint 2)

Press **`D`** to toggle the Developer Diagnostics overlay (hidden by default).

## Engineering Optimizations

- **Single `rAF` loop:** PixiJS ticker is stopped (`autoStart: false`).
- **Resting-string skipping:** `StringPhysicsEngine` skips modal updates and profile sampling for strings at rest.
- **Pre-allocated rendering resources:** Reuses 7 Pixi `Graphics` layers, a pooled `Text` label map, a 48-particle pool, and a reusable `Float32Array(56)` vibration profile.
- **Adaptive glow layers:** Automatically reduces background glow stroke passes when `stringCount >= 12` or viewport width `< 640 px`.
- **Zero-allocation AudioWorklet:** Pre-allocated 20-voice `Float32Array(4096)` delay lines inside `process()`.
- **Throttled diagnostics timing:** Physics and render durations (`p50` / `p95` via `RollingWindow`) are measured only while diagnostics listeners are attached.

## Measured vs Estimated

Browser-reported `AudioContext.baseLatency` and `outputLatency` are estimates only. Physical motion-to-sound latency cannot be measured directly from browser JavaScript and is never fabricated.
