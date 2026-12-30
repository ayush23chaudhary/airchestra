# Kalimba (`src/instruments/kalimba/`)
- **Layout (`kalimbaLayout.ts`):** Authentic 17-tine C-major alternating center-out layout — center tine is lowest (`C4 = MIDI 60`), ascending outward right (`E4, G4, B4...`) and left (`D4, F4, A4...`).
- **Synthesis (`KalimbaAudioEngine.ts`):** Clamped-free metallic beam overtone ratios (`1 : 2.756 : 5.404`) with independent fast upper-partial decay and soft thumb-click transient.
- **Playability:** Multi-touch friendly for two-thumb mobile playing, plus configurable tuning transpose and sustain.
