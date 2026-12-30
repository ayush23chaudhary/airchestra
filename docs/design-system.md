# Design System — AirStrings Studio

## Color Tokens (`src/styles/index.css`)

| Role | Token | Value |
|------|-------|-------|
| Canvas background | `--color-studio-bg` | `#0D0E12` |
| Surface | `--color-studio-surface` | `#17191F` |
| Elevated surface | `--color-studio-elevated` | `#20232B` |
| Primary text | `--color-studio-ink` | `#F3F0E9` |
| Secondary text | `--color-studio-muted` | `#9599A5` |
| Primary accent (warm brass) | `--color-studio-accent` | `#DDB77A` |
| Active note | `--color-studio-note` | `#72D9C2` |
| Creative accent | `--color-studio-creative` | `#A995EF` |
| Warning | `--color-studio-warning` | `#E9A36B` |
| Error | `--color-studio-error` | `#E47878` |

## Typography (Locally Bundled)

- **Display:** `Instrument Serif` (`@fontsource/instrument-serif`)
- **Interface:** `Manrope` (`@fontsource/manrope`)
- **Numerical / Notation:** `IBM Plex Mono` (`@fontsource/ibm-plex-mono`)

All fonts are bundled locally into `dist/assets/*.woff2` — no runtime Google Fonts or CDN requests are made.

## Accessibility & Motion

- Focus-visible rings use `#DDB77A`.
- All animations respect `@media (prefers-reduced-motion: reduce)` and the in-app Reduced Motion toggle.
- Icons use `lucide-react` vector icons — no emoji are used as interface icons.
- Reusable studio primitives live in `src/components/ui/StudioPrimitives.tsx`.
