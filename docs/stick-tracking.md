# Stick Tracking Architecture

AirDrums exposes a modular `TrackedStick` contract distinguishing **directly measured physical marker tips** (`measured: true`), **experimental visual estimates** (`trackingMode: 'markerless', measured: false`), **virtual/hand-only pointers** (`measured: false`), and **occluded coasted predictions** (`occluded: true, measured: false`).

## Supported Tracking Modes

1. **`color-assisted` (Recommended physical mode)**
   - Users wrap small contrasting matte tape bands near the tips of two ordinary sticks (any distinct colours; red wraparound `355° ↔ 5°` supported).
   - Pure TypeScript `ColorStickSegmenter` executes RGB→HSV conversion, adaptive thresholding, 3×3 erosion noise suppression, 4-connected BFS blob clustering, and zero-allocation scratch buffer reuse inside `src/workers/stick.worker.ts`.
   - Candidate blobs are scored by weighted color match (`0.34`), predicted motion continuity (`0.30`), compact shape/fill ratio (`0.16`), expected calibrated area (`0.12`), and optional hand proximity (`0.08`), with overlap penalty against the opposite stick centroid. Never picks the largest coloured object blindly.
   - Uses a tight ROI search window (`0.16` normalized radius) when both sticks exceed `0.6` confidence, automatically widening to full-frame fallback if a fast swing leaves the ROI.
   - **Approximation note:** The coloured marker centroid represents the tip contact point; if tape is wrapped slightly behind the physical stick end, a small fixed offset exists.

2. **`markerless` (Experimental)**
   - See [`markerless-tracking.md`](./markerless-tracking.md). Always labeled `EST` (`measured: false`).

3. **`hands-only` & `virtual-extension`**
   - Uses existing MediaPipe `VisionEngine` + `HandIdentityTracker` (no sticks required).
   - Tracks index fingertip (default), optional fist/grip anchor, or projects a virtual stick shaft along the palm→index vector. Always labeled `VIRT` (`measured: false`).

## Temporal Filtering & Occlusion Handling

`StickTemporalTracker` (`src/instruments/drums/air/stickFilter.ts`) maintains independent state per stick (`left` / `right`):
- **Dual outputs:** A lightly damped `KalmanFilter2D` (or high-cutoff `OneEuroFilter2D`) produces the low-latency `tip` fed into `DrumStrikeEngine`, while a smoother `OneEuroFilter2D` produces `smoothedTip` for jitter-free rendering.
- **Jump rejection:** Low-confidence (`< 0.85`) single-frame jumps exceeding `maxJumpNorm * max(1, dtMs/33)` are rejected instead of snapping across clutter.
- **Occlusion coasting:** Missing observations up to `occlusionCoastMs` (`120 ms`) return a predicted pose flagged `occluded: true, measured: false` for smooth visuals only; `DrumStrikeEngine` strictly ignores occluded samples so no phantom hits fire.
- **Stale reset:** Gaps longer than `staleResetMs` (`240 ms`) reset filters and velocity cleanly to avoid bridging across dropouts.
