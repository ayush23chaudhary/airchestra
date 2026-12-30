# Optional macOS Lid Angle Companion App

Standard web browsers do **not** expose continuous MacBook hinge angle measurements. This optional Swift/WKWebView companion app embeds the local AirStrings web app and exposes a narrowly scoped, read-only `window.__AIRSTRINGS_LID_BRIDGE__` backed by `IOKit.hid`.

## Security & Hardware Notice

- **Read-only HID access only.** Does not require root, SIP changes, Gatekeeper bypasses, or kernel extensions.
- **Not verified on all MacBook models.** Hardware availability varies across Intel and Apple Silicon models and macOS versions. Always use gentle display adjustments only; **Automatic bellows** is recommended for extended playing.
- Research reference: [samhenrigold/LidAngleSensor](https://github.com/samhenrigold/LidAngleSensor) (MIT). Re-implemented cleanly from published HID usage IDs (`VID 0x05AC`, `PID 0x8104`, `UsagePage 0x0020`, `Usage 0x008A`).

## Type-Check & Build (macOS with Swift / Xcode CLT)

```bash
# Type-check only (no binary emitted)
swiftc -typecheck native/macos/AirStringsLidCompanion.swift -framework Cocoa -framework WebKit -framework IOKit

# Build optional companion binary
swiftc native/macos/AirStringsLidCompanion.swift -o AirStringsLidCompanion -framework Cocoa -framework WebKit -framework IOKit
```

Run `pnpm dev` locally, then launch `./AirStringsLidCompanion`, switch to **Harmonium**, and explicitly choose **Physical Lid** bellows mode.
