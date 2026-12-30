# Instrument Inputs & Shortcut Isolation

Every instrument mounts its own scoped `keydown`/`keyup`/`blur` listener on mount and removes it on unmount, always ignoring editable inputs (`input`, `textarea`, `select`, `contenteditable`) and browser modifier chords (`Cmd`/`Ctrl`/`Alt`).

| Instrument | Key Behaviour | `Space` Meaning |
|------------|---------------|-----------------|
| Harmonium | `A–'` white, `W/E/T/Y/U/O/P` black, `Z/X` octave | Bellows pump |
| Piano | `A–'` white, `W/E/T/Y/U/O/P` black, `Z/X` octave | Sustain pedal |
| Drum Kit | `F` snare, `D` closed HH, `E` open HH, `S/G/H` toms, `W` crash, `R` ride, `J` rimshot | Kick drum |
| Tabla | `A` Ge, `S` Ke, `D` Na, `F` Tin, `G` Tun, `H` Te, `J` Dha, `K` Dhin | Unused |
| Kalimba | `1–8` left tines, `H/J/K/L/U/I/O/P` right tines | Center C4 tine |
| Xylophone | `A–;` sequential bars | Unused |
| Ukulele | `1–6` chords (`C`, `G`, `F`, `Am`, `Dm`, `Em`), `↓`/`↑` strum | Downstroke strum |
