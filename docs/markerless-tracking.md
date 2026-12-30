# Markerless Stick Tracking (Experimental)

> **Status: Experimental (`measured: false`, badged `EST` on stage)**
>
> Markerless tracking does not assume MediaPipe detects arbitrary drumsticks. Physical colour-assisted tape tracking remains the recommended mode for reliable two-stick performance.

## Algorithm (`src/instruments/drums/air/markerlessDetector.ts`)

1. **Grayscale Conversion & Lighting Check:** Computes Rec.601 luminance across the downscaled analysis frame (`192×108` or `256×144`). Flags `lowLight` when mean luminance drops below `0.15`.
2. **3×3 Sobel Edge Magnitude:** Computes horizontal/vertical gradients and tracks fraction of strong edges (`> 0.35`) to flag cluttered rooms (`> 22%` strong edges).
3. **Grip-Constrained Polar Ray Search:** Using each hand's unmirrored raw palm center (MediaPipe landmark `9`), probes `36` rays radiating outward across lengths `[minLengthNorm .. maxLengthNorm]`, sampling centerline and flanking offsets (`±2, ±3 px`) for elongated parallel edges.
4. **Static Background Penalty (Motion Gate):** Compares sampled edge locations against the previous frame's grayscale buffer. When motion energy is near zero (`avgMotion < 0.08`), the ray score is multiplied by `0.25`, strongly suppressing stationary window frames, door edges, furniture outlines, and wall trim.
5. **Conservative Confidence Gate:** Candidates scoring below `0.42` return `null` with an actionable hint instead of fabricating a stick tip.

## Known Limitations

- Cannot reliably track sticks against busy moving backgrounds, patterned clothing, or strong backlight.
- Motion blur during rapid hits softens parallel edges and lowers confidence.
- Stick length and grip-to-tip angle are estimated from 2D projection only (no depth/stereo sensor).
- Always recommends switching to Colour-Assisted tape tips or Hands-Only mode when lighting or clutter degrades tracking.
