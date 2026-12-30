import { DEFAULT_PINCH_CONFIG, type PinchConfig } from '@/engines/gesture/PinchDetector';

export interface CalibrationResult {
  success: boolean;
  activationRatio: number;
  releaseRatio: number;
  openMedian: number;
  closedMedian: number;
  reason?: string;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1]! + sorted[mid]!) * 0.5 : sorted[mid]!;
}

/**
 * Computes personalized scale-invariant pinch thresholds from locally collected
 * open-hand and pinched-hand ratio samples. Never stores raw landmarks.
 */
export class GestureCalibration {
  private openSamples: number[] = [];
  private closedSamples: number[] = [];

  recordOpen(ratio: number): void {
    if (Number.isFinite(ratio) && ratio > 0.25 && ratio < 2.2) {
      this.openSamples.push(ratio);
    }
  }

  recordClosed(ratio: number): void {
    if (Number.isFinite(ratio) && ratio >= 0.01 && ratio < 0.75) {
      this.closedSamples.push(ratio);
    }
  }

  getCounts(): { open: number; closed: number } {
    return { open: this.openSamples.length, closed: this.closedSamples.length };
  }

  finalize(): CalibrationResult {
    if (this.openSamples.length < 5 || this.closedSamples.length < 5) {
      return {
        success: false,
        activationRatio: DEFAULT_PINCH_CONFIG.activationRatio,
        releaseRatio: DEFAULT_PINCH_CONFIG.releaseRatio,
        openMedian: 0,
        closedMedian: 0,
        reason: 'Not enough stable samples collected. Using default thresholds.',
      };
    }

    const openMed = median(this.openSamples);
    const closedMed = median(this.closedSamples);
    const separation = openMed - closedMed;

    if (separation < 0.18) {
      return {
        success: false,
        activationRatio: DEFAULT_PINCH_CONFIG.activationRatio,
        releaseRatio: DEFAULT_PINCH_CONFIG.releaseRatio,
        openMedian: openMed,
        closedMedian: closedMed,
        reason: 'Open and pinched hand ratios were too close. Try again with a clearer pinch.',
      };
    }

    const activationRatio = Math.max(0.14, Math.min(0.45, closedMed + separation * 0.28));
    const releaseRatio = Math.max(
      activationRatio + 0.08,
      Math.min(0.75, closedMed + separation * 0.62),
    );

    return {
      success: true,
      activationRatio: Number(activationRatio.toFixed(3)),
      releaseRatio: Number(releaseRatio.toFixed(3)),
      openMedian: Number(openMed.toFixed(3)),
      closedMedian: Number(closedMed.toFixed(3)),
    };
  }

  static toPinchConfig(result: CalibrationResult): Partial<PinchConfig> {
    return {
      activationRatio: result.activationRatio,
      releaseRatio: result.releaseRatio,
    };
  }

  reset(): void {
    this.openSamples = [];
    this.closedSamples = [];
  }
}
