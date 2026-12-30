# Free-Reed Harmonium Synthesis (`public/worklets/harmonium-reed-processor.js`)

- **Method:** Band-limited additive harmonic synthesis (10 weighted partials, strictly skipped above `0.42 × sampleRate` to eliminate aliasing).
- **Registers:** Bass (`−12 st`, warmer roll-off), Male (`0 st`, balanced fundamental), Female (`+12 st`, brighter), plus optional octave Coupler (`±12 st`). Subtle micro-detuning (`±1.4` cents) creates authentic brass-reed richness.
- **Pressure coupling:** Effective reservoir pressure modulates both amplitude and upper-partial brightness bloom while notes remain held.
- **Drones:** 4 dedicated voices (`Sa`, `Pa`, `Ma`, `Ni`) fading smoothly with pressure.
- **Body & safety:** Subtle procedural airflow whisper, pressure-tracked wooden-chamber low-pass filter, `DynamicsCompressorNode`, `Math.tanh` soft limiter, zero allocations inside `process()`.
