# Security & Privacy Policy

## Local-First Architecture

Airchestra (AirStrings) runs entirely inside the user's browser:
- **No backend servers or databases**
- **No authentication or telemetry tracking**
- **No webcam frame uploads** — computer vision executes locally via Web Workers and MediaPipe WASM
- **No microphone audio uploads or recording by default** — Surface Mode and Riyaz Sing Along analyze audio transiently in memory inside local Web Audio / `AudioWorklet` nodes

## Reporting a Vulnerability

If you discover a security or privacy issue, please open a private security advisory on GitHub rather than posting exploit details publicly.
