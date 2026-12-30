# Physical Keyboard Mapping (`KeyboardEvent.code`)

Default layout:
- **White keys:** `A` (C4), `S` (D4), `D` (E4), `F` (F4), `G` (G4), `H` (A4), `J` (B4), `K` (C5), `L` (D5), `;` (E5), `'` (F5)
- **Black keys:** `W` (C#4), `E` (D#4), `T` (F#4), `Y` (G#4), `U` (A#4), `O` (C#5), `P` (D#5)
- **Controls:** `Space` (bellows pump), `Z`/`X` (octave down/up), `B` (toggle auto/keyboard bellows), `V` (toggle hints), `N` (cycle notation), `↑`/`↓` (pressure target), `Esc` (silence all), `Cmd/Ctrl/Shift+D` (diagnostics — plain `D` stays musical `E4`!).

Key guarantees:
- Auto-repeat ignored for note-on.
- Original sounding MIDI note tracked per physical key code so octave/transpose changes mid-hold never stick notes.
- Safe release on window blur, tab hidden, or instrument switch.
- Note: Physical laptop keyboards have hardware rollover limits (3–6+ simultaneous keys depending on model).
