import type { OneEuroFilterConfig, VisionThresholds, VisualPreferences } from '@/types';

export const PALETTE = {
  background: '#080A0F',
  surface: '#11151D',
  primaryText: '#F2F5FA',
  secondaryText: '#8C96A8',
  string: '#B9F4FF',
  activeString: '#5DE4FF',
  secondaryAccent: '#A78BFA',
} as const;

export const DEFAULT_ONE_EURO_CONFIG: OneEuroFilterConfig = {
  minCutoff: 1.4,
  beta: 0.08,
  dCutoff: 1.0,
};

export const DEFAULT_VISION_THRESHOLDS: VisionThresholds = {
  minHandDetectionConfidence: 0.55,
  minHandPresenceConfidence: 0.55,
  minTrackingConfidence: 0.5,
};

export const DEFAULT_INTERACTION_CONFIG = {
  /** Fallback rearm distance when a single string has no neighbors (normalized viewport units). */
  rearmDistance: 0.022,
  /** Fallback hysteresis deadband around a string when no neighbors exist. */
  hysteresisBand: 0.007,
  /** Proximity distance threshold for APPROACHING state. */
  approachDistance: 0.055,
  /** Secondary time guard (ms) to suppress ultra-fast sensor bounce. */
  minTimeGuardMs: 28,
  /** Aspect-corrected speed (normalized units / sec) mapping to max intensity. */
  maxReferenceSpeed: 3.4,
  /** Minimum speed (normalized units / sec) for subtle excitation. */
  minVelocity: 0.1,
  /** Tracking gap (ms) after which interaction state resets without emitting plucks. */
  maxTrackingGapMs: 220,
  /** Max single-frame camera jump treated as continuous motion. */
  maxJumpDistance: 0.65,
} as const;

export const DEFAULT_AUDIO_CONFIG = {
  maxVoices: 20,
  defaultSustain: 0.9968,
  /** Maximum extra scheduling window (ms) allowed when reconstructing historical multi-string strums. */
  maxStrumReconstructionWindowMs: 42,
  /** Minimum lookahead (ms) added to AudioContext.currentTime to avoid scheduling in the past. */
  schedulingLookaheadMs: 2.5,
} as const;

export const DEFAULT_VISUAL_PREFERENCES: VisualPreferences = {
  showTrail: true,
  showNoteLabels: true,
  mirrorCamera: true,
  cameraOpacity: 0.62,
  reducedMotion: false,
  graduatedLengths: true,
};

export const MODEL_ASSET_PATH = '/models/hand_landmarker.task';
export const WASM_BASE_PATH = '/wasm';
