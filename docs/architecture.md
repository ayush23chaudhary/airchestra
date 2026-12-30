# Architecture (Checkpoint 2)

AirStrings separates high-frequency real-time processing from React UI state. `AirStringsRuntime` owns the single `requestAnimationFrame` loop and wires independent engines together via typed interfaces.

```mermaid
flowchart LR
    Cam[CameraEngine] --> Vis[VisionEngine + Worker]
    Vis --> Coords[cameraToViewport]
    Ptr[PointerInputManager] --> Stab[TrackingStabilizer]
    Coords --> Stab
    Inst[InstrumentModel + MusicTheory] --> Int[StringInteractionEngine]
    Stab --> Int
    Int -->|Ordered PluckEvent Batch| Sched[StrumScheduler]
    Sched --> Aud[20-Voice KarplusStrong AudioWorklet]
    Int -->|PluckEvent| Phys[Multi-String Physics]
    Phys --> Rend[PixiJS v8 Multi-String Renderer]
    Int --> Diag[DiagnosticsOverlay]
```

## Key Separation Principles

- **Authoritative pitch:** Integer MIDI notes in `InstrumentDefinition` converted via `src/music/theory.ts`.
- **Immutable definitions vs mutable state:** `StringDefinition` holds geometry, MIDI note, damping, gain, thickness, color, enabled/muted flags. Vibration, voice energy, and per-pointer rearming live solely inside runtime engines.
- **No React per-frame updates:** Zustand holds only persisted low-frequency preferences (`airstrings:config:v2`).
- **Unified input pipeline:** Camera, mouse, touch, and deterministic replay share the exact same collision, scheduling, audio, and physics engines.
- **See also:** [instrument-engine.md](instrument-engine.md), [collision-engine.md](collision-engine.md), [audio-engine.md](audio-engine.md).
