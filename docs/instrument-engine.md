# Instrument Engine & Music Theory

## Domain Model (`src/instruments/InstrumentModel.ts`)

Immutable definitions are strictly separated from mutable runtime state:

- **`StringDefinition`** — `id`, normalized `start`/`end`, authoritative `midiNote`, `label`, `damping`, `gain`, `thickness`, `color`, `enabled`, `muted`.
- **`InstrumentDefinition`** — `id`, `name`, `type` (`'single' | 'harp' | 'custom'`), `strings`, and `InstrumentConfiguration`.
- Controlled helpers: `addStringToInstrument`, `removeStringFromInstrument`, `updateStringInInstrument` (rejecting invalid/zero-length/NaN strings).

## Authoritative Pitch Source (`src/music/theory.ts`)

All pitches derive from integer MIDI note numbers using equal temperament:

```
frequency = referenceFrequency * 2 ^ ((midiNote - 69) / 12)
```

Default reference tuning: **A4 = 440 Hz**.

Supported scales:
- Major (`[0, 2, 4, 5, 7, 9, 11]`)
- Natural Minor (`[0, 2, 3, 5, 7, 8, 10]`)
- Major Pentatonic (`[0, 2, 4, 7, 9]`)
- Minor Pentatonic (`[0, 3, 5, 7, 10]`)
- Chromatic (`[0..11]`)

## Virtual Harp Layout

- Presets: **4, 6, 8 (default), 12, 16 strings**.
- Default: 8 strings, C Major, C4 → C5 ascending left-to-right.
- Supports optional graduated harp silhouette lengths and left-handed descending pitch order.
- C strings highlight in `#5DE4FF`, F strings in `#A78BFA`, others in `#B9F4FF`.
- On narrow viewports (< 42 px spacing), displays a non-blocking recommendation banner without silently changing the instrument.
