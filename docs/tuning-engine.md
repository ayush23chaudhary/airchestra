# Dynamic Tuning Engine (`src/music/tuning.ts`)

Three tuning modes:
1. **Physical Length (`physical`):** `f = (1 / (2L)) * sqrt(T / mu)` mapped from resolution-independent normalized string length into virtual meters (`0.08 + normLen * 0.84`). Doubling length halves frequency at fixed tension & density.
2. **Scale Snap (`scale-snap`):** Computes continuous frequency, converts to fractional MIDI pitch, and snaps to the nearest allowed note in the selected scale with note-boundary hysteresis (`0.22` semitones) to prevent flickering.
3. **Manual Pitch (`manual`):** Fixed MIDI note preserved across moves and resizes.
