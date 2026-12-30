# Xylophone (`src/instruments/xylophone/`)
- **Layouts:** `8-bar` beginner C-major, `15-bar` extended 2-octave, and `chromatic` (13 bars).
- **Synthesis (`XylophoneAudioEngine.ts`):** Modal pitched percussion supporting `wood` (`1 : 3 : 6` modes) and `metal` (`1 : 2.756 : 5.4` glockenspiel modes) presets.
- **Air Mallet (`airMallet.ts`):** Pure gesture strike detector requiring downward vertical velocity above threshold, entry into a bar zone, and independent per-hand spatial rearming so horizontal sweeps never trigger accidental notes.
