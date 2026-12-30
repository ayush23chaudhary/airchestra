/**
 * Lightweight zero-allocation autocorrelation pitch detector for monophonic/dominant
 * audio signals from a Web Audio AnalyserNode time-domain buffer.
 */
export function detectPitchAutocorrelation(
  samples: Float32Array,
  sampleRate: number,
  options: { minFreqHz?: number; maxFreqHz?: number; rmsThreshold?: number } = {},
): { frequencyHz: number | null; rms: number } {
  const len = samples.length;
  if (len < 64 || !Number.isFinite(sampleRate) || sampleRate <= 0) {
    return { frequencyHz: null, rms: 0 };
  }

  const rmsThreshold = options.rmsThreshold ?? 0.008;
  const minFreq = options.minFreqHz ?? 65;
  const maxFreq = options.maxFreqHz ?? 1400;

  let sumSq = 0;
  for (let i = 0; i < len; i++) {
    const s = samples[i]!;
    sumSq += s * s;
  }
  const rms = Math.sqrt(sumSq / len);
  if (rms < rmsThreshold) {
    return { frequencyHz: null, rms };
  }

  const minLag = Math.max(2, Math.floor(sampleRate / maxFreq));
  const maxLag = Math.min(Math.floor(len * 0.5), Math.ceil(sampleRate / minFreq));
  if (maxLag <= minLag + 2) {
    return { frequencyHz: null, rms };
  }

  // Normalized autocorrelation via dot product divided by energy.
  let bestLag = -1;
  let bestCorr = 0;
  let prevCorr = 0;
  let foundDip = false;
  const windowSize = len - maxLag;

  for (let lag = minLag; lag <= maxLag; lag++) {
    let corr = 0;
    let energyA = 0;
    let energyB = 0;
    for (let i = 0; i < windowSize; i++) {
      const a = samples[i]!;
      const b = samples[i + lag]!;
      corr += a * b;
      energyA += a * a;
      energyB += b * b;
    }
    const denom = Math.sqrt(energyA * energyB);
    const normCorr = denom > 1e-9 ? corr / denom : 0;

    // Wait until correlation dips before searching for the first strong periodic peak
    // to avoid locking onto lag=0 or tiny sub-period ripples.
    if (!foundDip && normCorr < 0.35) {
      foundDip = true;
    }
    if (foundDip && normCorr > bestCorr) {
      bestCorr = normCorr;
      bestLag = lag;
    } else if (foundDip && bestCorr > 0.65 && normCorr < prevCorr) {
      // Lock onto the first strong fundamental peak rather than an octave-lower multiple.
      break;
    }
    prevCorr = normCorr;
  }

  if (bestLag <= minLag || bestLag >= maxLag || bestCorr < 0.5) {
    return { frequencyHz: null, rms };
  }

  // Parabolic interpolation around bestLag for sub-sample accuracy.
  const corrAt = (lag: number) => {
    let c = 0;
    let eA = 0;
    let eB = 0;
    for (let i = 0; i < windowSize; i++) {
      const a = samples[i]!;
      const b = samples[i + lag]!;
      c += a * b;
      eA += a * a;
      eB += b * b;
    }
    const d = Math.sqrt(eA * eB);
    return d > 1e-9 ? c / d : 0;
  };

  const cLeft = corrAt(bestLag - 1);
  const cMid = bestCorr;
  const cRight = corrAt(bestLag + 1);
  const denom = 2 * (cLeft - 2 * cMid + cRight);
  const shift = Math.abs(denom) > 1e-9 ? (cLeft - cRight) / denom : 0;
  const refinedLag = bestLag + Math.max(-0.5, Math.min(0.5, shift));

  const frequencyHz = sampleRate / refinedLag;
  if (!Number.isFinite(frequencyHz) || frequencyHz < minFreq || frequencyHz > maxFreq) {
    return { frequencyHz: null, rms };
  }
  return { frequencyHz, rms };
}
