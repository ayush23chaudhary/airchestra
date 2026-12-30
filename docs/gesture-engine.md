# Gesture Engine & Pinch Detection

## Scale-Invariant Pinch Ratio (`src/engines/gesture/PinchDetector.ts`)

```
pinchRatio = distance(landmark[4], landmark[8]) / palmScale
```

All distances are evaluated in aspect-ratio-corrected normalized coordinates. Starting configurable thresholds (not universal constants):
- `activationRatio`: `0.25` (sustained for `confirmMs = 55 ms`)
- `releaseRatio`: `0.40` (sustained for `releaseConfirmMs = 45 ms`)

States: `OPEN → PINCH_CANDIDATE → PINCHED → RELEASE_CANDIDATE → RELEASED`, plus `TRACKING_LOST` (always emits `PINCH_CANCELLED`, never `PINCH_ENDED`).

## Semantic Events (`src/engines/gesture/GestureEngine.ts`)

Emits `HAND_APPEARED`, `HAND_UPDATED`, `HAND_LOST`, `PINCH_STARTED`, `PINCH_MOVED`, `PINCH_ENDED`, `PINCH_CANCELLED` completely decoupled from rendering, audio, React, and string storage.

## Calibration (`src/engines/gesture/GestureCalibration.ts`)

Optional local flow collecting open and pinched ratio medians; requires separation ≥ `0.18` before updating scalar thresholds, otherwise retains safe defaults.
