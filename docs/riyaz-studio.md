# Riyaz Studio, Vocal Analysis, Library & Practice Analytics

## Riyaz Studio (`src/pages/RiyazSessionPage.tsx`)
- **4 Practice Modes (`src/music/playback/practiceEngine.ts`):**
  - `LISTEN`: Passive playback — never scored or counted in analytics.
  - `SING ALONG`: Accompaniment with optional local YIN vocal pitch contour.
  - `GUIDED PLAY`: Live playback with illuminated target keys/strings and note matching.
  - `WAIT FOR ME`: Pauses at each chord/note onset until all required pitches are played; supports Skip, Retry, and Progressive Tempo stepping.
- **Timeline (`MusicalTimelineCanvas.tsx`):** Visible-window Canvas rendering, zoom, click/drag seek, draggable A–B loop handles, Sargam/Western/Both labels (automatically falling back to concise labels on narrow notes).
- **Audio Recordings (`AudioWaveformPlayer.tsx`):** Local Blob waveform rendering, seek, A–B loop, and `preservesPitch` playback speed for WAV/MP3/M4A files. Raw audio is not falsely transcribed to MIDI.

## Optional Local Vocal Pitch Analysis (`src/engines/vocal/`)
- `yinPitchDetector.ts`: YIN CMNDF estimator with RMS silence gating, absolute threshold (octave-error guard), parabolic interpolation, confidence gating, median `PitchSmoother`, and `centsDeviation(detectedHz, expectedHz)`.
- `VocalPitchEngine.ts`: Requests microphone **only** on explicit user click, recommends headphones to prevent speaker bleed, handles permission denial/missing hardware gracefully, and stops all tracks on exit.

## Music Library & Analytics (`src/music/library/libraryStorage.ts`)
- Stored locally in IndexedDB database `airstrings-library-db` (`arrangements`, `sessions`, `audioAssets`).
- Large audio files are stored as IndexedDB `Blob`s — never in `localStorage`.
- Fuzzy search across titles, artist metadata, origin labels, tags, and collections.
- Unavailable queries display: `"Playable arrangement unavailable. Import your notes, MIDI or an authorized recording to continue."`
- `/progress` displays real completed active sessions only (`countsTowardScore: true`), 28-day activity calendar, accuracy trend SVG, frequently missed notes, and a confirmation-gated Delete History action.
