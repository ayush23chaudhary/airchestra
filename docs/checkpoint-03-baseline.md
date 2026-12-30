# Checkpoint 03 — Baseline Audit

## Baseline Verification (Pre-Checkpoint 3)

| Check | Result | Notes |
| --- | --- | --- |
| `pnpm typecheck` | Pass | 0 errors |
| `pnpm lint` | Pass | 0 errors, 0 warnings |
| `pnpm test` | Pass | 11 files, 50 tests (includes `audioWorklet`, `pitchDetector`, `strumScheduler`, `theory`, `instrumentModel`, `persistence`) |
| `pnpm benchmark` | Pass | 150/150 deterministic sweep scenarios, 0 missing, 0 duplicates, 0 order failures |
| `pnpm build` | Pass | 347 ms, local WASM/model/worklet intact |

## Readiness Assessment Against Checkpoint 3 Prerequisites

1. **Multiple hands in vision:** Currently `numHands: 1` in both `vision.worker.ts` and `VisionEngine.ts` main-thread fallback. Needs upgrade to `numHands: 2` returning an array of raw hands.
2. **Stable tracking identities:** Not yet implemented — MediaPipe result array order is not guaranteed stable across frames. Requires `HandIdentityTracker`.
3. **Arbitrary string orientations:** Supported by `StringDefinition`, `collision.ts`, `StringPhysicsEngine`, and `StringRenderer`.
4. **Collision detection & multi-pointer state:** `StringInteractionEngine` already keys rearming state per `(trackingId, stringId)` and sorts intersections by movement fraction `t`. Ready for two-hand simultaneous playing.
5. **Dynamic instrument replacement:** `AirStringsRuntime.setInstrument()` safely replaces strings, prunes physics state, and clears stale tracking without emitting unintended plucks.
6. **Tracking loss handling:** Handled cleanly via `notifyTrackingLost()` and `maxTrackingGapMs`.
7. **Unified input pipeline:** Camera, mouse, touch, and replay already share `TrackingPoint` → `StringInteractionEngine`.
8. **Single-hand stabilization:** `AirStringsRuntime` currently uses a single `TrackingStabilizer` instance. Must maintain independent filter state per hand ID so landmarks never blend across hands.
9. **Audio & Frequency Meter:** 20-voice polyphonic Karplus-Strong `AudioWorklet` + `StrumScheduler` + `DynamicsCompressorNode` + live `AnalyserNode` pitch meter are all working cleanly.
10. **Regressions:** None detected.
