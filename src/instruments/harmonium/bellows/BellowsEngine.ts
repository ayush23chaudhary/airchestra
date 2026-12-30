import type {
  BellowsMode,
  BellowsState,
  SpaceBellowsBehavior,
} from '@/instruments/harmonium/types';
import { clamp } from '@/utils/math';

export interface BellowsConsumptionInput {
  activeNoteCount: number;
  enabledRegisterCount: number;
  activeDroneCount: number;
  couplerEnabled: boolean;
}

/**
 * Physically inspired air reservoir and bellows simulation.
 *
 * Simplified differential model:
 *   dA/dt = pumpInflow - leakage - totalActiveReedConsumption
 *
 * Where:
 * - A in [0..1] is the normalized reservoir air volume.
 * - `pressure` is derived via a smooth nonlinear curve so 0 air = silence,
 *   low air = soft gentle reed excitation, and high air = full bright tone.
 * - Note: This is a musical real-time approximation, not computational fluid dynamics.
 */
export class BellowsEngine {
  private mode: BellowsMode = 'automatic';
  private targetPressure = 0.76;
  private sensitivity = 1.0;
  private spaceBehavior: SpaceBellowsBehavior = 'stroke';

  private airAmount = 0.72;
  private pressure = 0.74;
  private pumpInput = 0;
  private consumptionRate = 0;
  private compression = 0.25;
  private direction: -1 | 0 | 1 = 0;

  // Stroke state for Spacebar manual bellows
  private strokeRemaining = 0;
  private spaceHeld = false;
  private manualPulse = 0;
  private driftPhase = 0;

  // Tunable constants
  private readonly leakageRate = 0.055; // Idle natural air leak per sec
  private readonly baseNoteConsumption = 0.052;
  private readonly droneConsumption = 0.048;

  getState(): BellowsState {
    return {
      airAmount: this.airAmount,
      pressure: this.pressure,
      pumpInput: this.pumpInput,
      consumptionRate: this.consumptionRate,
      compression: this.compression,
      direction: this.direction,
    };
  }

  getMode(): BellowsMode {
    return this.mode;
  }

  /** Switching modes preserves current reservoir state (click-free transition). */
  setMode(mode: BellowsMode): void {
    this.mode = mode;
    this.strokeRemaining = 0;
    this.spaceHeld = false;
    this.manualPulse = 0;
    this.direction = 0;
  }

  setTargetPressure(value: number): void {
    this.targetPressure = clamp(value, 0.2, 1.0);
  }

  setSensitivity(value: number): void {
    this.sensitivity = clamp(value, 0.3, 2.5);
  }

  setSpaceBehavior(behavior: SpaceBellowsBehavior): void {
    this.spaceBehavior = behavior;
  }

  /** Triggers one bounded Spacebar compression stroke (holding never grants infinite air in stroke mode). */
  triggerSpaceDown(isRepeat = false): void {
    this.spaceHeld = true;
    if (this.spaceBehavior === 'stroke' && !isRepeat) {
      this.strokeRemaining = 0.58 * this.sensitivity;
      this.direction = 1;
    }
  }

  triggerSpaceUp(): void {
    this.spaceHeld = false;
    this.direction = -1;
  }

  /** Feeds bounded pump airflow from mouse/touch bellows drag or validated lid movement delta. */
  addPumpImpulse(amount: number, direction: -1 | 0 | 1 = 1): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    const bounded = Math.min(amount * this.sensitivity, 1.1);
    this.manualPulse = Math.min(1.35, this.manualPulse + bounded);
    this.direction = direction;
  }

  setCompressionVisual(norm: number): void {
    this.compression = clamp(norm, 0, 1);
  }

  /** Forces empty reservoir (useful in tests & panic drain). */
  setAirAmount(value: number): void {
    this.airAmount = clamp(value, 0, 1);
    this.pressure = this.computePressureFromAir(this.airAmount);
  }

  private computePressureFromAir(air: number): number {
    if (air <= 0.002) return 0;
    return clamp(Math.pow(air, 0.78), 0, 1);
  }

  /**
   * Advances simulation using elapsed time `dtSec` (clamped safely against tab backgrounding).
   */
  step(dtSec: number, consumption: BellowsConsumptionInput): BellowsState {
    if (!Number.isFinite(dtSec) || dtSec <= 0) {
      return this.getState();
    }
    const safeDt = Math.min(dtSec, 0.1);

    const regFactor =
      consumption.enabledRegisterCount <= 0
        ? 0
        : 0.55 + consumption.enabledRegisterCount * 0.25;
    const couplerFactor = consumption.couplerEnabled ? 1.32 : 1.0;

    const reedConsumption =
      consumption.activeNoteCount * this.baseNoteConsumption * regFactor * couplerFactor;
    const droneConsumption = consumption.activeDroneCount * this.droneConsumption;
    const totalFlow = reedConsumption + droneConsumption;
    this.consumptionRate = totalFlow;

    let inflow = 0;

    if (this.mode === 'automatic') {
      this.driftPhase += safeDt * 0.85;
      // Subtle organic variation (±1.8%) — never rhythmic pulsing.
      const naturalTarget = clamp(
        this.targetPressure + Math.sin(this.driftPhase) * 0.014 + Math.sin(this.driftPhase * 2.13) * 0.006,
        0.15,
        1.0,
      );
      const error = naturalTarget - this.airAmount;
      // Smooth proportional replenishment compensating for active chord load.
      const feedForward = this.leakageRate + totalFlow * 0.92;
      inflow = Math.max(0, feedForward + error * 3.8);
      this.compression = clamp(0.45 + Math.sin(this.driftPhase * 0.6) * 0.12 + error * 0.25, 0.15, 0.85);
      this.direction = inflow > this.leakageRate + 0.02 ? 1 : -1;
    } else if (this.mode === 'keyboard') {
      if (this.spaceBehavior === 'continuous' && this.spaceHeld) {
        inflow = 0.95 * this.sensitivity;
        this.compression = clamp(this.compression + safeDt * 1.1, 0, 1);
        this.direction = 1;
      } else if (this.strokeRemaining > 0) {
        const rate = Math.min(this.strokeRemaining, safeDt * 1.75);
        this.strokeRemaining = Math.max(0, this.strokeRemaining - rate);
        inflow = (rate / safeDt) * 0.68;
        this.compression = clamp(this.compression + safeDt * 1.8, 0, 1);
        this.direction = 1;
      } else {
        // Reopen gently when Space is released.
        this.compression = clamp(this.compression - safeDt * 1.2, 0.08, 1);
        this.direction = this.compression > 0.1 ? -1 : 0;
      }
    } else {
      // virtual (mouse/touch drag) or physical-lid mode
      if (this.manualPulse > 0) {
        const consume = Math.min(this.manualPulse, safeDt * 2.4);
        this.manualPulse = Math.max(0, this.manualPulse - consume);
        inflow = (consume / safeDt) * 0.62;
      } else {
        this.direction = 0;
      }
      if (this.mode === 'physical-lid') {
        this.compression = clamp(0.5 + (this.airAmount - 0.5) * 0.6, 0.1, 0.9);
      }
    }

    this.pumpInput = clamp(inflow, 0, 1.5);

    // Explicit Euler integration with strict bounds [0..1]
    const dA = (inflow - this.leakageRate - totalFlow) * safeDt;
    this.airAmount = clamp(this.airAmount + dA, 0, 1);

    // Smooth effective pressure response prevents audible clicks on sudden transitions.
    const rawPressure = this.computePressureFromAir(this.airAmount);
    const alpha = 1 - Math.exp(-safeDt * 26);
    this.pressure += (rawPressure - this.pressure) * alpha;
    if (this.airAmount === 0 && this.pressure < 0.004) {
      this.pressure = 0;
    }

    return this.getState();
  }

  reset(initialAir = 0.72): void {
    this.airAmount = clamp(initialAir, 0, 1);
    this.pressure = this.computePressureFromAir(this.airAmount);
    this.pumpInput = 0;
    this.consumptionRate = 0;
    this.strokeRemaining = 0;
    this.spaceHeld = false;
    this.manualPulse = 0;
    this.compression = 0.25;
    this.direction = 0;
  }
}
