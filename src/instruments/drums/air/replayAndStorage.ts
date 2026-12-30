/**
 * Local storage persistence for AirDrums marker colours, calibration parameters
 * (with automatic invalidation on camera geometry mismatch), custom drum layouts,
 * and recorded event-only musical replays (NO webcam video stored!).
 *
 * Uses globalThis guards so Vitest (tsconfig.node.json, ES2022) runs cleanly.
 */

import { DEFAULT_MARKER_PROFILES } from '@/instruments/drums/air/colorSegmentation';
import { createDrumLayoutPreset } from '@/instruments/drums/air/drumLayout';
import type {
  AirDrumsReplayRecord,
  DrumPad,
  MarkerColorProfile,
  RecordedDrumEvent,
  StickCalibrationParams,
} from '@/instruments/drums/air/types';

export const CALIBRATION_SCHEMA_VERSION = 1;

const MARKERS_KEY = 'airstrings:airdrums:markers:v1';
const CALIBRATION_KEY = 'airstrings:airdrums:calibration:v1';
const LAYOUT_KEY = 'airstrings:airdrums:layout:v1';
const REPLAYS_KEY = 'airstrings:airdrums:replays:v1';

function getStorage(): { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void } | null {
  const g = globalThis as {
    localStorage?: { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };
  };
  return g.localStorage ?? null;
}

export function loadMarkerProfiles(): Record<'left' | 'right', MarkerColorProfile> {
  const store = getStorage();
  try {
    const raw = store?.getItem(MARKERS_KEY);
    if (!raw) return { left: { ...DEFAULT_MARKER_PROFILES.left }, right: { ...DEFAULT_MARKER_PROFILES.right } };
    const parsed = JSON.parse(raw) as Partial<Record<'left' | 'right', MarkerColorProfile>>;
    return {
      left: parsed.left ?? { ...DEFAULT_MARKER_PROFILES.left },
      right: parsed.right ?? { ...DEFAULT_MARKER_PROFILES.right },
    };
  } catch {
    return { left: { ...DEFAULT_MARKER_PROFILES.left }, right: { ...DEFAULT_MARKER_PROFILES.right } };
  }
}

export function saveMarkerProfiles(profiles: Record<'left' | 'right', MarkerColorProfile>): void {
  try {
    getStorage()?.setItem(MARKERS_KEY, JSON.stringify(profiles));
  } catch {
    // ignore storage errors
  }
}

export function saveCalibration(params: StickCalibrationParams): void {
  try {
    getStorage()?.setItem(CALIBRATION_KEY, JSON.stringify(params));
  } catch {
    // ignore
  }
}

export function loadCalibration(): StickCalibrationParams | null {
  try {
    const raw = getStorage()?.getItem(CALIBRATION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StickCalibrationParams;
    return parsed?.schemaVersion === CALIBRATION_SCHEMA_VERSION ? parsed : null;
  } catch {
    return null;
  }
}

export function resetCalibration(): void {
  try {
    getStorage()?.removeItem(CALIBRATION_KEY);
  } catch {
    // ignore
  }
}

/**
 * Checks whether saved calibration remains compatible with the active camera geometry.
 * Invalidates if aspect ratio changes >15% or resolution changes by >2×.
 */
export function isCalibrationCompatible(
  cal: StickCalibrationParams,
  camWidth: number,
  camHeight: number,
): boolean {
  if (cal.cameraWidth <= 0 || cal.cameraHeight <= 0 || camWidth <= 0 || camHeight <= 0) {
    return true;
  }
  const calAspect = cal.cameraWidth / cal.cameraHeight;
  const curAspect = camWidth / camHeight;
  if (Math.abs(calAspect - curAspect) / calAspect > 0.15) return false;
  const scaleRatio = Math.max(cal.cameraWidth / camWidth, camWidth / cal.cameraWidth);
  return scaleRatio <= 2.2;
}

export function saveCustomDrumLayout(pads: readonly DrumPad[]): void {
  try {
    getStorage()?.setItem(LAYOUT_KEY, JSON.stringify(pads));
  } catch {
    // ignore
  }
}

export function loadCustomDrumLayout(): DrumPad[] {
  try {
    const raw = getStorage()?.getItem(LAYOUT_KEY);
    if (!raw) return createDrumLayoutPreset('acoustic');
    const parsed = JSON.parse(raw) as DrumPad[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : createDrumLayoutPreset('acoustic');
  } catch {
    return createDrumLayoutPreset('acoustic');
  }
}

export function loadReplays(): AirDrumsReplayRecord[] {
  try {
    const raw = getStorage()?.getItem(REPLAYS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as AirDrumsReplayRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveReplay(record: AirDrumsReplayRecord): void {
  const existing = loadReplays().filter((r) => r.id !== record.id);
  const next = [record, ...existing].slice(0, 12);
  try {
    getStorage()?.setItem(REPLAYS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

export function deleteAllReplays(): void {
  try {
    getStorage()?.removeItem(REPLAYS_KEY);
  } catch {
    // ignore
  }
}

export interface ReplayAnalytics {
  totalHits: number;
  leftStickHits: number;
  rightStickHits: number;
  hitsPerDrum: Record<string, number>;
  avgVelocity: number;
  timingDeviationMs: number | null;
  tempoStabilityBpm: number | null;
  trackingInterruptions: number;
}

export function computeReplayAnalytics(
  events: readonly RecordedDrumEvent[],
  trackingInterruptions = 0,
): ReplayAnalytics {
  const hitsPerDrum: Record<string, number> = {};
  let leftStickHits = 0;
  let rightStickHits = 0;
  let velSum = 0;
  const timings: number[] = [];

  for (const ev of events) {
    hitsPerDrum[ev.padId] = (hitsPerDrum[ev.padId] ?? 0) + 1;
    if (ev.stickId === 'left') leftStickHits += 1;
    else if (ev.stickId === 'right') rightStickHits += 1;
    velSum += ev.velocity;
    if (ev.timingErrorMs !== undefined && Number.isFinite(ev.timingErrorMs)) {
      timings.push(Math.abs(ev.timingErrorMs));
    }
  }

  let tempoStabilityBpm: number | null = null;
  if (events.length >= 4) {
    const iois: number[] = [];
    for (let i = 1; i < events.length; i++) {
      const dt = events[i]!.relativeMs - events[i - 1]!.relativeMs;
      if (dt > 120 && dt < 2000) iois.push(dt);
    }
    if (iois.length >= 2) {
      const avgIoi = iois.reduce((a, b) => a + b, 0) / iois.length;
      tempoStabilityBpm = Math.round(60000 / avgIoi);
    }
  }

  return {
    totalHits: events.length,
    leftStickHits,
    rightStickHits,
    hitsPerDrum,
    avgVelocity: events.length > 0 ? velSum / events.length : 0,
    timingDeviationMs:
      timings.length > 0
        ? Math.round(timings.reduce((a, b) => a + b, 0) / timings.length)
        : null,
    tempoStabilityBpm,
    trackingInterruptions,
  };
}
