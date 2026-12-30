# Instrument Registry & Universal Events

- **Registry:** `src/instruments/registry.ts` holds `INSTRUMENT_REGISTRY` (10 unique descriptors), capability flags (`supportsPolyphony`, `supportsSustain`, `supportsPitchBend`, `supportsAutomaticPlayback`, `supportsVelocity`, `supportsChords`), and localStorage favourites/recents helpers.
- **Lazy Loading:** `src/pages/InstrumentPlayPage.tsx` uses `React.lazy` + `Suspense` so each Checkpoint 6 instrument loads its UI and audio synthesis module only when visited.
- **Universal Events:** `src/instruments/events.ts` defines `UniversalMusicalEvent` supporting pitched and unpitched articulations (`NOTE_ON`, `NOTE_OFF`, `PLUCK`, `STRIKE`, `STRUM`, `PITCH_BEND`, `SUSTAIN_ON`, `SUSTAIN_OFF`, `CHOKE`, `ALL_NOTES_OFF`) with deterministic timestamp/ID ordering.
