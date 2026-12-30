export interface Vector2 {
  x: number;
  y: number;
}

export type InputSource = 'camera' | 'mouse' | 'touch' | 'replay';

export interface TrackingPoint {
  x: number;
  y: number;
  timestamp: number;
  source: InputSource;
  trackingId: string;
}

export interface HandLandmark {
  x: number;
  y: number;
  z: number;
}

export interface HandTrackingFrame {
  detected: boolean;
  /** Index fingertip (landmark 8) in normalized camera space [0..1] (unmirrored). */
  indexTip: Vector2 | null;
  /** All 21 landmarks retained for future gesture recognition. */
  landmarks: HandLandmark[] | null;
  handedness: string | null;
  /** All detected hands (up to 2) in unmirrored camera space. */
  hands?: Array<{
    landmarks: HandLandmark[];
    handedness: 'left' | 'right' | 'unknown';
    handednessConfidence: number;
  }>;
  timestamp: number;
  inferenceMs: number;
}

/**
 * Immutable domain definition of a single finite musical string.
 * Pitch is defined authoritatively by `midiNote`.
 */
export interface StringDefinition {
  id: string;
  start: Vector2;
  end: Vector2;
  midiNote: number;
  label: string;
  damping: number;
  gain: number;
  thickness: number;
  color: string;
  enabled: boolean;
  muted: boolean;
}

export interface PluckEvent {
  stringId: string;
  /** Historical estimated crossing timestamp in ms (monotonic, TrackingPoint domain). */
  timestamp: number;
  /** Authoritative MIDI note number. */
  midiNote: number;
  /** Readable note label (e.g. "C4"). */
  label: string;
  /** Fundamental frequency in Hz derived from MIDI note & reference tuning. */
  frequencyHz: number;
  /** Normalized expressive pluck velocity/intensity in [0..1]. */
  velocity: number;
  /** Per-string gain multiplier. */
  gain: number;
  /** Per-string damping coefficient. */
  damping: number;
  /** Normalized position along the string from start (0) to end (1). */
  position: number;
  /** Movement fraction t along P0 -> P1 in [0..1] used for ordering multi-string sweeps. */
  moveFractionT: number;
  /** Crossing direction relative to the string unit normal (+1 or -1). */
  direction: -1 | 1;
  /** Input source that triggered the pluck. */
  source: InputSource;
  /** Tracking ID of the input pointer/hand that triggered the pluck. */
  trackingId: string;
  /** Scheduled playback delay applied by the temporal strum scheduler (ms, populated by audio). */
  scheduledDelayMs?: number;
}

export interface SegmentIntersection {
  /** Movement fraction t along P0 -> P1 in [0..1]. */
  moveT: number;
  /** String fraction u along S0 -> S1 in [0..1]. */
  stringU: number;
  /** Intersection point in normalized viewport coordinates. */
  point: Vector2;
  /** Crossing direction (+1 or -1) based on string unit normal. */
  direction: -1 | 1;
  /** Estimated crossing timestamp (ms). */
  timestamp: number;
  /** Aspect-corrected perpendicular speed (normalized viewport units / sec). */
  perpendicularSpeed: number;
  /** Normalized nonlinear pluck intensity in [0..1]. */
  intensity: number;
}

export type StringRearmState =
  | 'READY'
  | 'APPROACHING'
  | 'TRIGGERED'
  | 'WAITING_FOR_CLEARANCE'
  | 'REARMED';

export interface StringInteractionStatus {
  stringId: string;
  rearmState: StringRearmState;
  lastSide: -1 | 0 | 1;
  distanceToString: number;
  signedDistance: number;
  lastPluckTimestamp: number;
}

export interface InteractionDiagnostics {
  checksPerSample: number;
  validIntersections: number;
  suppressedDuplicates: number;
  totalPlucks: number;
  lastStrumStringCount: number;
  lastStrumDirection: -1 | 0 | 1;
  lastStrumDurationMs: number;
  nearestStringId: string | null;
  nearestDistance: number;
  nearestRearmState: StringRearmState;
}

export type CameraStatus =
  | 'idle'
  | 'requesting'
  | 'active'
  | 'denied'
  | 'unavailable'
  | 'in-use'
  | 'error';

export type VisionStatus = 'idle' | 'loading' | 'ready' | 'tracking' | 'no-hand' | 'error';

export type VisionExecutionMode = 'worker-gpu' | 'worker-cpu' | 'main-gpu' | 'main-cpu' | 'none';

export type AudioStatus = 'idle' | 'initializing' | 'ready' | 'suspended' | 'error';

export type AudioEngineMode = 'worklet-karplus-strong' | 'buffer-fallback' | 'none';

export type AudioRuntimeState = 'suspended' | 'running' | 'closed' | 'interrupted' | 'uninitialized';

export interface CameraInfo {
  width: number;
  height: number;
  frameRate: number;
  facingMode: string;
  label: string;
}

export interface OneEuroFilterConfig {
  minCutoff: number;
  beta: number;
  dCutoff: number;
}

export interface VisionThresholds {
  minHandDetectionConfidence: number;
  minHandPresenceConfidence: number;
  minTrackingConfidence: number;
}

export type StudioMode = 'create' | 'play' | 'edit';

export interface HandGestureDiagSummary {
  handId: string;
  handedness: 'left' | 'right' | 'unknown';
  handednessConfidence: number;
  pinchState: string;
  rawPinchRatio: number;
  filteredPinchRatio: number;
}

export interface DiagnosticsSnapshot {
  activeInstrument: string;
  stringCount: number;
  renderFps: number;
  cameraFps: number;
  inferenceFps: number;
  inferenceDurationMs: number;
  droppedFrames: number;
  inputSource: InputSource;
  trackingStatus: string;
  rawPoint: Vector2 | null;
  filteredPoint: Vector2 | null;
  velocityNormPerSec: number;
  stringRearmState: StringRearmState;
  stringDistance: number;
  pluckCount: number;
  collisionChecksPerSample: number;
  validIntersections: number;
  suppressedDuplicates: number;
  lastStrumStringCount: number;
  lastStrumDirection: -1 | 0 | 1;
  lastStrumDurationMs: number;
  activeAudioVoices: number;
  maxAudioVoices: number;
  scheduledAudioEvents: number;
  audioSchedulingDelayMs: number;
  audioState: AudioRuntimeState;
  audioMode: AudioEngineMode;
  audioSampleRate: number | null;
  audioBaseLatencyMs: number | null;
  audioOutputLatencyMs: number | null;
  physicsDurationMs: number;
  physicsDurationMedianMs: number;
  physicsDurationP95Ms: number;
  renderDurationMs: number;
  renderDurationMedianMs: number;
  renderDurationP95Ms: number;
  activeVibrations: number;
  visionMode: VisionExecutionMode;
  rendererBackend: string;
  cameraInfo: CameraInfo | null;
  // Checkpoint 3 studio & two-hand diagnostics
  studioMode: StudioMode;
  trackedHandsCount: number;
  trackedHands: HandGestureDiagSummary[];
  creationState: string;
  interactionOwner: string;
  selectedStringId: string | null;
  cancelCount: number;
  undoDepth: number;
  redoDepth: number;
}

export interface VisualPreferences {
  showTrail: boolean;
  showNoteLabels: boolean;
  mirrorCamera: boolean;
  cameraOpacity: number;
  reducedMotion: boolean;
  graduatedLengths: boolean;
}
