# Checkpoint 02 — Baseline Audit

## Baseline Verification (Pre-Checkpoint 2)

| Check | Result | Notes |
| --- | --- | --- |
| `pnpm typecheck` | Pass | 0 errors (`tsc -b --noEmit`) |
| `pnpm lint` | Pass | 0 errors, 0 warnings |
| `pnpm test` | Pass | 6 files, 35 tests (includes `audioWorklet.test.ts`) |
| `pnpm build` | Pass | 320 ms, clean bundle with local WASM, model, and worklet |
| `pnpm test:e2e` | Pass | 4/4 Playwright Chromium tests (3.6 s) |

## Functional Inventory

1. **Fully functional from Checkpoint 1**
   - Mirrored `getUserMedia` camera engine (`audio: false`, restart safety, error classification).
   - Dedicated MediaPipe `HandLandmarker` Web Worker (`VIDEO` mode, GPU→CPU fallback, latest-frame drop, `ImageBitmap.close()`).
   - Vite dev-server WASM middleware (`servePublicWasmPlugin`).
   - Authoritative `object-fit: cover` coordinate transform (`cameraToViewport`).
   - 2D One Euro Filter & discontinuity reset (`TrackingStabilizer`).
   - Karplus-Strong `AudioWorkletProcessor` (with delay-pointer fix and regression test) + `AudioBuffer` fallback.
   - PixiJS v8 WebGL renderer with Canvas2D fallback and single external `rAF` loop.
   - Pointer Events mouse/touch mode independent of camera.

2. **Partially implemented / Checkpoint 2 gaps**
   - `StringInteractionEngine` accepts a `Map` of strings but emits events in insertion order instead of sorting by movement fraction `t`.
   - Rearming state is stored per-string globally, not per `(stringId, trackingId)`, and uses fixed spacing thresholds unsuitable for narrow 12/16-string harp layouts.
   - Velocity normalization ignores viewport aspect ratio.
   - `KarplusStrongAudioEngine` is limited to 6 voices, has no temporal strum scheduling, no quietest-voice stealing, no compressor/limiter stage, no per-string mute, and no instrument-switch fade/clear.
   - `StringPhysicsEngine` iterates all strings even when at rest and does not prune old instrument strings.
   - `StringRenderer` renders only a single string with no note labels, per-string color/thickness, or particle pool.
   - `AirStringsRuntime` hardcodes `DEFAULT_STRING.id` in settings, rendering, and diagnostics.
   - No music theory module, instrument model, Virtual Harp layout, settings persistence, or deterministic multi-string benchmark suite.

3. **Potential risks addressed in Checkpoint 2**
   - Polyphonic clipping during rapid 16-string sweeps → add 20-voice worklet + `DynamicsCompressorNode` + soft limiter.
   - Unintended audio on config/instrument change → fade/silence voices and reset interaction history without emitting plucks.
   - Narrow harp spacing preventing rearming → derive hysteresis/rearming distance dynamically from local adjacent-string spacing.
   - Stale physics/interaction entries when switching instruments → expose explicit `replaceInstrument()` lifecycle cleanup.
   - Test coverage gaps → add music theory, instrument layout, multi-string ordering, per-pointer rearming, temporal scheduling, polyphonic voice stealing, persistence, and deterministic replay tests.
