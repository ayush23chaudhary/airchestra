<div align="center">

<img src="public/favicon.svg" alt="Airchestra logo" width="68" height="68" />

# airchestra

**A local-first spatial music & Riyaz studio right in your browser.**  
Play 10 synthesized instruments, drum in mid-air with your webcam, build custom two-hand pinch instruments, and practice with real-time pitch & notation feedback — **zero uploads, zero accounts, zero dedicated hardware.**

<p>
  <a href="https://github.com/ayush23chaudhary/airchestra/actions/workflows/ci.yml"><img src="https://github.com/ayush23chaudhary/airchestra/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <img src="https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white" alt="TypeScript strict" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white" alt="Vite 8" />
  <img src="https://img.shields.io/badge/Web%20Audio-Local%20DSP-DDB77A" alt="Web Audio DSP" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-72D9C2" alt="MIT License" /></a>
</p>

<p>
  <a href="#-quick-start">Quick Start</a> ·
  <a href="#-whats-inside">Features</a> ·
  <a href="#-architecture">Architecture</a> ·
  <a href="#-keyboard-shortcuts">Shortcuts</a> ·
  <a href="#-deploy-on-vercel">Deploy on Vercel</a> ·
  <a href="#-documentation">Docs</a>
</p>

</div>

---

## ✨ What's Inside

Built with real-time DSP, Web Workers, `AudioWorklet` processors, and local MediaPipe computer vision — all running **100% locally inside your browser**.

| Experience | Route | Highlights |
|---|---|---|
| **AirDrums Studio** | `/play/drums/air` | Webcam spatial percussion with **Air Mode** (2 index fingers), **Surface Mode** (camera + mic AudioWorklet transient fusion), **Precision Mode** (calibrated 2-colour tape markers), dual crossing + reversal-recovery strike engine, Ghost Drummer, event-only replays & **Strike Inspector** diagnostics |
| **Indian Harmonium** | `/play/harmonium` | Camera-free laptop keyboard & touch harmonium with Bass/Male/Female stops, drones, pleated bellows reservoir, translucent Sargam/Western hints, and optional macOS lid sensor companion |
| **88-Key Piano** | `/play/piano` | Full A0–C8 range, multi-partial inharmonic procedural synthesis (Grand / Upright / Soft / Bright), `Space` sustain pedal & Smart Chord Assistant |
| **Custom String Studio** | `/create` | Pinch both hands in mid-air (or drag with mouse) to stretch, tune, edit, undo/redo, and save arbitrary-angle Karplus-Strong string instruments locally |
| **Virtual Harp** | `/play/harp` | 4–16 tuned strings with continuous `t`-sorted sweep collision, 20-voice polyphonic Karplus-Strong `AudioWorklet`, and optional webcam tracking |
| **Indian Tabla** | `/play/tabla` | Dayan & Bayan with Syahi/Edge zones, 8 configurable bol presets, drag pitch bend, and circular Taal visualizer (Teentaal, Dadra, Keharwa, Rupak) |
| **Kalimba, Xylophone & Ukulele** | `/play/*` | 17-tine wooden thumb piano, 8/15/chromatic modal bars, and 4-string re-entrant/low-G ukulele with virtual capo & strumming |
| **Acoustic Drum Kit** | `/play/drums` | 10-piece kit with authentic open→closed hi-hat choking and perspective drumhead animations |
| **Riyaz Practice Studio** | `/riyaz` | Paste **Sargam** or **Western** notation, import **MIDI / MusicXML / local audio**, practice with *Listen / Guided / Wait for Me / Sing Along* (live YIN vocal pitch detection), independent tempo (`0.25×–2.00×`) & pitch shift, and honest practice analytics |
| **Feature Guide** | `/guide` | Interactive first-time consumer map, launch directory, shortcut cheat sheet, and hardware tips |

---

## 🔒 Privacy & Local-First Guarantee

- **No backend, no database, no login, no analytics uploads.**
- Webcam hand/stick tracking runs entirely locally via **Web Workers** + locally served **MediaPipe WASM**.
- Microphone onset & vocal pitch detection run transiently in memory via local **`AudioWorklet` / Web Audio API** — never recorded or uploaded by default.
- Saved instruments, imported notation, replays (numeric events only), and preferences stay strictly inside your browser's `localStorage` and `IndexedDB`.

---

## 🚀 Quick Start

**Prerequisites:** Node.js `>= 22` and `pnpm`.

```bash
git clone https://github.com/ayush23chaudhary/airchestra.git
cd airchestra
pnpm install
pnpm dev
```

Open **`http://localhost:5173`** and visit **`/guide`** (or click **Feature Guide** on the Home screen) to explore everything available.

### Common Scripts

```bash
pnpm dev                  # Start Vite dev server
pnpm typecheck            # Strict TypeScript check (tsc -b --noEmit)
pnpm lint                 # ESLint across src/ and tests/
pnpm test                 # Vitest unit test suite (25 files, 138 tests)
pnpm test:e2e             # Playwright Chromium E2E suite (19 tests)
pnpm benchmark            # Audio/collision microbenchmark
pnpm benchmark:airdrums   # AirDrums tracking/filter/dual-strike benchmark
pnpm build                # Typecheck + production bundle -> dist/
pnpm preview              # Preview production bundle locally
```

---

## 🏗 Architecture

High-frequency audio, physics, vision, and collision loops live **outside React** in headless TypeScript engines, Web Workers, and `AudioWorklet` processors so React never re-renders per frame.

```text
Webcam / Mic / Keyboard / Pointer
   │
   ├──► src/workers/vision.worker.ts   (MediaPipe HandLandmarker, 2 hands, GPU → CPU fallback)
   ├──► src/workers/stick.worker.ts    (Downscaled HSV segmentation & experimental markerless)
   ├──► public/audio/onset-processor.js (Zero-alloc AudioWorklet transient onset detector)
   │
   ▼
Authoritative Coordinate Mapping (src/utils/coordinates.ts — single mirror rule)
   │
   ▼
Domain Engines (DOM-free pure TS — fully unit tested in Vitest)
   ├──► Dual Strike Engine (continuous crossing + bounded reversal recovery + strokeId dedup)
   ├──► Multi-String Collision & Harmonium Bellows Physics
   ├──► Western / Sargam Notation Parser & Universal Beat Timeline
   └──► SharedAudioHost (zero-lookahead live percussion bus + Karplus-Strong & Reed AudioWorklets)
   │
   ▼
Ref-Driven Canvas / PixiJS Renderers + Thin React 19 UI Shell
```

### Project Structure

```text
src/
  app/              # Router, ErrorBoundary-wrapped shell, Zustand low-freq store
  components/       # Shared UI primitives, AppShell, Riyaz modals
  engines/          # CameraEngine, VisionEngine, OneEuroFilter, HandIdentityTracker
  instruments/      # Registry + Piano, Drums, AirDrums, Harmonium, Tabla, Kalimba, Xylophone, Ukulele
  music/            # SharedAudioHost, notation parser, MIDI/MusicXML import, YIN pitch, playback
  pages/            # Home, PlayHub, Guide, Riyaz, Library, Progress, Settings, 404
  studio/           # Custom two-hand pinch string studio & IndexedDB storage
  workers/          # vision.worker.ts, stick.worker.ts
public/
  audio/            # onset-processor.js (Surface Mode AudioWorklet)
  models/           # Locally served MediaPipe hand_landmarker.task
  wasm/             # Locally served MediaPipe WASM runtime
  worklets/         # Karplus-Strong & Harmonium free-reed AudioWorklet processors
native/macos/       # Optional macOS Swift lid-angle companion for Harmonium bellows
tests/              # 25 Vitest unit suites + 19 Playwright Chromium E2E tests
docs/               # Architecture, benchmarks, hardware checklists, checkpoint reports
```

---

## ⌨️ Keyboard Shortcuts

| Workspace | Keys |
|---|---|
| **Piano & Harmonium** | `A–L ; '` white keys · `W E T Y U O P` black keys · `Z`/`X` octave shift · `Space` sustain pedal / manual bellows |
| **Acoustic Drums & AirDrums** | `Space` kick · `F` snare · `D` closed HH · `E` open HH · `S`/`G`/`H` toms · `W` crash · `R` ride · `J` rimshot |
| **AirDrums Only** | Hold `Shift` for open Hi-Hat · `Esc` silence all audio |
| **Indian Tabla** | `A` Ge · `S` Ke · `D` Na · `F` Tin · `G` Tun · `H` Te · `J` Dha · `K` Dhin |
| **Custom Studio** | `C` create · `P` play · `E` edit · `Cmd/Ctrl+Z` undo · `Delete` remove selected · `Space` silence |

---

## ▲ Deploy on Vercel

This repository includes a pre-configured [`vercel.json`](vercel.json) with SPA fallback rewrites (so refreshing `/play/drums/air`, `/guide`, or `/riyaz/...` never 404s) and optimal immutable cache headers for `/wasm/*` and `/models/*`.

1. Go to [vercel.com/new](https://vercel.com/new) and import **`ayush23chaudhary/airchestra`**.
2. Vercel auto-detects **Vite** using `vercel.json`:
   - Install Command: `pnpm install --frozen-lockfile`
   - Build Command: `pnpm build`
   - Output Directory: `dist`
3. Click **Deploy**. (HTTPS is enabled automatically, which browsers require for webcam and microphone access.)

---

## 📊 Verification Status (Honest Engineering Note)

- **Automated software verification:** `pnpm typecheck` (0 errors), `pnpm lint` (0 errors, 0 warnings), `pnpm test` (**25/25 files, 138/138 passed**), `pnpm build` (clean), `pnpm test:e2e` (**19/19 Chromium tests passed**).
- **Synthetic vs physical testing:** Unit tests and CPU microbenchmarks validate deterministic geometry, HSV wraparound, dual-strike detection (`15–120 FPS`), and `AudioWorklet` onset math. Real webcam exposure delay, room lighting, Bluetooth speaker latency, and live ergonomic feel require physical hardware testing — see [`docs/airdrums-hardware-testing.md`](docs/airdrums-hardware-testing.md).

---

## 📚 Documentation

- **AirDrums (Checkpoint 7 & 7.1):** [Summary](docs/checkpoint-07.md) · [Latency & Recovery (7.1)](docs/checkpoint-07-1.md) · [Perf Baseline](docs/airdrums-performance-baseline.md) · [Architecture](docs/airdrums-architecture.md) · [Tracking](docs/stick-tracking.md) · [Calibration](docs/marker-calibration.md) · [Markerless (Exp.)](docs/markerless-tracking.md) · [Strike Detection](docs/drum-strike-detection.md) · [Performance](docs/airdrums-performance.md) · [Hardware Testing](docs/airdrums-hardware-testing.md)
- **Harmonium (Checkpoint 4):** [Summary](docs/checkpoint-04.md) · [Architecture](docs/harmonium-architecture.md) · [Bellows](docs/bellows-physics.md) · [Synthesis](docs/reed-synthesis.md) · [Keyboard](docs/keyboard-mapping.md) · [Sargam](docs/sargam-and-tuning.md) · [macOS Lid](docs/macos-lid-integration.md)
- **Platform Evolution:** [Checkpoint 01](docs/checkpoint-01.md) · [Checkpoint 02](docs/checkpoint-02.md) · [Checkpoint 03](docs/checkpoint-03.md) · [Checkpoint 05](docs/checkpoint-05.md) · [Checkpoint 06](docs/checkpoint-06.md)

---

## 🤝 Contributing & License

Contributions are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).  
Released under the [MIT License](LICENSE).
