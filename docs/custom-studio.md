# Custom Studio

Modes: **Create (`C`)**, **Play (`P`)**, **Edit (`E`)**.

- **Create Mode:** Two-hand pinch stretching (default camera tool), one-hand pinch drag, or mouse/touch drag. Uses `StringCreationController` (`IDLE → WAITING_FOR_SECOND_HAND → PREVIEW_ACTIVE → FIRST_ENDPOINT_RELEASED → COMMITTED / CANCELLED`). Suppresses accidental plucking.
- **Play Mode:** Independent two-hand index-fingertip playing sharing the continuous collision, `StrumScheduler`, and 20-voice Karplus-Strong engines.
- **Edit Mode:** Deterministic point-to-segment hit testing (endpoint priority over body), strict single-owner locking, whole-string translation preserving angle/length/pitch, compact properties inspector, deliberate deletion zone (hold `700 ms` + release), and bounded 50-entry transaction Undo/Redo (`Cmd/Ctrl+Z`, `Cmd/Ctrl+Shift+Z`).
