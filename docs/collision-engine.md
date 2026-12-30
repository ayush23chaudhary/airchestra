# Multi-String Collision & Rearming Engine

## Continuous Segment-to-Segment Intersection (`src/engines/interaction/collision.ts`)

For movement `P(t) = P0 + t(P1 - P0)` and string `S(u) = S0 + u(S1 - S0)`:

- Valid finite crossing requires `0 <= t <= 1` and `0 <= u <= 1` (with tiny endpoint tolerance `0.002`).
- Rejects zero-length segments, non-positive `dt`, non-finite values, and parallel/collinear segments via scaled cross-product tolerance.
- Uses **aspect-ratio-corrected perpendicular velocity** mapped through a nonlinear curve (`pow(norm, 0.72) * sensitivity`) clamped to `[0.08, 1.0]`.

## Chronological Ordering (`src/engines/interaction/StringInteractionEngine.ts`)

Every frame collects **all** valid candidate intersections across enabled, unmuted strings and sorts them strictly in ascending order of movement fraction **`t`**. A fast left-to-right sweep emits `harp-0 → harp-1 → ... → harp-N` regardless of array storage order; a reverse sweep emits the exact opposite sequence.

## Independent Per-(String, Pointer) Rearming State Machine

States:
- `READY` — Eligible to pluck, outside approach zone.
- `APPROACHING` — Eligible to pluck, inside approach zone.
- `TRIGGERED` — Crossing detected.
- `WAITING_FOR_CLEARANCE` — Pluck emitted while fingertip ended close to string; blocks jitter retriggers until perpendicular distance exceeds `rearmDistance`.
- `REARMED` — Cleared string (or fast single-frame swipe cleared immediately); eligible for next crossing.

Thresholds scale dynamically with local adjacent-string spacing:
- `rearmDistance = min(baseRearmDistance, localSpacing * 0.36)`
- `hysteresisBand = min(baseHysteresisBand, rearmDistance * 0.45)`

A secondary time guard (`minTimeGuardMs = 28 ms`) suppresses ultra-fast sensor bounce. Tracking loss, long gaps (`> 220 ms`), or source changes reset history without emitting plucks.
