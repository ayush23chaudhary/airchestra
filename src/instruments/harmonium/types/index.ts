export type BellowsMode = 'automatic' | 'keyboard' | 'virtual' | 'physical-lid';
export type NotationMode = 'sargam' | 'western' | 'both' | 'hidden';
export type AssistancePreset = 'beginner' | 'intermediate' | 'professional';
export type RegisterType = 'bass' | 'male' | 'female';
export type DroneName = 'Sa' | 'Pa' | 'Ma' | 'Ni';
export type SpaceBellowsBehavior = 'stroke' | 'continuous';
export type PracticeModeId =
  | 'free'
  | 'sargam-ascent'
  | 'sargam-descent'
  | 'note-id'
  | 'intervals'
  | 'coordination';

export interface RegisterSetting {
  enabled: boolean;
  volume: number;
}

export interface RegisterConfiguration {
  bass: RegisterSetting;
  male: RegisterSetting;
  female: RegisterSetting;
}

export interface DroneSetting {
  enabled: boolean;
  volume: number;
}

export interface DroneConfiguration {
  Sa: DroneSetting;
  Pa: DroneSetting;
  Ma: DroneSetting;
  Ni: DroneSetting;
}

/** Map of physical KeyboardEvent.code (e.g. "KeyA") to semitone offset relative to base C4 (60). */
export type HarmoniumKeyMap = Record<string, number>;

export interface HarmoniumConfiguration {
  schemaVersion: number;
  presetId: string;
  bellowsMode: BellowsMode;
  spaceBellowsBehavior: SpaceBellowsBehavior;
  tonicMidi: number; // Pitch class / tonic MIDI reference (default 60 = C4)
  transposeSemitones: number;
  octaveShift: number;
  referenceFrequency: number;
  masterVolume: number;
  muted: boolean;
  automaticPressure: number;
  bellowsSensitivity: number;
  attackTime: number;
  releaseTime: number;
  keyboardHintOpacity: number;
  notationMode: NotationMode;
  assistancePreset: AssistancePreset;
  showKeyboardHints: boolean;
  showActiveNote: boolean;
  showOctaveMarkings: boolean;
  couplerEnabled: boolean;
  couplerDirection: 'up' | 'down';
  reducedMotion: boolean;
  fullKeyboardRange: boolean;
  lidReverseDirection: boolean;
  lidSensitivity: number;
  lidNeutralAngle: number | null;
  registers: RegisterConfiguration;
  drones: DroneConfiguration;
  keyMap: HarmoniumKeyMap;
}

export interface MusicalKeyEvent {
  type: 'note-on' | 'note-off';
  note: number;
  sourceId: string;
  source: 'keyboard' | 'pointer' | 'touch';
  timestamp: number;
}

export interface BellowsState {
  /** Normalized reservoir air amount [0..1]. */
  airAmount: number;
  /** Effective smooth reed pressure [0..1]. */
  pressure: number;
  /** Instantaneous pump inflow [0..1]. */
  pumpInput: number;
  /** Simulated air consumption per second. */
  consumptionRate: number;
  /** Normalized visual bellows compression [0..1] (0 = open, 1 = compressed). */
  compression: number;
  /** Direction of stroke: -1 expanding, 0 idle, +1 compressing. */
  direction: -1 | 0 | 1;
}

export type LidAvailabilityStatus =
  | 'unsupported-platform'
  | 'native-unavailable'
  | 'sensor-unavailable'
  | 'permission-unavailable'
  | 'initializing'
  | 'ready'
  | 'interrupted'
  | 'error';

export interface LidAvailability {
  status: LidAvailabilityStatus;
  message: string;
  modelHint?: string;
}

export interface LidAngleSample {
  angleDegrees: number;
  timestamp: number;
  quality?: number;
  /** True only when injected by synthetic dev/test fixtures — never true for real hardware. */
  synthetic?: boolean;
}

export interface LidSensorProvider {
  getAvailability(): Promise<LidAvailability>;
  start(): Promise<void>;
  stop(): void;
  subscribe(callback: (sample: LidAngleSample) => void): () => void;
}

export interface HarmoniumDiagnostics {
  activeKeys: number[];
  activePointerSources: number;
  activeReedVoices: number;
  maxReedVoices: number;
  enabledRegisters: RegisterType[];
  activeDrones: DroneName[];
  bellowsMode: BellowsMode;
  airAmount: number;
  pressure: number;
  pumpInput: number;
  consumptionRate: number;
  audioSampleRate: number | null;
  audioState: string;
  audioOutputLatencyMs: number | null;
  renderFps: number;
  sensorStatus: LidAvailabilityStatus;
  lidAngleDegrees: number | null;
  lidUpdateHz: number;
  lidInterruptions: number;
  lidIsSynthetic: boolean;
  detectedFrequencyHz: number | null;
  heldPhysicalCodes: string[];
}

export interface HarmoniumPreset {
  id: string;
  name: string;
  description: string;
  builtIn: boolean;
  registers: RegisterConfiguration;
  couplerEnabled: boolean;
  attackTime: number;
  releaseTime: number;
  automaticPressure: number;
}
