/**
 * Local real-time AudioWorklet transient onset detector for AirDrums Surface Mode.
 * Zero allocations inside process(). Never stores or uploads microphone audio.
 */

class OnsetProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.noiseFloor = 0.008;
    this.longAvg = 0.012;
    this.prevRms = 0;
    this.lastOnsetMs = -10000;
    this.minRms = 0.025;
    this.ratioThreshold = 3.2;
    this.refractoryMs = 65;

    this.port.onmessage = (ev) => {
      const msg = ev.data || {};
      if (typeof msg.minRms === 'number') this.minRms = msg.minRms;
      if (typeof msg.ratioThreshold === 'number') this.ratioThreshold = msg.ratioThreshold;
      if (typeof msg.refractoryMs === 'number') this.refractoryMs = msg.refractoryMs;
    };
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0]) return true;
    const ch = input[0];
    const n = ch.length;
    if (n === 0) return true;

    let sumSq = 0;
    let peak = 0;
    for (let i = 0; i < n; i++) {
      const s = ch[i];
      const abs = s < 0 ? -s : s;
      sumSq += s * s;
      if (abs > peak) peak = abs;
    }
    const rms = Math.sqrt(sumSq / n);
    const derivative = rms - this.prevRms;
    this.prevRms = rms;

    if (rms < this.noiseFloor) {
      this.noiseFloor = this.noiseFloor * 0.85 + rms * 0.15;
    } else if (rms < this.noiseFloor * 2.5) {
      this.noiseFloor = this.noiseFloor * 0.992 + rms * 0.008;
    }
    const baseFloor = Math.max(this.noiseFloor, 0.004);
    const ratio = rms / Math.max(this.longAvg, baseFloor);
    const crest = rms > 1e-6 ? peak / rms : 0;
    this.longAvg = this.longAvg * 0.96 + rms * 0.04;

    const nowMs = currentTime * 1000;
    if (
      nowMs - this.lastOnsetMs >= this.refractoryMs &&
      rms >= this.minRms &&
      ratio >= this.ratioThreshold &&
      derivative > this.minRms * 0.4 &&
      crest >= 1.7
    ) {
      this.lastOnsetMs = nowMs;
      this.port.postMessage({
        type: 'onset',
        rms,
        peak,
        ratio,
        crest,
        audioTimeMs: nowMs,
      });
    }
    return true;
  }
}

registerProcessor('airdrums-onset-processor', OnsetProcessor);
