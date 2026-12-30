# Contributing to Airchestra (AirStrings)

Thank you for your interest in contributing to **Airchestra**!

## Development Setup

```bash
pnpm install
pnpm dev
```

Open `http://localhost:5173`.

## Quality Gates

Before opening a pull request, please ensure all checks pass locally:

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

For browser E2E tests (optional locally, requires Chromium):

```bash
pnpm test:e2e
```

## Engineering Guidelines

- **Strict TypeScript** — keep `src/` modules typed cleanly with no `any` leaks.
- **Local-first privacy** — never upload webcam frames, microphone audio, or user musical files to external servers.
- **Pure DSP / geometry cores** — keep tracking, collision, audio theory, and parser logic DOM-free so Vitest tests them deterministically under `tsconfig.node.json`.
- **Keep React off the hot frame path** — high-frequency audio, physics, and tracking live in mutable refs, Web Workers, and `AudioWorklet` processors.
- **Honest verification** — distinguish synthetic unit tests from real-hardware webcam/microphone measurements.

## Reporting Issues

Open a GitHub Issue including:
1. Browser & OS version
2. Active instrument / mode (e.g. AirDrums Air vs Surface vs Precision)
3. Steps to reproduce and console errors if any
4. Optional JSON export from AirDrums **Strike Inspector** (contains event telemetry only — zero video/audio)
