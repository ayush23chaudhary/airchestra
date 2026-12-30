# Piano (`src/instruments/piano/`)
- **Range:** 88-key standard A0–C8 (`MIDI 21–108`) with adjustable visible octaves (`2`, `3`, `4`) and navigation buttons.
- **Synthesis:** Multi-partial stretched inharmonic procedural synthesis (`f_n = n·f0·√(1 + B·n²)`) on `SharedAudioHost` with `Grand`, `Upright-Inspired`, `Soft / Felt`, and `Bright` presets plus subtle hammer noise transient. Approximate procedural model — not sampled acoustic piano recordings.
- **Polyphony:** Bounded at 24 simultaneous voices with oldest-voice stealing.
- **Smart Chord Assistant (`chords.ts`):** Detects major, minor, diminished, augmented, sus2/sus4, seventh chords, and inversions; reports ambiguous interpretations honestly.
