# Optional macOS Lid Angle Integration (`native/macos/`)

Standard browsers do **not** expose continuous MacBook hinge angles. AirStrings never fakes hinge angle using orientation or viewport APIs.

Optional companion app (`native/macos/AirStringsLidCompanion.swift`):
- Embeds the local AirStrings web app in `WKWebView`.
- Uses read-only `IOKit.hid` (`VID 0x05AC`, `PID 0x8104`, `UsagePage 0x0020`, `Usage 0x008A`) inspired by public MIT research (`samhenrigold/LidAngleSensor`).
- Requires **no** root, SIP changes, Gatekeeper bypasses, or kernel modifications.
- Exposes a narrowly scoped `window.__AIRSTRINGS_LID_BRIDGE__`.
- **Verification status:** Swift source type-checks cleanly under **Apple Swift 6.3.3 on macOS 27.0.1** (`swiftc -typecheck`). End-to-end physical hinge reading still requires running the companion binary directly on a compatible MacBook outside the sandbox.

Always use gentle display adjustments only; **Automatic bellows** is recommended for extended playing.
