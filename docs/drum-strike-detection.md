# Drum Strike Detection Engine

Implemented in `src/instruments/drums/air/strikeEngine.ts` (`DrumStrikeEngine`).

## Core Principles

1. **No simple point-in-circle triggering:** Resting or hovering inside a drum pad never triggers audio.
2. **Continuous finite-surface intersection:** Tests the motion segment `P(t) = prev + t*(curr - prev)` against every enabled pad's finite `strikeSurface` segment `S(u) = start + u*(end - start)`, catching fast strikes that cross completely between camera frames.
3. **Interpolated crossing timestamps:** Computes exact `moveFractionT` (`0..1`) and `crossingTimestampMs` between `prevTs` and `currTs`.
4. **Incoming normal alignment:** Checks signed distance transitions (`prev` above surface → `curr` at/below surface) and directional cosine alignment with `-pad.strikeNormal` (`>= 0.42`). Horizontal sweeps and upward recovery strokes are rejected.
5. **Aspect-corrected speed & velocity mapping:** Calculates perpendicular incoming speed in aspect-corrected viewport units/s, rejecting gentle drifts below `minVelocity` (`0.42`). Maps above-threshold speeds through `soft` (`γ=0.58`), `linear` (`γ=1.0`), `expressive` (`γ=0.78`), or `strong` (`γ=1.45`) curves scaled by user sensitivity.

## Per-Stick Independent State Machine

Each stick (`left` / `right`) tracks its own state independently — there is **no global cooldown**:

```text
RESTING → ARMED → DOWNSWING → IMPACT → WAITING_FOR_REBOUND → REARMED
                                              │
                               (must clear reboundClearance)
TRACKING_LOST ← (occluded / invalid / confidence < 0.32)
```

- **Simultaneous hits:** Both sticks can hit different drums or the same drum at the identical timestamp.
- **Single-target resolution:** If one downward stroke crosses stacked/overlapping pads, candidates sort by earliest `moveFractionT`, then composite score (alignment + center proximity), emitting exactly one strike per stroke.
- **Spatial rebound hysteresis:** Prevents chatter/double-triggers around the boundary until the stick lifts `reboundClearance` (`0.045` normalized units) above the struck surface normal.
- **Safety guards:** `occluded: true`, `NaN`/`Infinity`, duplicate timestamps (`dt <= 0`), and long frame gaps (`dt > 300 ms`) never trigger strikes. Reacquisition initializes `prevTip` cleanly without firing.
