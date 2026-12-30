# AirDrums Performance Benchmarks

> **Measurement disclaimer:** The timings below were collected in Node.js (via Vite SSR) on synthetic RGBA pixel buffers using `performance.now()`. They **exclude** physical webcam exposure/sensor latency, USB transfer, browser `createImageBitmap` decode overhead, main-thread compositor latency, and OS audio buffer latency. Physical end-to-end `< 50 ms` motion-to-sound latency **cannot** be claimed from JavaScript benchmarks alone.

## Reproducing

```bash
pnpm benchmark:airdrums
```

Script: [`scripts/benchmark-airdrums.ts`](../scripts/benchmark-airdrums.ts) / [`scripts/run-airdrums-benchmark.mjs`](../scripts/run-airdrums-benchmark.mjs).

## Recorded Results (2026-12-30, Node v26.4.0, macOS 27.0.1)

### Colour Segmentation (`ColorStickSegmenter`, 40 measured iterations after 8 warmup)

| Performance Preset | Resolution | Full-Frame p50 | Full-Frame p95 | ROI (`r=0.16`) p50 | ROI p95 |
|---|---|---:|---:|---:|---:|
| Compatibility | `192×108` | `0.44 ms` | `1.14 ms` | `0.06 ms` | `0.18 ms` |
| Balanced | `256×144` | `0.77 ms` | `0.83 ms` | `0.09 ms` | `0.10 ms` |
| High Performance | `320×180` | `1.17 ms` | `1.25 ms` | `0.14 ms` | `0.14 ms` |

### Experimental Markerless Detection (`MarkerlessStickDetector`, 25 measured iterations after 4 warmup)

| Resolution | p50 | p95 |
|---|---:|---:|
| `192×108` | `0.31 ms` | `0.33 ms` |
| `256×144` | `0.30 ms` | `0.30 ms` |

### Temporal Filter + Strike Engine (`StickTemporalTracker` + `DrumStrikeEngine`)

Deterministic alternating sequence across `0..2000 ms` (4 expected hits per stick):

| Simulated FPS | Expected (L/R) | Detected (L/R) | Extra | Filter+Strike p50 | p95 |
|---:|---:|---:|---:|---:|---:|
| `15` | `4 / 4` | `4 / 3` | `0` | `0.006 ms` | `0.172 ms` |
| `24` | `4 / 4` | `4 / 4` | `0` | `0.004 ms` | `0.013 ms` |
| `30` | `4 / 4` | `4 / 4` | `0` | `0.004 ms` | `0.007 ms` |
| `60` | `4 / 4` | `4 / 4` | `0` | `0.003 ms` | `0.006 ms` |
| `120` | `4 / 4` | `4 / 4` | `0` | `0.002 ms` | `0.004 ms` |

**Honest 15 FPS note:** In the benchmark script's phase-shifted right-hand wave (`phaseR = (t + 250) % 500`), the right stick initialized already *below* the pad at `t = 0`, leaving 1 missed initial edge at `15 FPS` (`66.7 ms` sample spacing) under Kalman damping, whereas raw `DrumStrikeEngine` unit tests starting cleanly above the pad detect `4/4` at all five rates (`15/24/30/60/120 FPS`). On real hardware, 30–60 FPS webcams are strongly recommended for crisp stick tracking.
