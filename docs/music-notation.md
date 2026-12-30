# Musical Notation Parser

Implemented in `src/music/notation/parser.ts` (pure TypeScript, no DOM dependencies).

## Supported Systems

### Western Notation
- Letters `A`–`G`, sharps `#`, flats `b`, optional octave `0`–`8` (default `4`).
- Durations via `/0.5`, `/2`, `:2`, `:0.5`, or tie extension `-`.
- Rests via `R`, `_`, or `rest` (optional duration suffix).
- Chords via `[C4 E4 G4]` (optional duration suffix after `]`).
- Bar separators `|` and repeats `|: ... :|`.
- Metadata headers: `title:`, `tempo:`, `bpm:`, `time:`, `tonic:`.

### Indian Sargam Notation
- Shuddha swaras: `Sa`, `Re`, `Ga`, `Ma`, `Pa`, `Dha`, `Ni` (also short forms `S R G M P D N`).
- Komal swaras: `re`, `ga`, `dha`, `ni` (`r g d n`).
- Tivra Ma: `Ma#`, `ma#`, `M#`.
- Lower octave (mandra): `.Sa`, `,Sa`, `Sa.`, `Sa,`.
- Upper octave (taar): `Sa'`, `Sa^`.
- Chords `[Sa Ga Pa]`, rests `_`, repeats `|: ... :|`, durations `/0.5` or `:2`.

## Validation & Error Reporting

Unknown or malformed tokens are never silently discarded. `parseNotation()` returns:
- `errors`: array of `{ line, column, token, message }`
- `originalInput`: exact preserved user text for inline editing.

Header matching strictly requires `title|tempo|bpm|time|tonic` on lines without `|` so musical tokens like `Sa:4 | Pa:4` are never misinterpreted as headers.
