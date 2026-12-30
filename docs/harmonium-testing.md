# Harmonium Testing & Verification

- **Unit tests (`tests/unit/harmonium.test.ts`, `tests/unit/harmoniumWorklet.test.ts`):** Multi-source key ownership, stuck-note safety, duplicate keymap detection, air reservoir physics, chord/drone consumption, bounded Space stroke mode, long-gap stability, synthetic lid movement/deadzone/stale/out-of-range mapping, Sargam/drone pitch math, practice tracker, safe persistence rules, and real `HarmoniumReedProcessor` AudioWorklet output tests.
- **Browser tests (`tests/e2e/airstrings.spec.ts`):** Physical keyboard key pressing (`KeyA` + `KeyG`), tonic update (`D4 → Sa`), all-registers-disabled warning, honest browser physical-lid unavailability notice, zero console errors.

## Manual MacBook Physical Verification Checklist
1. Open **Harmonium**, verify no camera/mic prompt appears.
2. Play chords (`A–D–G`, `S–F–H`) in Automatic bellows mode and inspect the top-left frequency meter.
3. Switch to **Space** bellows mode, hold `A–D–G` until air drains silent, then tap `Space` to hear sound return smoothly.
4. Drag the pleated **Virtual Bellows** handle with mouse/touch while holding keys.
5. Pull/push **Bass**, **Male**, **Female**, **Coupler**, and **Sa/Pa/Ma/Ni** drone stops.
6. Test **Practice Mode** (`Sargam Ascent`) and **Settings** hint opacity slider.
7. Optional: compile and launch `native/macos/AirStringsLidCompanion` on a compatible MacBook to verify real `IOHIDDevice` hinge readings.
