# AirStrings — Checkpoint 7: AirDrums (Spatial Percussion Studio)

## Summary

Checkpoint 7 extends AirStrings' existing Acoustic Drum Kit with **AirDrums**, a spatial percussion workspace at `/play/drums/air` linked directly from `/play/drums` (`DrumKitView`) and reflected in the centralized `INSTRUMENT_REGISTRY` (`drums` capabilities expanded with `'webcam'` and `'gesture'`, preserving all 10 registered instruments).

All frame processing stays strictly local in the browser (no frame uploads, no webcam video persisted to disk). Physical stick tracking, hands-only / virtual stick fallback, keyboard control, and mouse/touch interaction share a single drum audio engine (`DrumKitAudioEngine` on `SharedAudioHost`) and authoritative viewport mapping (`cameraToViewport`).

## What Was Delivered

- **4 Input Modes:** `Physical Sticks` (colour-assisted HSV tape tips + experimental markerless estimator), `Hands Only` (MediaPipe + optional virtual stick extension), `Keyboard`, and `Mouse / Touch`.
- **Dedicated Pixel Worker:** `src/workers/stick.worker.ts` executes downscaled RGB↔HSV segmentation, ROI calibration sampling, and experimental markerless edge-ray estimation off the main rendering and audio threads via `OffscreenCanvas`, closing every `ImageBitmap` in `finally`.
- **Modular Tracking Architecture:** `TrackedStick`, `StickTracker`, `MarkerColorProfile`, `ColorStickSegmenter`, `MarkerlessStickDetector`, `KalmanFilter2D`, and `StickTemporalTracker` (dual low-latency impact tip vs smoothed visual tip, occlusion coasting flagged `measured: false, occluded: true`).
- **Continuous Finite-Surface Strike Engine:** Per-stick state machine (`RESTING → ARMED → DOWNSWING → IMPACT → WAITING_FOR_REBOUND → REARMED / TRACKING_LOST`) with normal alignment, spatial rebound hysteresis, deterministic single-target candidate resolution, simultaneous independent hits (including same drum), and 4 velocity curves (`soft`, `linear`, `expressive`, `strong`).
- **Location-Based Articulations:** `snare` (`center`, `edge`, `rimshot`), `crash`/`ride` (`bell`, `bow`, `edge`), `toms` (`center`, `edge`), `hi-hat` (`closed`, `open`, choked via existing `DrumKitAudioEngine` policy).
- **Adaptive Layouts & 7-Step Calibration Wizard:** Presets (`beginner`, `compact`, `acoustic`, `rock`, `jazz`, `electronic`, `custom`), drag-to-customize, left-handed L/R mirroring, overlap warnings, and Place-by-Striking median aggregator with outlier rejection.
- **Ghost Drummer Learning Mode:** Original exercises only (`Steady 4-Beat Snare Pulse`, `Basic Kick, Hat & Snare Pattern`, `Alternating Tom Walk`) supporting `demo` (excluded from scoring), `follow-along`, and `wait`.
- **Event-Only Replays & Analytics:** LocalStorage replay records with hit counts, left/right stick split, velocity average, timing deviation, tempo stability, and tracking interruption counts — zero video stored.

## Honest Verification Status

- **Implemented and verified in software / headless browser:** Routes, UI shell, onboarding, calibration wizard UI, kit presets, keyboard & pointer play, Ghost Drummer UI, settings & diagnostics HUD, camera-denial recovery, zero console errors, 128/128 Vitest unit tests, 17/17 Playwright E2E tests, clean strict TypeScript, ESLint, and Vite production build.
- **Verified using synthetic input:** Colour segmentation (incl. red hue wraparound, clutter, glare, low light, overlap, ROI fallback), markerless moving-stick vs static-line rejection, temporal tracking & occlusion, continuous multi-FPS strike detection (15/24/30/60/120 FPS), articulations, layout mirroring, Place-by-Striking, calibration compatibility, and CPU microbenchmarks.
- **Implemented awaiting physical testing:** Live webcam tracking with physical taped sticks under varied room lighting, true end-to-end physical motion-to-sound latency (<50 ms target cannot be measured from JS timestamps alone), motion blur behavior, and ergonomic feel over real hardware. See [`docs/airdrums-hardware-testing.md`](./airdrums-hardware-testing.md).
- **Experimental:** `markerless` grip-constrained edge-ray stick estimator (always labeled `EST` / `measured: false` in UI and diagnostics).

## Key Documentation Index

- [`airdrums-architecture.md`](./airdrums-architecture.md)
- [`stick-tracking.md`](./stick-tracking.md)
- [`marker-calibration.md`](./marker-calibration.md)
- [`markerless-tracking.md`](./markerless-tracking.md)
- [`drum-strike-detection.md`](./drum-strike-detection.md)
- [`airdrums-layout.md`](./airdrums-layout.md)
- [`airdrums-audio.md`](./airdrums-audio.md)
- [`airdrums-performance.md`](./airdrums-performance.md)
- [`airdrums-hardware-testing.md`](./airdrums-hardware-testing.md)
