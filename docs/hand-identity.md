# Persistent Two-Hand Identity (`src/engines/tracking/HandIdentityTracker.ts`)

MediaPipe does not guarantee consistent ordering of detected hands between frames. `HandIdentityTracker` assigns stable IDs (`hand-1`, `hand-2`) using:

- Minimum-cost permutation matching (comparing both pairings when 2 hands are present).
- Cost terms: predicted palm center displacement (`0.65`), wrist distance (`0.25`), palm scale similarity (`0.08`), and handedness confidence mismatch penalty (`0.08`, soft signal only).
- **Ambiguity protection:** When competing 2-hand assignment costs differ by less than `ambiguityMargin`, tracking is marked `ambiguous` instead of silently swapping active gesture ownership.
- **Independent filtering:** Every hand slot owns separate One Euro Filters for palm, index tip, thumb tip, pinch midpoint, and pinch ratio — filters never blend across hands.
