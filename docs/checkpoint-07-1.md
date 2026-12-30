# AirDrums Checkpoint 7.1 — Latency Reduction, Missed Strike Recovery & Hybrid Impact Detection

See also: [`docs/airdrums-performance-baseline.md`](./airdrums-performance-baseline.md).

## Original vs Optimized Pipeline

- **Original:** Full-res `createImageBitmap(video)` → drop-when-busy worker → `KalmanFilter2D` (`impactTip`) + laggy `OneEuroFilter2D` (`visualTip`, `minCutoff: 1.8`) → single horizontal crossing line (`Detector A` only) → lazy `AudioContext`/noise-buffer creation on first hit → `DynamicsCompressorNode` (`~6 ms` Web Audio lookahead).
- **Optimized (7.1):**
  - Downscaled `createImageBitmap(video, { resizeWidth, resizeHeight, resizeQuality: 'low' })` + **1-slot replaceable pending latest frame** in both `VisionEngine` and `AirDrumsView` stick worker pump.
  - **4 separate tracking channels:** `rawTip`, `tip` (`alpha-beta` default; switchable `raw` / `one-euro` / `kalman`), responsive `smoothedTip` (`OneEuroFilter2D`, `minCutoff: 3.2, beta: 0.35`), and clamped constant-velocity `predictedTip` (visual/preselection only by default; speculative predictive audio OFF by default).
  - **Dual Strike Engine sharing `strokeId` ownership:** Detector A (continuous crossing, immediate dispatch) + Detector B (bounded motion reversal recovery covering the visible drumhead upper ellipse, fixed to detect both 1-frame bounces and 2-frame decelerated reversals).
  - **Zero-lookahead live percussion bus** (`SharedAudioHost.createLivePercussionBus()` bypassing `DynamicsCompressorNode` with a soft-clipping `WaveShaperNode`) + pre-warmed on camera start / mode switch / mic toggle.
  - **Surface Drums mode:** Local `AudioWorklet` transient onset detector (`/audio/onset-processor.js`) + `fuseOnsetWithSticks()` sharing `strokeId` ownership via `commitExternalStroke()`. Zero mic audio stored or routed to speakers.
  - **Strike Inspector & Telemetry:** Bounded `RingBuffer` stage percentiles (`p50/p90/p95/p99`), `AudioContext.baseLatency` / `outputLatency`, 11 typed rejection reasons, color-coded canvas hitbox/channel overlay, event-only JSON export, and interactive physical benchmark checklist.

## Measured Before vs After Benchmarks (Synthetic Node/V8, `pnpm benchmark:airdrums`)

> **Disclaimer:** Excludes physical webcam exposure, USB transfer, browser decode, and OS/Bluetooth speaker latency. End-to-end physical `< 50 ms` latency requires synchronized external slow-motion video/audio testing.

### Impact Filter & Dual Detector Comparison (5 shallow-to-mid strokes, 30 FPS)

| Filter | Mean Position Lag (norm) | Crossing Only (Before) | Dual A+B After Initial Fix | Dual A+B After Multi-Frame Reversal Fix |
|---|---:|---:|---:|---:|
| `raw` | `0.0000` | `0/5` | `5/5` | **`5/5`** |
| `alpha-beta` (default) | `0.0044` | `0/5` | `0/5` | **`5/5`** |
| `one-euro` | `0.0191` | `0/5` | `5/5` | **`5/5`** |
| `kalman` | `0.0043` | `0/5` | `1/5` | **`5/5`** |

### Colour Segmentation Resolutions (Full-Frame vs ROI `r=0.16`)

| Preset | Resolution | Full p50 / p95 | ROI p50 / p95 |
|---|---|---:|---:|
| Compatibility | `192×108` | `0.73 / 0.90 ms` | `0.06 / 0.18 ms` |
| Balanced | `256×144` | `0.78 / 1.47 ms` | `0.10 / 0.17 ms` |
| High Performance | `320×180` | `1.22 / 1.40 ms` | `0.15 / 0.18 ms` |
| Precision HD | `640×360` | `4.74 / 4.91 ms` | `0.54 / 0.57 ms` |
| Precision VGA | `640×480` | `6.27 / 6.54 ms` | `0.70 / 0.73 ms` |

### Multi-FPS Dual Engine Accuracy (`L=4/4, R=4/4, extra=0`)

- `15 FPS`: `4/4 L, 4/4 R, 0 extra` · p50 `0.003 ms`, p95 `0.019 ms`
- `24 FPS`: `4/4 L, 4/4 R, 0 extra` · p50 `0.003 ms`, p95 `0.005 ms`
- `30 FPS`: `4/4 L, 4/4 R, 0 extra` · p50 `0.003 ms`, p95 `0.005 ms`
- `60 FPS`: `4/4 L, 4/4 R, 0 extra` · p50 `0.003 ms`, p95 `0.005 ms`
- `120 FPS`: `4/4 L, 4/4 R, 0 extra` · p50 `0.003 ms`, p95 `0.004 ms`

### Surface Mode AudioWorklet Onset Core (`128`-sample block)

- `p50 = 0.0020 ms`, `p95 = 0.0030 ms` (well within the `2.67 ms` 48 kHz render quantum).

## How to Test Each Mode

1. **Air Mode (Default, contactless two index fingers):** Open `/play/drums/air` → **Start Camera** (or switch preset to **Starter (3 pads)**). Toggle Settings → **Debug Hitboxes & Channels** and open the bug icon (**Strike Inspector**) to watch raw/strike/rendered/predicted channels and exact recovery bands over the opaque mirrored camera feed.
2. **Surface Mode (Camera + Microphone fusion):** Click **Surface** in the top header → **Mic Off → Mic On** (use headphones!). Gently tap a mousepad, rubber pad, or cardboard practice pad with two sticks/fingers beneath the desired drum target. Never strike your laptop or display.
3. **Precision Mode (Lowest latency, 2 coloured tape markers):** Click **Precision** in the top header (MediaPipe stops completely) → **Calibrate** tab → sample left & right tape tips → select `High Performance (320×180)` or `Precision HD (640×360)` in Settings.
