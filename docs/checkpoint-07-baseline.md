# Checkpoint 7 — AirDrums Baseline Audit & Implementation Plan

## Baseline Quality Gates (Verified Prior to Changes)
- `pnpm typecheck`: **0 errors**
- `pnpm lint`: **0 errors, 0 warnings**
- `pnpm test`: **22/22 test files, 103/103 tests passed** (`500 ms`)
- `pnpm build`: **succeeded** (`469 ms`)

## Existing Reusable Infrastructure
| Subsystem | Location | Reuse Strategy |
|-----------|----------|----------------|
| Webcam acquisition | `src/engines/camera/CameraEngine.ts` | Reuse directly (`audio: false`, ideal 1280×720 @ 60 FPS, restart/error handling) |
| Hand inference & worker | `src/engines/vision/VisionEngine.ts`, `src/workers/vision.worker.ts` | Reuse for **Hands-Only** & **Virtual Stick Extension** modes (`numHands: 2`, rVFC, max 1 in-flight, `ImageBitmap` cleanup) |
| Two-hand identity | `src/engines/tracking/HandIdentityTracker.ts` | Reuse for stable hand IDs & per-hand One Euro Filters |
| Temporal smoothing | `src/engines/tracking/OneEuroFilter.ts` | Reuse inside `StickTemporalTracker` alongside constant-velocity Kalman filter |
| Coordinate transform | `src/utils/coordinates.ts` | Reuse `cameraToViewport` / `viewportToDisplay` (single mirror, exact `object-fit: cover` crop) |
| Shared audio host | `src/music/audio/SharedAudioHost.ts` | Reuse singleton `AudioContext` + compressor limiter + reusable white-noise buffer |
| Drum synthesis | `src/instruments/drums/DrumKitAudioEngine.ts` | Extend in-place with location-based articulations (`center`/`edge`/`rimshot`, `bell`/`bow`/`edge`, hi-hat choke) without creating a duplicate audio engine |
| Drum keyboard view | `src/instruments/drums/DrumKitView.tsx` | Preserve untouched; add direct navigation entry to `/play/drums/air` |
| Rolling stats | `src/utils/math.ts` (`RollingWindow`) | Reuse for median/p95 frame & stage timing telemetry |

## Key Gaps & Limitations Identified
1. **No physical stick tracker:** Only MediaPipe hand landmarks existed — MediaPipe does not detect pencils/chopsticks/taped tips.
2. **No HSV pixel-processing worker:** A dedicated `stick.worker.ts` is required so color segmentation & experimental markerless edge/segment detection never block rendering or audio.
3. **No 2D drum strike plane engine:** Existing `collision.ts` handles 1D string crossings; AirDrums needs an independent per-stick strike state machine (`RESTING → ARMED → DOWNSWING → IMPACT → WAITING_FOR_REBOUND → REARMED`) with normal alignment, single-target candidate resolution, and dynamic velocity curves.
4. **No drum layout/calibration/Ghost Drummer/replay system:** Need normalized `DrumPad` presets, 7-step guided calibration, Place-by-Striking, Ghost Drummer learning mode, and event-only local replay analytics.
5. **No OpenCV.js bundled locally:** Rather than adding a multi-megabyte external WASM dependency, implement fast, deterministic, zero-dependency TypeScript RGB→HSV segmentation, connected components, morphological filtering, and hybrid Sobel/edge-pair markerless tracking in pure ES2022 modules runnable in both Web Workers and Vitest.
6. **Hardware truth:** Physical motion-to-sound latency (<50 ms target) cannot be proven via JS timestamps alone; document an external synchronized audio/video measurement protocol.

## Milestone Sequence
- **7A:** Baseline audit (`docs/checkpoint-07-baseline.md`).
- **7B:** Modular stick tracking types + Color-Assisted HSV tracker & calibration (`colorSegmentation.ts`, `stick.worker.ts`).
- **7C–7D:** Single- & two-stick temporal filtering (One Euro + Kalman) & continuous strike recognition engine (`stickFilter.ts`, `strikeEngine.ts`).
- **7E:** Adaptive multi-drum layout presets, left-hand mirror, overlap checks, Place-by-Striking (`drumLayout.ts`).
- **7F:** Extended `DrumKitAudioEngine` articulations + instant live dispatch.
- **7G:** Hands-only & virtual stick extension fallback via existing MediaPipe worker.
- **7H:** Immersive `AirDrumsCanvas` + `AirDrumsView` (`/play/drums/air`) + 7-step `CalibrationWizard`.
- **7I:** Experimental grip-constrained markerless stick tracker (`markerlessDetector.ts`).
- **7J:** Ghost Drummer learning mode, local replay, hit heatmap, analytics (`ghostDrummer.ts`, `replayAndStorage.ts`).
- **7K:** Deterministic synthetic tests, FPS benchmark suite, Playwright E2E + screenshots, documentation, and final quality gates.
