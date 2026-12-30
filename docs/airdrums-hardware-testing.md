# AirDrums Physical Hardware Validation Checklist

Headless Chromium and synthetic RGBA unit tests **cannot** replace real webcam testing with physical sticks. Complete this checklist on target laptops and phones before claiming physical tracking accuracy or end-to-end latency.

## Setup Preparation

- [ ] Two elongated sticks (drumsticks, chopsticks, or pencils) wrapped near each tip with small matte bands of distinct contrasting colours (avoid glossy tape; avoid matching shirts/walls).
- [ ] Front-facing webcam unobstructed; user seated approximately arm's length back with shoulders and full swing range visible.
- [ ] Browser permission granted locally (verify zero external network uploads in DevTools Network tab).

## Verification Matrix

- [ ] **Calibration warnings:** Test in dim room (low-light warning appears), pointing bright lamp directly at tape (glare warning), matching coloured wall (background-conflict warning), and two close hues (similarity warning).
- [ ] **Bright vs dim room tracking:** Confirm `L`/`R` confidence dots stay lit and `MEAS` badges track the physical tips reliably under daylight, warm indoor LED, and dim lamp lighting.
- [ ] **Fast swings & motion blur:** Perform brisk snare/hi-hat 8th-note patterns; inspect Diagnostics HUD `Analysis (ms)`, `Drop`, and whether ROI widens cleanly to full-frame without swaps.
- [ ] **Stick crossing:** Cross sticks intentionally in front of the torso; verify left/right IDs do not swap and no phantom strikes fire.
- [ ] **Occlusion & reacquisition:** Hide one stick behind your body briefly and re-enter; verify `OCCL` badge appears and zero phantom hits trigger upon disappearance or re-entry.
- [ ] **No phantom triggers:** Hold sticks still inside a pad area, sweep horizontally across pads, and lift upward cleanly — confirm zero unintended audio triggers.
- [ ] **Independent simultaneous hits:** Strike snare + hi-hat together, and both sticks on snare together; confirm dual audible hits.
- [ ] **Markerless (Experimental):** Switch Stick Tracker to `Markerless Sticks (Experimental)` against plain vs cluttered walls; confirm static door/window frames do not steal ownership and `EST` badge displays clearly.
- [ ] **Hands-Only / Virtual Extension:** Switch to `Hands Only` without sticks; verify `VIRT` badge and playable response.
- [ ] **Aspect ratio & resize:** Resize browser window and toggle fullscreen; confirm drum alignment matches mirrored webcam preview (`object-cover` cropping).
- [ ] **Physical latency check:** Record a slow-motion smartphone video (120–240 fps) capturing both physical hand peak reversal and speaker/waveform onset to measure true end-to-end motion-to-sound latency (do not rely on JS timestamps).
- [ ] **Kick & Hi-Hat pedal:** Verify `Space` triggers Kick, `Shift` opens Hi-Hat, releasing closes/chokes ringing open Hi-Hat, and Auto Kick is excluded from Ghost Drummer scoring.
- [ ] **Privacy check:** Confirm Event Replays record numeric hit events only (`localStorage`) with zero stored video frames, and `Delete Replays` clears them completely.
