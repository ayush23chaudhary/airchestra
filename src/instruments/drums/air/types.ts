/**
 * Core domain types for AirDrums — Spatial Percussion Studio (Checkpoint 7).
 * Strictly DOM-free so Vitest (tsconfig.node.json, ES2022) and Web Workers share them cleanly.
 */

import type { DrumPieceId } from '@/instruments/drums/drumSpecs';
import type { Vector2 } from '@/types';

export type StickTrackingMode =
  | 'color-assisted'
  | 'markerless'
  | 'virtual-extension'
  | 'hands-only'
  | 'replay';

export type AirDrumsInputMode =
  | 'physical-sticks'
  | 'hands-only'
  | 'keyboard'
  | 'pointer';

export type AirDrumsExperienceMode = 'air' | 'surface' | 'precision';

export type ImpactFilterKind = 'raw' | 'alpha-beta' | 'one-euro' | 'kalman';

export type PerformancePreset =
  | 'compatibility'
  | 'balanced'
  | 'high-performance'
  | 'hd-640x360'
  | 'hd-640x480';

export type AirDrumsTheme = 'studio' | 'neon' | 'minimal' | 'focus';

export type VelocityCurveId = 'soft' | 'linear' | 'expressive' | 'strong';

export type DrumArticulation =
  | 'center'
  | 'edge'
  | 'rimshot'
  | 'bell'
  | 'bow'
  | 'closed'
  | 'open'
  | 'choked';

export interface TrajectorySample {
  x: number;
  y: number;
  timestamp: number;
}

export interface TrackedStick {
  id: 'left' | 'right' | string;
  timestamp: number;
  grip: Vector2 | null;
  /** Raw validated observation before filtering. */
  rawTip?: Vector2;
  /** Low-latency tip position (normalized viewport coords [0..1]) used for strike detection. */
  tip: Vector2;
  /** Visually smoothed tip position for rendering. */
  smoothedTip: Vector2;
  /** Short-horizon constant-velocity predicted tip (visual/preselection only by default). */
  predictedTip?: Vector2 | null;
  /** Confidence in prediction [0..1]. */
  predictionConfidence?: number;
  /** Bounded recent trajectory history for reversal detection & mic fusion. */
  trajectory?: readonly TrajectorySample[];
  /** Current stroke ownership state from strike engine (debug overlay). */
  strokeState?: StrikeState;
  direction: Vector2;
  length: number | null;
  velocity: Vector2;
  confidence: number;
  trackingMode: StickTrackingMode;
  /** True ONLY when directly measured from physical marker/object pixels (never virtual/extrapolated). */
  measured: boolean;
  occluded: boolean;
}

export interface StickTracker {
  readonly mode: StickTrackingMode;
  initialize(): Promise<void>;
  reset(): void;
  dispose(): void;
}

/** Customizable HSV marker color profile (Hue 0..360 wraparound, Sat/Val 0..1). */
export interface MarkerColorProfile {
  id: 'left' | 'right';
  label: string;
  hexPreview: string;
  hue: number;
  hueTolerance: number;
  satMin: number;
  satMax: number;
  valMin: number;
  valMax: number;
  expectedAreaNorm: number;
  qualityScore: number;
  calibrated: boolean;
}

export interface MarkerCalibrationReport {
  profile: MarkerColorProfile;
  backgroundSeparation: number;
  glareRatio: number;
  lowLight: boolean;
  tooSmall: boolean;
  backgroundConflict: boolean;
  warnings: string[];
  accepted: boolean;
}

export interface StrikeSurface {
  start: Vector2;
  end: Vector2;
}

export type DrumLayoutPresetId =
  | 'starter'
  | 'beginner'
  | 'compact'
  | 'acoustic'
  | 'rock'
  | 'jazz'
  | 'electronic'
  | 'custom';

export interface DrumPad {
  id: string;
  name: string;
  pieceId: DrumPieceId;
  articulation: DrumArticulation;
  center: Vector2;
  radiusX: number;
  radiusY: number;
  rotation: number;
  /** Unit normal pointing from which an intentional incoming strike approaches (e.g. {x:0,y:-1} for downward hits). */
  strikeNormal: Vector2;
  strikeSurface: StrikeSurface;
  /** Normalized vertical offset applied to strike surface relative to pad center (- = higher). */
  strikeDepthOffset?: number;
  /** Bounded vertical recovery band above/around strike surface for Motion Reversal Recovery. */
  recoveryDepth?: number;
  gain: number;
  enabled: boolean;
  color: string;
  /** Optional rim/bell inner ratio for location-based articulation. */
  innerZoneRatio: number;
}

export type StrikeState =
  | 'RESTING'
  | 'ARMED'
  | 'DOWNSWING'
  | 'IMPACT'
  | 'WAITING_FOR_REBOUND'
  | 'REARMED'
  | 'TRACKING_LOST';

export interface StrikeEvent {
  padId: string;
  pieceId: DrumPieceId;
  articulation: DrumArticulation;
  stickId: string;
  /** Interpolated historical crossing timestamp (ms). */
  crossingTimestampMs: number;
  /** Actual dispatch timestamp when sent to audio engine (ms). */
  dispatchedTimestampMs: number;
  /** Normalized impact coordinates inside viewport [0..1]. */
  impactPoint: Vector2;
  /** Pad-local horizontal offset [-1..1] for heatmap & articulation. */
  localX: number;
  /** Radial distance from pad center [0..1+]. */
  localRadius: number;
  /** Incoming perpendicular speed (aspect-corrected viewport units/s). */
  incomingSpeed: number;
  /** Mapped velocity 0..1 after calibration range & curve. */
  velocity: number;
  confidence: number;
  moveFractionT: number;
  trackingMode: StickTrackingMode;
  measured: boolean;
  strokeId?: number;
  detector?: 'crossing' | 'reversal-recovery' | 'predictive' | 'surface-fusion';
}

export interface StickCalibrationParams {
  schemaVersion: number;
  cameraWidth: number;
  cameraHeight: number;
  facingMode: string;
  minVelocity: number;
  strongVelocity: number;
  typicalStrokeDistance: number;
  reboundClearance: number;
  noiseLevel: number;
  restingLeft: Vector2 | null;
  restingRight: Vector2 | null;
  reachBounds: { xMin: number; xMax: number; yMin: number; yMax: number } | null;
  calibratedAt: string;
}

export type TrackingQualityStatus =
  | 'ready'
  | 'looking'
  | 'left-missing'
  | 'right-missing'
  | 'low-light'
  | 'background-conflict'
  | 'motion-blur'
  | 'degraded'
  | 'camera-unavailable'
  | 'idle';

export interface TrackingDiagnostics {
  status: TrackingQualityStatus;
  recommendation: string | null;
  trackingMode: StickTrackingMode;
  cameraFps: number;
  analysisFps: number;
  renderFps: number;
  analysisDurationMs: number;
  segmentationMs: number;
  filteringMs: number;
  strikeMs: number;
  dispatchMs: number;
  droppedFrames: number;
  leftConfidence: number;
  rightConfidence: number;
  leftMeasured: boolean;
  rightMeasured: boolean;
  analysisWidth: number;
  analysisHeight: number;
  workerActive: boolean;
}

export interface GhostBeatStep {
  beat: number;
  padId: string;
  pieceId: DrumPieceId;
  hand: 'left' | 'right' | 'kick' | 'both';
}

export interface GhostExercise {
  id: string;
  title: string;
  description: string;
  bpm: number;
  beatsPerBar: number;
  totalBeats: number;
  difficulty: 'beginner' | 'intermediate';
  steps: GhostBeatStep[];
}

export type GhostHitGrade = 'correct' | 'early' | 'late' | 'missed' | 'extra';

export interface RecordedDrumEvent {
  padId: string;
  pieceId: DrumPieceId;
  articulation: DrumArticulation;
  stickId: string;
  relativeMs: number;
  velocity: number;
  localX: number;
  localRadius: number;
  impactPoint: Vector2;
  timingErrorMs?: number;
  grade?: GhostHitGrade;
}

export interface RecordedTrajectorySample {
  relativeMs: number;
  stickId: string;
  tip: Vector2;
}

export interface AirDrumsReplayRecord {
  id: string;
  createdAt: string;
  label: string;
  exerciseId: string | null;
  bpm: number;
  durationMs: number;
  events: RecordedDrumEvent[];
  trajectories?: RecordedTrajectorySample[];
  trackingInterruptions: number;
}
