# Marker Colour Calibration

Calibration lives in `calibrateMarkerPatch` (`src/instruments/drums/air/colorSegmentation.ts`) and is surfaced through Step 2 (`Stick Detection`) of the 7-step `CalibrationWizard` (`src/instruments/drums/air/CalibrationWizard.tsx`).

## Sampling Process

1. Position the stick's matte coloured tape tip inside the center dashed sampling ring on the mirrored stage.
2. `AirDrumsView` captures a single `ImageBitmap` and posts `{ type: 'calibrate', id, roiCenter: { x: 0.5, y: 0.5 }, otherProfile }` to `stick.worker.ts`.
3. Pixels inside the ROI are converted to HSV. Neutral glare pixels (`V > 0.96 && S < 0.14`) are counted separately. Candidate coloured pixels require `S >= 0.28 && V >= 0.20` so dark slate/navy background walls are not misclassified as marker tape.
4. Hue mean and spread use circular trig math (`circularMeanHue`, `hueDistanceDeg`) so red tape crossing the `0° / 360°` boundary calibrates accurately.
5. Background separation compares subsampled pixels outside the ring (`r > sqrt(2.4) * roiRadius`) against the candidate profile.

## Quality Checks & Warnings

| Condition | Threshold | Behavior |
|---|---|---|
| Insufficient marker pixels | `< 8` valid pixels | Rejects profile; prompts to move closer or use brighter matte tape |
| Low light | `meanVal < 0.24` | Rejects profile; advises stronger front lighting |
| Glare | `glareRatio > 0.28` | Warns to angle tape away from direct light |
| Too small | `< 12%` of ROI filled | Warns to move closer or widen tape band |
| Background conflict | `> 6%` background pixels match | Warns about matching clothing/background colours |
| Similar left/right colours | Hue distance `< 38°` (`< 28°` rejected) | Warns/rejects so sticks stay distinct when crossing |

## Geometric Calibration Persistence

Saved calibration parameters (`StickCalibrationParams`, schema version `1`) persist **numeric parameters only** in `localStorage` under `airstrings:airdrums:calibration:v1` (zero frames saved). `isCalibrationCompatible()` checks active camera dimensions when a stream starts and warns the user to recalibrate if aspect ratio shifts by `> 15%` or resolution scales by `> 2.2×`.
