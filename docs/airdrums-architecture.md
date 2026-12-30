# AirDrums Architecture

## High-Level Data Flow

```text
Webcam (<video> scaleX(-1))
   │  requestVideoFrameCallback (rAF fallback) + single-in-flight backpressure
   ▼
┌─────────────────────────────────┐     ┌────────────────────────────────┐
│ src/workers/stick.worker.ts     │     │ VisionEngine (MediaPipe Hands) │
│ • ColorStickSegmenter (HSV)     │     │ • Hands-Only & Virtual Ext.    │
│ • MarkerlessStickDetector (EXP) │     │ • Raw palm grips for Markerless│
│ • calibrateMarkerPatch          │     └───────────────┬────────────────┘
└───────────────┬─────────────────┘                     │
                │ unmirrored normalized camera coords   │
                ▼                                       ▼
   cameraToViewport(pt, sw, sh, vw, vh, mirror=true)  [single mirror rule]
                │
                ▼
   StickTemporalTracker (Kalman / One Euro dual tip vs smoothedTip)
                │
                ▼
   DrumStrikeEngine (continuous segment × finite strikeSurface intersection)
                │
                ├──► DrumKitAudioEngine (SharedAudioHost, immediate live dispatch)
                ├──► AirDrumsCanvas (ref-driven rAF, zero React re-renders/frame)
                ├──► GhostDrummerSession (follow-along / wait grading)
                └──► Event-Only Replay Recorder (localStorage, no video)
```

## Module Responsibilities

| File | Role | DOM-Free? |
|---|---|---|
| `src/instruments/drums/air/types.ts` | Domain types (`TrackedStick`, `DrumPad`, `StrikeEvent`, diagnostics, replays) | Yes |
| `src/instruments/drums/air/colorSegmentation.ts` | Pure TS RGB↔HSV, wraparound hue math, calibration checks, connected-components tracker | Yes |
| `src/instruments/drums/air/markerlessDetector.ts` | Experimental Sobel + frame-difference motion-gated polar ray estimator | Yes |
| `src/instruments/drums/air/stickFilter.ts` | `KalmanFilter2D` + `StickTemporalTracker` reusing `OneEuroFilter2D` | Yes |
| `src/instruments/drums/air/drumLayout.ts` | Presets, mirroring, overlap warnings, articulation mapping, Place-by-Striking | Yes |
| `src/instruments/drums/air/strikeEngine.ts` | Continuous strike recognition, per-stick state machine, velocity curves, virtual stick helper | Yes |
| `src/instruments/drums/air/ghostDrummer.ts` | Original drum exercises and timing grader | Yes |
| `src/instruments/drums/air/replayAndStorage.ts` | Guarded localStorage persistence & replay analytics | Yes (`globalThis`) |
| `src/workers/stick.worker.ts` | Dedicated off-main-thread `OffscreenCanvas` pixel worker | Worker |
| `src/instruments/drums/air/AirDrumsCanvas.tsx` | High-FPS perspective drum overlay & stick renderer | React/Canvas |
| `src/instruments/drums/air/CalibrationWizard.tsx` | 7-step guided calibration wizard | React |
| `src/instruments/drums/air/AirDrumsView.tsx` | Workspace shell coordinating engines, refs, controls, Ghost Drummer, diagnostics | React |

## Coordinate Alignment Invariant

Both `stick.worker.ts` (via `mirror: false`) and MediaPipe `VisionEngine` emit **unmirrored normalized camera coordinates** `[0..1]`. `AirDrumsView.tsx` transforms every coordinate exactly once via `cameraToViewport(pt, sw, sh, vw, vh, true)` from `src/utils/coordinates.ts`, matching the CSS `transform: scaleX(-1)` `object-cover` `<video>` element across resizing, DPR scaling, and aspect-ratio cropping.

## React Isolation & Lifecycle

High-frequency state (pads snapshot, active impacts, tracked sticks, trails, heatmap points, Ghost Drummer beat targets) resides in `renderStateRef.current`. React state only updates on user actions, tab/mode changes, hit label updates, or throttled diagnostics snapshots (~180 ms). Mount cleanup stops camera tracks, disposes MediaPipe & audio engines, terminates `stick.worker.ts`, and clears any scheduled replay timeouts.
