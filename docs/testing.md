# Testing & Verification (Checkpoint 2)

## Commands

- `pnpm test` — Vitest unit tests (music theory, instrument model, multi-string collision, per-pointer rearming, strum scheduler, 20-voice AudioWorklet, physics, persistence, coordinates, One Euro Filter).
- `pnpm benchmark` — Deterministic synthetic replay matrix (`1, 4, 6, 8, 12, 16` strings × `15, 24, 30, 60, 120` FPS × 5 sweep scenarios = **150 scenarios**).
- `pnpm test:e2e` — Playwright Chromium end-to-end tests against production `dist/`.

## Manual Physical Webcam Checklist

1. Start locally via `pnpm dev` and open `http://localhost:5173`.
2. Click **Start Camera** and confirm browser prompts for camera only (no microphone).
3. Verify mirrored video aligns with the Virtual Harp strings and note labels remain legible over your room lighting.
4. Open Diagnostics (`D`) and confirm `Vision Mode` (`worker-gpu` or `worker-cpu`) and live `Tracking`.
5. Sweep your index fingertip slowly and rapidly across all 8 strings left→right and right→left:
   - Events trigger in chronological order with natural strum spacing.
   - No duplicate notes from tiny wobble near a string.
6. Switch to 12 and 16 strings and test rapid sweeps for audio balance (no clipping) and smooth rendering.
7. Remove hand from frame and re-enter on the opposite side: zero accidental plucks.
8. Test camera denial, Stop Camera, restart without refresh, resize, and fullscreen.
