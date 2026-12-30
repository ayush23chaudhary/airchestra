# Custom Instrument Storage (`src/studio/instrumentStorage.ts`)

Stores saved `SavedInstrument` records locally in **IndexedDB** (`airstrings-studio-db`, store `instruments`) with automatic `localStorage` fallback.

Schema (`schemaVersion: 1`): `id`, `name`, `createdAt`, `updatedAt`, `tuning`, `strings[]`.

Never stores camera frames, landmark histories, audio nodes, physics buffers, or transient gestures.

JSON import enforces:
- Max file size (`256 KB`)
- Exact `schemaVersion`
- Max `24` strings
- Finite normalized `[0..1]` coordinates, non-zero lengths, unique IDs
- Sanitized labels and strict `#RRGGBB` hex colors
- Fresh assigned ID on import to prevent silent overwrites
