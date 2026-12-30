# AirDrums Adaptive Layout & Customization

Implemented in `src/instruments/drums/air/drumLayout.ts` and rendered in `src/instruments/drums/air/AirDrumsCanvas.tsx`.

## Normalized Coordinate Presets

All pad positions and strike surfaces use normalized viewport coordinates `[0..1]`:

- **`beginner` (4 pads):** Large, comfortably spaced Hi-Hat, Snare, Tom, Crash targets.
- **`compact` (5 pads):** Tightened footprint for smaller webcams or desk distances.
- **`acoustic` (8 pads, default):** Crash, Hi-Hat, Snare, High Tom, Mid Tom, Ride, Floor Tom, Kick.
- **`rock`:** Acoustic layout template.
- **`jazz` (5 pads):** Emphasizes Ride cymbal and Rack/Floor Toms.
- **`electronic` (6 pads):** Balanced horizontal pad arc with FX Crash and Rim.
- **`custom`:** Saved user layout persisted in `localStorage` under `airstrings:airdrums:layout:v1`.

## Responsive Aspect Preservation

In `AirDrumsCanvas.tsx`, vertical radius clamps to `Math.min(pad.radiusY * h, rx * (isCymbal ? 0.54 : 0.72))` so drum shells and cymbals keep believable perspective ellipses on both wide desktop (`1440×900`) and tall portrait mobile (`390×844`) viewports. Hit testing (`findPadAt`) applies the exact same formula so pointer/touch regions match rendered geometry pixel-for-pixel.

## Customization & Place-by-Striking

- **Drag to reposition** directly on stage in the `Customize` tab.
- **Left-handed mirror (`mirrorDrumLayout`)** flips `x → 1 - x` and negates `rotation`, rebuilding `strikeSurface` and `strikeNormal`.
- **Overlap & edge validation (`validateDrumLayout`)** flags closely overlapping pads or edge targets near viewport boundaries.
- **Place-by-Striking (`PlaceByStrikingAggregator`)** collects downward strike samples (3 hits in UI), computes median position, rejects outliers further than `0.25` normalized units, and moves the selected pad cleanly.
