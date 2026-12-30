# Ukulele (`src/instruments/ukulele/`)
- **Tunings (`ukuleleTheory.ts`):** Standard re-entrant `G4–C4–E4–A4` (`[67, 60, 64, 69]`) and `Low-G` (`[55, 60, 64, 69]`) plus virtual capo (`0–5`).
- **Equal-Temperament Frets:** Positioned using `d(n) = 1 - 2^(-n/12)` (fret 12 is exactly halfway).
- **Chords & Strumming:** Verified shapes for `C`, `G`, `F`, `Am`, `Dm`, and `Em` with custom fretboard tapping. Every strum synthesizes individual string pitches in true directional timing (`down`: 4→3→2→1, `up`: 1→2→3→4).
