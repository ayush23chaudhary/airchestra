/**
 * Band-limited free-reed Harmonium AudioWorkletProcessor.
 *
 * Features:
 * - Additive harmonic synthesis strictly band-limited below Nyquist (zero aliasing).
 * - Independent Bass (-12st), Male (0st), and Female (+12st) reed banks per voice
 *   with subtle natural micro-detuning and distinct tonal balance.
 * - 4 dedicated Drone voices (Sa, Pa, Ma, Ni) responding smoothly to reservoir pressure.
 * - Pressure-sensitive amplitude AND harmonic brightness bloom while notes are held.
 * - Subtle procedural airflow whisper scaled by pressure and active reed flow.
 * - Gentle acoustic wooden-body low-pass filter + soft limiter.
 * - Zero heap allocations inside process().
 */
const MAX_KEY_VOICES = 14;
const DRONE_COUNT = 4;
const HARMONIC_COUNT = 10;
const BASE_HARMONIC_WEIGHTS = new Float32Array([
  1.0, 0.56, 0.42, 0.24, 0.19, 0.12, 0.085, 0.06, 0.042, 0.028,
]);

class HarmoniumReedProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.pressure = 0.0;
    this.targetPressure = 0.0;
    this.attackSec = 0.035;
    this.releaseSec = 0.085;
    this.referenceFreq = 440;
    this.registers = {
      bass: { enabled: true, volume: 0.72 },
      male: { enabled: true, volume: 0.92 },
      female: { enabled: false, volume: 0.55 },
    };
    this.couplerEnabled = false;
    this.couplerDirection = 'up';

    this.voices = [];
    for (let i = 0; i < MAX_KEY_VOICES; i++) {
      this.voices.push({
        active: false,
        held: false,
        note: 60,
        env: 0,
        phaseBass: 0,
        phaseMale: 0,
        phaseFemale: 0,
        phaseCoupler: 0,
      });
    }

    this.drones = [];
    const droneNames = ['Sa', 'Pa', 'Ma', 'Ni'];
    for (let i = 0; i < DRONE_COUNT; i++) {
      this.drones.push({
        name: droneNames[i],
        enabled: false,
        volume: 0.35,
        note: 48,
        env: 0,
        phase: 0,
      });
    }

    // Gentle wooden-body filter & airflow noise state
    this.lpState = 0;
    this.noiseSeed = 0x2f6e2b1;
    this.noiseLp = 0;
    this.lastReportedVoices = 0;

    this.port.onmessage = (event) => {
      const msg = event.data;
      if (!msg) return;
      switch (msg.type) {
        case 'note-on':
          this.handleNoteOn(Number(msg.note));
          break;
        case 'note-off':
          this.handleNoteOff(Number(msg.note));
          break;
        case 'pressure':
          this.targetPressure = Math.max(0, Math.min(1, Number(msg.value) || 0));
          break;
        case 'config':
          if (typeof msg.attackSec === 'number') this.attackSec = Math.max(0.008, Math.min(0.4, msg.attackSec));
          if (typeof msg.releaseSec === 'number') this.releaseSec = Math.max(0.015, Math.min(0.8, msg.releaseSec));
          if (typeof msg.referenceFreq === 'number') this.referenceFreq = Math.max(400, Math.min(480, msg.referenceFreq));
          if (typeof msg.couplerEnabled === 'boolean') this.couplerEnabled = msg.couplerEnabled;
          if (msg.couplerDirection === 'up' || msg.couplerDirection === 'down') {
            this.couplerDirection = msg.couplerDirection;
          }
          if (msg.registers) {
            for (const r of ['bass', 'male', 'female']) {
              if (msg.registers[r]) {
                this.registers[r].enabled = Boolean(msg.registers[r].enabled);
                this.registers[r].volume = Math.max(0, Math.min(1.4, Number(msg.registers[r].volume) || 0));
              }
            }
          }
          break;
        case 'drone': {
          const d = this.drones.find((x) => x.name === msg.name);
          if (d) {
            if (typeof msg.enabled === 'boolean') d.enabled = msg.enabled;
            if (typeof msg.volume === 'number') d.volume = Math.max(0, Math.min(1.2, msg.volume));
            if (typeof msg.note === 'number') d.note = msg.note;
          }
          break;
        }
        case 'panic':
          for (let i = 0; i < MAX_KEY_VOICES; i++) {
            this.voices[i].held = false;
          }
          for (let i = 0; i < DRONE_COUNT; i++) {
            this.drones[i].enabled = false;
          }
          break;
      }
    };
  }

  noteToFreq(midi) {
    return this.referenceFreq * Math.pow(2, (midi - 69) / 12);
  }

  nextNoise() {
    let x = this.noiseSeed | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.noiseSeed = x;
    return x / 2147483648.0;
  }

  handleNoteOn(note) {
    if (!Number.isFinite(note)) return;
    // Reuse existing voice for the same note if still fading.
    let target = null;
    for (let i = 0; i < MAX_KEY_VOICES; i++) {
      if (this.voices[i].note === note && this.voices[i].active) {
        target = this.voices[i];
        break;
      }
    }
    if (!target) {
      for (let i = 0; i < MAX_KEY_VOICES; i++) {
        if (!this.voices[i].active) {
          target = this.voices[i];
          break;
        }
      }
    }
    if (!target) {
      // Steal quietest voice.
      target = this.voices[0];
      for (let i = 1; i < MAX_KEY_VOICES; i++) {
        if (this.voices[i].env < target.env) target = this.voices[i];
      }
      target.env = 0;
      target.phaseBass = 0;
      target.phaseMale = 0;
      target.phaseFemale = 0;
      target.phaseCoupler = 0;
    }
    target.note = note;
    target.active = true;
    target.held = true;
  }

  handleNoteOff(note) {
    for (let i = 0; i < MAX_KEY_VOICES; i++) {
      if (this.voices[i].note === note && this.voices[i].held) {
        this.voices[i].held = false;
      }
    }
  }

  /** Band-limited free-reed waveform with pressure-sensitive harmonic tilt. */
  evalReed(phase, freqHz, brightness, warmth) {
    const nyquistLimit = sampleRate * 0.42;
    let sum = 0;
    for (let h = 1; h <= HARMONIC_COUNT; h++) {
      if (freqHz * h >= nyquistLimit) break;
      const base = BASE_HARMONIC_WEIGHTS[h - 1];
      // Higher pressure lifts upper partials (natural brass reed bloom).
      const tilt = h === 1 ? 1.0 : Math.pow(brightness, 0.35 + (h - 1) * 0.14);
      // Warmth gently attenuates higher partials on Bass register.
      const warm = h === 1 ? 1.0 : Math.pow(warmth, h - 1);
      sum += base * tilt * warm * Math.sin(phase * h);
    }
    return sum * 0.48;
  }

  process(_inputs, outputs) {
    const output = outputs[0];
    if (!output || output.length === 0) return true;
    const left = output[0];
    const right = output.length > 1 ? output[1] : null;
    const frameCount = left.length;
    const twoPi = 2 * Math.PI;
    const invSr = 1 / sampleRate;

    const attackStep = 1 / Math.max(1, this.attackSec * sampleRate);
    const releaseStep = 1 / Math.max(1, this.releaseSec * sampleRate);
    const pressCoeff = 1 - Math.exp(-1 / (0.018 * sampleRate));

    const bassOn = this.registers.bass.enabled;
    const maleOn = this.registers.male.enabled;
    const femaleOn = this.registers.female.enabled;
    const bassGain = bassOn ? this.registers.bass.volume : 0;
    const maleGain = maleOn ? this.registers.male.volume : 0;
    const femaleGain = femaleOn ? this.registers.female.volume : 0;
    const anyRegOn = bassOn || maleOn || femaleOn;

    left.fill(0);
    if (right) right.fill(0);

    let activeCount = 0;

    for (let i = 0; i < frameCount; i++) {
      this.pressure += (this.targetPressure - this.pressure) * pressCoeff;
      const p = this.pressure;
      const brightness = 0.28 + 0.72 * p;
      let sampleSum = 0;
      let soundActive = false;

      if (anyRegOn) {
        for (let v = 0; v < MAX_KEY_VOICES; v++) {
          const voice = this.voices[v];
          if (!voice.active) continue;

          if (voice.held) {
            voice.env = Math.min(1, voice.env + attackStep);
          } else {
            voice.env = Math.max(0, voice.env - releaseStep);
            if (voice.env <= 0.0001) {
              voice.env = 0;
              voice.active = false;
              continue;
            }
          }

          if (i === 0) activeCount += 1;
          const amp = voice.env * p;
          if (amp <= 0.0001) continue;
          soundActive = true;

          const baseFreq = this.noteToFreq(voice.note);
          let vOut = 0;

          if (bassOn) {
            const fBass = baseFreq * 0.5 * 0.9992; // subtle -1.4 cent richness
            vOut += this.evalReed(voice.phaseBass, fBass, brightness, 0.88) * bassGain * 0.85;
            voice.phaseBass += twoPi * fBass * invSr;
            if (voice.phaseBass > twoPi) voice.phaseBass -= twoPi;
          }
          if (maleOn) {
            const fMale = baseFreq * 1.0008; // subtle +1.4 cent reed warmth
            vOut += this.evalReed(voice.phaseMale, fMale, brightness, 0.96) * maleGain;
            voice.phaseMale += twoPi * fMale * invSr;
            if (voice.phaseMale > twoPi) voice.phaseMale -= twoPi;
          }
          if (femaleOn) {
            const fFem = baseFreq * 2.0 * 1.0014;
            vOut += this.evalReed(voice.phaseFemale, fFem, brightness, 1.0) * femaleGain * 0.62;
            voice.phaseFemale += twoPi * fFem * invSr;
            if (voice.phaseFemale > twoPi) voice.phaseFemale -= twoPi;
          }
          if (this.couplerEnabled) {
            const fCoup = this.couplerDirection === 'up' ? baseFreq * 2.0 : baseFreq * 0.5;
            vOut += this.evalReed(voice.phaseCoupler, fCoup, brightness, 0.93) * 0.42;
            voice.phaseCoupler += twoPi * fCoup * invSr;
            if (voice.phaseCoupler > twoPi) voice.phaseCoupler -= twoPi;
          }

          sampleSum += vOut * amp * 0.34;
        }
      }

      // Dedicated Drone voices (Sa, Pa, Ma, Ni)
      for (let d = 0; d < DRONE_COUNT; d++) {
        const drone = this.drones[d];
        if (drone.enabled) {
          drone.env = Math.min(1, drone.env + attackStep * 0.35);
        } else {
          drone.env = Math.max(0, drone.env - releaseStep * 0.4);
        }
        if (drone.env <= 0.0001) continue;
        const dAmp = drone.env * p * drone.volume * 0.36;
        if (dAmp <= 0.0001) continue;
        soundActive = true;
        const fDrone = this.noteToFreq(drone.note);
        sampleSum += this.evalReed(drone.phase, fDrone, 0.35 + 0.45 * p, 0.86) * dAmp;
        drone.phase += twoPi * fDrone * invSr;
        if (drone.phase > twoPi) drone.phase -= twoPi;
      }

      // Very subtle procedural airflow whisper only when pressure drives active reeds
      if (soundActive && p > 0.04) {
        const rawN = this.nextNoise();
        this.noiseLp += 0.08 * (rawN - this.noiseLp);
        sampleSum += this.noiseLp * p * 0.007;
      }

      // Gentle wooden-chamber low-pass filter (cutoff blooms subtly with pressure)
      const lpCutoff = 0.24 + 0.36 * p;
      this.lpState += lpCutoff * (sampleSum - this.lpState);

      const finalSample = Math.tanh(this.lpState * 0.95);
      left[i] = finalSample;
      if (right) right[i] = finalSample;
    }

    if (activeCount !== this.lastReportedVoices) {
      this.lastReportedVoices = activeCount;
      this.port.postMessage({ type: 'voices', active: activeCount });
    }

    return true;
  }
}

registerProcessor('harmonium-reed-processor', HarmoniumReedProcessor);
