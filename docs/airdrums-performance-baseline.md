# AirDrums Performance Baseline Audit (Checkpoint 7.1)

Date: 2026-12-30  
Scope: End-to-end inspection of `CameraEngine` → `VisionEngine` / `stick.worker.ts` → `HandIdentityTracker` → `StickTemporalTracker` → `cameraToViewport` → `DrumStrikeEngine` → `DrumKitAudioEngine` / `SharedAudioHost` → `AirDrumsCanvas`.

## Original Processing Pipeline

```text
CameraEngine (getUserMedia 1280x720@60 ideal)
  └─► requestVideoFrameCallback / rAF
        ├─► Hands-Only: VisionEngine -> vision.worker.ts (MediaPipe numHands=2, full-res ImageBitmap)
        │     └─► HandIdentityTracker -> StickTemporalTracker (Kalman impact + One Euro visual)
        │           └─► DrumStrikeEngine (Detector A crossing ONLY)
        └─► Colour-Assisted: AirDrumsView -> stick.worker.ts (full-res ImageBitmap -> OffscreenCanvas 256x144)
              └─► StickTemporalTracker (Kalman impact + One Euro visual)
                    └─► DrumStrikeEngine (Detector A crossing ONLY)
                          └─► DrumKitAudioEngine -> SharedAudioHost (DynamicsCompressorNode ~6ms lookahead)
                                └─► React setLastHitLabel + AirDrumsCanvas rAF
```

## Confirmed Findings (Verified in Source Code)

| # | Defect | Location | Impact |
|---|---|---|---|
| 1 | **Single horizontal line hitbox vs 3D drumhead ellipse** | `drumLayout.ts`, `AirDrumsCanvas.tsx` | Strikes dipping into the upper half of the visible drumhead and rebounding above `pad.center.y` register **0 hits**. |
| 2 | **No Motion Reversal Recovery detector** | `strikeEngine.ts` | Intentional strokes turning around slightly above the exact mathematical crossing line are silently dropped. |
| 3 | **Double filtering & visual cursor phase lag** | `stickFilter.ts`, `AirDrumsCanvas.tsx` | `KalmanFilter2D` adds multi-frame phase lag on sharp strikes; `visualEuro` (`minCutoff: 1.8, beta: 0.16`) lags further behind observed movement. |
| 4 | **Restrictive crossing guards & no rejection telemetry** | `strikeEngine.ts` | `dPrev < -0.008`, `dCurr > 0.002`, `minNormalAlignment: 0.42`, fixed `minGuardMs: 38`, and no Strike Inspector hid why valid hits failed. |
| 5 | **Audio lookahead & lazy first-hit initialization** | `SharedAudioHost.ts`, `DrumKitAudioEngine.ts` | First `strike()` lazily created `AudioContext` + 1.5 s random noise buffer (`~72k` floats); `DynamicsCompressorNode` adds built-in Web Audio lookahead (~6 ms). |
| 6 | **Frame dropping without single-slot pending latest frame** | `VisionEngine.ts`, `AirDrumsView.tsx` | Frames arriving just before worker completion are discarded instead of held in a 1-slot replaceable pending slot. |
| 7 | **Full-resolution `createImageBitmap(video)` copy** | `AirDrumsView.tsx` | Transfers full `1280×720` bitmaps even when `stick.worker.ts` downscales to `192–320 px` wide. |
| 8 | **No per-frame / per-stage latency telemetry** | `AirDrumsView.tsx` | Only coarse rolling averages existed; no frame IDs, p90/p95/p99, frame age, or `AudioContext.baseLatency` / `outputLatency`. |
| 9 | **No camera + microphone fusion (Surface Drums)** | — | Contactless vision-only striking lacks acoustic transient timing option. |
| 10 | **No diagnostic visual layers for strike debugging** | `AirDrumsCanvas.tsx` | Users could not compare raw vs low-latency vs visual vs predicted tips, trajectory trails, or exact mathematical recovery bands. |

## Hypotheses (To Validate on Physical Hardware — Not Yet Proven)

- Webcam auto-exposure in dim rooms likely adds 16–50 ms optical latency and motion blur that synthetic tests cannot replicate.
- OS/Bluetooth audio output buffers (especially wireless headphones) can add 40–180 ms physical output delay independent of browser DSP.
- Laptop GPU vs CPU delegate performance in `vision.worker.ts` varies significantly by Chromium/macOS build and hardware thermals.
- Dual `MediaPipe` + `stick.worker.ts` execution in `markerless` mode competes for CPU cores on thinner laptops; `precision` mode avoids MediaPipe entirely when calibrated coloured markers are tracked.

## Target Checkpoint 7.1 Pipeline

1. Zero-lookahead live percussion bus (`GainNode` + soft-clip `WaveShaperNode`, pre-warmed on gesture/mount).
2. Bounded stage-by-stage `LatencyTracker` ring buffers (p50/p90/p95/p99, frame age, `baseLatency`, `outputLatency`).
3. 1-slot replaceable pending latest frame in both `VisionEngine` and `AirDrumsView` stick worker pump + downscaled `createImageBitmap` options.
4. Separate 4-channel tracking outputs: `rawTip`, `impactTip` (raw/minimal adaptive Alpha-Beta or high-cutoff One Euro), `smoothedTip` (responsive visual cursor), and `predictedTip` (clamped constant-velocity horizon, visual/preselection only by default).
5. Dual Strike Engine sharing unique `strokeId` ownership & spatial rearming: **Detector A** (continuous surface crossing, immediate dispatch) + **Detector B** (bounded motion reversal recovery).
6. Exact `StrikeInspector` ring buffer with 11 typed rejection reasons and JSON export (no video/audio stored).
7. Optional **Surface Drums** mode using local `AudioWorklet` transient onset detection + shared-clock camera/mic trajectory fusion.
8. Three streamlined modes: **Air Mode**, **Surface Mode**, and **Precision Mode**, starting with an optional 3-pad starter layout (`Snare`, `Hi-Hat`, `Tom`) expandable to the full kit.
