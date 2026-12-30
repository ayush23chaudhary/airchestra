# Checkpoint 01 — Foundation & Single-String Playable Experience

## Scope Completed

- React + TypeScript (strict) + Vite + pnpm + Tailwind CSS v4 project foundation.
- Local MediaPipe Tasks Vision WASM (`public/wasm/`) and official `hand_landmarker.task` float16 v1 model (`public/models/`).
- Mirrored `getUserMedia` camera engine (`audio: false`) with full error classification, restart support, and visibility safety.
- Dedicated ES module vision Web Worker with latest-frame dropping, GPU → CPU fallback, and throttled main-thread fallback.
- Authoritative `object-fit: cover` coordinate transform utility.
- Configurable 2D One Euro Filter with tracking gap & discontinuity resets.
- Continuous segment-to-segment collision detection with spatial rearming and hysteresis.
- Native Web Audio Karplus-Strong polyphonic `AudioWorklet` synthesizer (with procedural `AudioBuffer` fallback).
- Damped modal stretched-string vibration engine.
- Transparent PixiJS v8 WebGL renderer (with Canvas2D fallback).
- Minimal instrument UI with Camera/Pointer switching, volume, mute, reset, settings drawer, and toggleable developer diagnostics (`D`).
- Vitest unit suite and Playwright E2E suite.

## Known Limitations

- Single vertical string only (multi-string, fretting, chords, and gesture-based creation are intentionally out of scope for Checkpoint 1).
- One hand tracked (`numHands: 1`).
- Physical webcam latency, lighting robustness, and cross-browser GPU-in-worker behavior still require manual verification on target user hardware.

## Recommendations for Checkpoint 2

1. Add multi-string instrument layout configuration (harp/guitar presets) reusing `VirtualString[]` already supported by `StringInteractionEngine`.
2. Add pinch/gesture state machine using the retained 21 hand landmarks.
3. Add two-hand tracking (`numHands: 2`) with distinct `trackingId`s.
4. Profile real-device `worker-gpu` vs `worker-cpu` performance across Chrome, Safari, and Firefox.
