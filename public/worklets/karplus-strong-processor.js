/**
 * Polyphonic Karplus-Strong plucked-string AudioWorkletProcessor.
 *
 * Features:
 * - 20 independent voices with separate delay lines and filter states.
 * - Sample-accurate scheduled triggering (`delaySamples`) inside process() for natural strums.
 * - Quietest/oldest decaying voice stealing when full.
 * - Pluck-location timbre variation (comb filter + brightness curve near anchors).
 * - Smooth fade-out on panic/stop to prevent pops when switching instruments.
 * - DC blocker + soft limiter for clean 16-string sweeps.
 * - Zero heap allocations inside process().
 */
const MAX_VOICES = 20;
const MAX_DELAY_SAMPLES = 4096; // Supports down to ~12 Hz at 48 kHz

class KarplusStrongProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.voices = [];
    for (let i = 0; i < MAX_VOICES; i++) {
      this.voices.push({
        active: false,
        pendingDelaySamples: 0,
        buffer: new Float32Array(MAX_DELAY_SAMPLES),
        writeIndex: 0,
        periodSamples: 220,
        sustain: 0.9968,
        brightness: 0.5,
        gain: 1.0,
        prevSample: 0,
        dcX: 0,
        dcY: 0,
        energy: 0,
        ageSamples: 0,
        attackSamples: 0,
        maxLifeSamples: Math.floor(sampleRate * 6),
        stopping: false,
        stopEnv: 1.0,
      });
    }
    this.seed = 0x12345678;
    this.lastReportedActive = 0;

    this.port.onmessage = (event) => {
      const msg = event.data;
      if (!msg) return;
      if (msg.type === 'pluck') {
        this.triggerPluck(msg);
      } else if (msg.type === 'stop') {
        for (let i = 0; i < MAX_VOICES; i++) {
          const v = this.voices[i];
          if (v.active) {
            v.stopping = true;
          }
          v.pendingDelaySamples = 0;
        }
      }
    };
  }

  /** Fast deterministic PRNG (xorshift32) — zero allocations. */
  nextNoise() {
    let x = this.seed | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.seed = x;
    return x / 2147483648.0;
  }

  /**
   * Voice allocation strategy:
   * 1. Prefer any completely inactive voice.
   * 2. Otherwise steal the quietest decaying voice (favoring stopping voices).
   */
  selectVoice() {
    let candidate = this.voices[0];
    let lowestScore = Infinity;

    for (let i = 0; i < MAX_VOICES; i++) {
      const v = this.voices[i];
      if (!v.active && v.pendingDelaySamples <= 0) {
        return v;
      }
      // Prefer stopping voices, then lowest RMS energy weighted by age.
      const stoppingBonus = v.stopping ? 0.01 : 1.0;
      const ageFactor = 1 / (1 + v.ageSamples / sampleRate);
      const score = v.energy * stoppingBonus * ageFactor;
      if (score < lowestScore) {
        lowestScore = score;
        candidate = v;
      }
    }
    return candidate;
  }

  triggerPluck(msg) {
    const freq = Math.max(30, Math.min(4200, Number(msg.frequencyHz) || 220));
    const velocity = Math.max(0.05, Math.min(1.0, Number(msg.velocity) || 0.7));
    const position = Math.max(0.04, Math.min(0.96, Number(msg.position) || 0.5));
    const sustain = Math.max(0.955, Math.min(0.9992, Number(msg.sustain) || 0.9968));
    const gain = Math.max(0, Math.min(1.5, Number(msg.gain) || 1.0));
    const delaySamples = Math.max(0, Math.min(Math.floor(sampleRate * 0.25), Math.floor(Number(msg.delaySamples) || 0)));

    // Compensate ~0.5 sample phase delay of weighted averaging loop filter.
    const periodSamples = Math.max(8, Math.min(MAX_DELAY_SAMPLES - 4, sampleRate / freq - 0.5));
    const intPeriod = Math.floor(periodSamples);

    const voice = this.selectVoice();
    voice.active = true;
    voice.pendingDelaySamples = delaySamples;
    voice.stopping = false;
    voice.stopEnv = 1.0;
    voice.periodSamples = periodSamples;
    voice.sustain = sustain;
    voice.gain = gain;

    // Expressive timbre: plucking near either anchor (0 or 1) sounds brighter than center (0.5).
    const edgeProximity = Math.abs(position - 0.5) * 2; // 0 at center, 1 at anchor
    voice.brightness = Math.min(0.92, 0.24 + 0.44 * velocity + 0.2 * edgeProximity);

    voice.prevSample = 0;
    voice.dcX = 0;
    voice.dcY = 0;
    voice.energy = velocity * velocity;
    voice.ageSamples = 0;
    voice.attackSamples = Math.max(12, Math.floor(sampleRate * 0.002));
    voice.maxLifeSamples = Math.floor(sampleRate * 6.5);

    const buf = voice.buffer;
    buf.fill(0);

    // Shaped noise excitation burst.
    const pickOffset = Math.max(1, Math.min(intPeriod - 1, Math.floor(intPeriod * position)));
    let prevNoise = 0;
    const excLp = Math.min(0.95, 0.2 + 0.58 * velocity + 0.18 * edgeProximity);

    for (let i = 0; i < intPeriod; i++) {
      const raw = this.nextNoise();
      const shaped = prevNoise + excLp * (raw - prevNoise);
      prevNoise = shaped;
      const win = Math.sin((Math.PI * i) / intPeriod);
      buf[i] = shaped * (0.65 + 0.35 * win) * velocity * 0.58 * gain;
    }

    // Pluck-position comb filter.
    for (let i = intPeriod - 1; i >= pickOffset; i--) {
      buf[i] = buf[i] - 0.42 * buf[i - pickOffset];
    }

    // Start writing immediately after the excitation burst so readPos = writeIndex - period
    // reads indices [0 .. intPeriod - 1] on the very first active sample.
    voice.writeIndex = intPeriod;
  }

  process(_inputs, outputs) {
    const output = outputs[0];
    if (!output || output.length === 0) return true;
    const left = output[0];
    const right = output.length > 1 ? output[1] : null;
    const frameCount = left.length;

    left.fill(0);
    if (right) right.fill(0);

    let activeCount = 0;
    const stopStep = 1 / Math.max(1, Math.floor(sampleRate * 0.01));

    for (let v = 0; v < MAX_VOICES; v++) {
      const voice = this.voices[v];
      if (!voice.active) continue;
      activeCount += 1;

      const buf = voice.buffer;
      const period = voice.periodSamples;
      const sustain = voice.sustain;
      const b = voice.brightness;
      const oneMinusB = 1 - b;
      let writeIdx = voice.writeIndex;
      let prevSample = voice.prevSample;
      let dcX = voice.dcX;
      let dcY = voice.dcY;
      let age = voice.ageSamples;
      let pending = voice.pendingDelaySamples;
      let stopEnv = voice.stopEnv;
      let energy = 0;

      for (let i = 0; i < frameCount; i++) {
        if (pending > 0) {
          pending -= 1;
          continue;
        }

        // Fractional linear interpolation delay read.
        let readPos = writeIdx - period;
        if (readPos < 0) readPos += MAX_DELAY_SAMPLES;
        const idx0 = Math.floor(readPos);
        const frac = readPos - idx0;
        const idx1 = idx0 + 1 < MAX_DELAY_SAMPLES ? idx0 + 1 : 0;

        const delayed = buf[idx0] + (buf[idx1] - buf[idx0]) * frac;

        // Weighted two-point averaging damping filter.
        const filtered = (b * delayed + oneMinusB * prevSample) * sustain;
        prevSample = delayed;

        buf[writeIdx] = filtered;
        writeIdx += 1;
        if (writeIdx >= MAX_DELAY_SAMPLES) writeIdx = 0;

        // DC blocker (R = 0.995).
        const out = filtered - dcX + 0.995 * dcY;
        dcX = filtered;
        dcY = out;

        let env = 1.0;
        if (age < voice.attackSamples) {
          env = age / voice.attackSamples;
        }
        age += 1;

        if (voice.stopping) {
          stopEnv -= stopStep;
          if (stopEnv <= 0) {
            stopEnv = 0;
            voice.active = false;
            break;
          }
          env *= stopEnv;
        }

        const sample = out * env;
        left[i] += sample;
        if (right) right[i] += sample;
        energy += sample * sample;
      }

      voice.writeIndex = writeIdx;
      voice.prevSample = prevSample;
      voice.dcX = dcX;
      voice.dcY = dcY;
      voice.ageSamples = age;
      voice.pendingDelaySamples = pending;
      voice.stopEnv = stopEnv;
      voice.energy = energy / frameCount;

      if (
        voice.active &&
        !voice.stopping &&
        pending === 0 &&
        (age > voice.maxLifeSamples || (age > sampleRate * 0.18 && voice.energy < 1e-8))
      ) {
        voice.active = false;
      }
    }

    // Soft limiter protects polyphonic peaks across 16-string sweeps.
    for (let i = 0; i < frameCount; i++) {
      left[i] = Math.tanh(left[i] * 0.85);
      if (right) right[i] = left[i];
    }

    if (activeCount !== this.lastReportedActive) {
      this.lastReportedActive = activeCount;
      this.port.postMessage({ type: 'voices', active: activeCount });
    }

    return true;
  }
}

registerProcessor('karplus-strong-processor', KarplusStrongProcessor);
