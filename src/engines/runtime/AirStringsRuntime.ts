import { DEFAULT_VISUAL_PREFERENCES } from '@/config/defaults';
import { KarplusStrongAudioEngine } from '@/engines/audio/KarplusStrongAudioEngine';
import { CameraEngine } from '@/engines/camera/CameraEngine';
import {
  GestureCalibration,
  type CalibrationResult,
} from '@/engines/gesture/GestureCalibration';
import { GestureEngine, type GestureEvent } from '@/engines/gesture/GestureEngine';
import { StringInteractionEngine } from '@/engines/interaction/StringInteractionEngine';
import { StringPhysicsEngine } from '@/engines/physics/StringPhysicsEngine';
import {
  StringRenderer,
  type RenderedHandCursor,
} from '@/engines/rendering/StringRenderer';
import {
  HandIdentityTracker,
  type TrackedHand,
} from '@/engines/tracking/HandIdentityTracker';
import { TrackingStabilizer } from '@/engines/tracking/TrackingStabilizer';
import { VisionEngine } from '@/engines/vision/VisionEngine';
import { PointerInputManager } from '@/input/PointerInputManager';
import {
  createVirtualHarpInstrument,
  type InstrumentDefinition,
} from '@/instruments/InstrumentModel';
import { midiToFrequency } from '@/music/theory';
import {
  DEFAULT_TUNING_CONFIG,
  type TuningConfiguration,
} from '@/music/tuning';
import { HistoryManager } from '@/studio/HistoryManager';
import {
  StringCreationController,
  type CreationTool,
} from '@/studio/StringCreationController';
import { StringEditController } from '@/studio/StringEditController';
import type {
  AudioStatus,
  CameraInfo,
  CameraStatus,
  DiagnosticsSnapshot,
  HandTrackingFrame,
  InputSource,
  PluckEvent,
  StringDefinition,
  StudioMode,
  TrackingPoint,
  Vector2,
  VisionExecutionMode,
  VisionStatus,
  VisualPreferences,
} from '@/types';
import { cameraToViewport, displayToViewport } from '@/utils/coordinates';
import { RollingWindow } from '@/utils/math';

export interface RuntimeUIState {
  cameraStatus: CameraStatus;
  cameraError: string | null;
  cameraInfo: CameraInfo | null;
  visionStatus: VisionStatus;
  visionMode: VisionExecutionMode;
  visionError: string | null;
  audioStatus: AudioStatus;
  audioMode: string;
  inputMode: 'camera' | 'pointer';
  rendererBackend: string;
  stageWidthPx: number;
  studioActive: boolean;
  studioMode: StudioMode;
  creationTool: CreationTool;
  creationActive: boolean;
  selectedStringId: string | null;
  undoDepth: number;
  redoDepth: number;
  trackedHandsCount: number;
  statusHint: string | null;
}

export type StudioEvent =
  | { type: 'strings-changed'; strings: StringDefinition[]; dirty: boolean }
  | { type: 'selection-changed'; selectedId: string | null }
  | { type: 'mode-changed'; mode: StudioMode }
  | { type: 'hand-seen' }
  | { type: 'pinch-started' }
  | { type: 'string-created'; str: StringDefinition }
  | { type: 'string-deleted'; id: string }
  | { type: 'string-plucked'; event: PluckEvent };

/**
 * Headless real-time runtime orchestrator for Single String, Virtual Harp, and Custom Studio.
 * Keeps all high-frequency tracking, gesture, physics, and rendering state outside React.
 */
export class AirStringsRuntime {
  readonly camera = new CameraEngine();
  readonly vision = new VisionEngine();
  readonly audio = new KarplusStrongAudioEngine();
  readonly physics = new StringPhysicsEngine();
  readonly stabilizer = new TrackingStabilizer();
  readonly handTracker = new HandIdentityTracker();
  readonly gestureEngine = new GestureEngine();
  readonly calibration = new GestureCalibration();
  readonly interaction = new StringInteractionEngine();
  readonly renderer = new StringRenderer();
  readonly creation = new StringCreationController();
  readonly editor = new StringEditController();
  readonly history = new HistoryManager(50);
  readonly pointer: PointerInputManager;

  private instrument: InstrumentDefinition = createVirtualHarpInstrument();
  private customStrings: StringDefinition[] = [];
  private studioActive = false;
  private studioMode: StudioMode = 'create';
  private tuning: TuningConfiguration = { ...DEFAULT_TUNING_CONFIG };
  private visualPrefs: VisualPreferences = { ...DEFAULT_VISUAL_PREFERENCES };

  private stageElement: HTMLElement | null = null;
  private videoElement: HTMLVideoElement | null = null;
  private inputMode: 'camera' | 'pointer' = 'pointer';
  private stageWidthPx = 1280;
  private statusHint: string | null = null;

  private calibrationMode: 'idle' | 'open' | 'closed' = 'idle';
  private rafId: number | null = null;
  private lastRenderMs: number | null = null;
  private lastDiagPushMs = 0;

  private readonly renderFrameWindow = new RollingWindow(45);
  private readonly physicsDurationWindow = new RollingWindow(45);
  private readonly renderDurationWindow = new RollingWindow(45);

  private currentCursor: Vector2 | null = null;
  private lastRawPoint: Vector2 | null = null;
  private lastVelocity = 0;
  private lastInputSource: InputSource = 'mouse';
  private trackingStatus = 'idle';
  private lastCameraError: string | null = null;
  private lastTrackedHands: TrackedHand[] = [];
  private activePointerDragId: number | null = null;

  private readonly uiListeners = new Set<(state: RuntimeUIState) => void>();
  private readonly diagListeners = new Set<(snapshot: DiagnosticsSnapshot) => void>();
  private readonly pluckListeners = new Set<(event: PluckEvent) => void>();
  private readonly studioListeners = new Set<(event: StudioEvent) => void>();
  private unsubs: Array<() => void> = [];
  private disposed = false;

  constructor(initialInstrument?: InstrumentDefinition) {
    this.pointer = new PointerInputManager({
      onPoint: (point) => this.handlePointerPlayPoint(point),
      onLeave: () => this.handleTrackingLost(),
      onUserGesture: () => {
        void this.ensureAudioReady();
      },
    });

    this.setInstrument(initialInstrument ?? createVirtualHarpInstrument(), false);

    this.unsubs.push(
      this.camera.onStateChange((st) => {
        this.lastCameraError = st.error;
        this.emitUIState();
      }),
      this.vision.onStatusChange(() => this.emitUIState()),
      this.vision.onFrame((frame) => this.handleVisionFrame(frame)),
      this.gestureEngine.onEvent((ev) => this.handleGestureEvent(ev)),
    );
  }

  async mount(stageEl: HTMLElement, videoEl: HTMLVideoElement): Promise<void> {
    if (this.disposed) return;
    this.stageElement = stageEl;
    this.videoElement = videoEl;
    this.updateViewportMetrics();

    this.camera.attachVideoElement(videoEl);
    this.pointer.attach(stageEl);
    this.pointer.setEnabled(this.inputMode === 'pointer' && this.isPlayActive());

    // Studio pointer listeners for Create & Edit modes (mouse + touch fallback).
    stageEl.addEventListener('pointerdown', this.handleStudioPointerDown);
    stageEl.addEventListener('pointermove', this.handleStudioPointerMove);
    stageEl.addEventListener('pointerup', this.handleStudioPointerUp);
    stageEl.addEventListener('pointercancel', this.handleStudioPointerCancel);

    await this.renderer.initialize(stageEl);
    if (this.disposed) {
      this.renderer.dispose();
      return;
    }

    this.emitUIState();
    this.startLoop();

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', this.handleResize);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
  }

  private isPlayActive(): boolean {
    return !this.studioActive || this.studioMode === 'play';
  }

  onUIState(listener: (state: RuntimeUIState) => void): () => void {
    this.uiListeners.add(listener);
    listener(this.getUIState());
    return () => this.uiListeners.delete(listener);
  }

  onDiagnostics(listener: (snapshot: DiagnosticsSnapshot) => void): () => void {
    this.diagListeners.add(listener);
    listener(this.getDiagnosticsSnapshot());
    return () => this.diagListeners.delete(listener);
  }

  onPluck(listener: (event: PluckEvent) => void): () => void {
    this.pluckListeners.add(listener);
    return () => this.pluckListeners.delete(listener);
  }

  onStudioEvent(listener: (event: StudioEvent) => void): () => void {
    this.studioListeners.add(listener);
    return () => this.studioListeners.delete(listener);
  }

  private emitStudio(event: StudioEvent): void {
    for (const fn of this.studioListeners) {
      fn(event);
    }
  }

  getCustomStrings(): readonly StringDefinition[] {
    return this.customStrings;
  }

  getInstrument(): InstrumentDefinition {
    return this.instrument;
  }

  getTuning(): TuningConfiguration {
    return this.tuning;
  }

  getUIState(): RuntimeUIState {
    const vd = this.vision.getDiagnostics();
    return {
      cameraStatus: this.camera.getStatus(),
      cameraError: this.lastCameraError,
      cameraInfo: this.camera.getInfo(),
      visionStatus: vd.status,
      visionMode: vd.mode,
      visionError: vd.error,
      audioStatus: this.audio.getStatus(),
      audioMode: this.audio.getMode(),
      inputMode: this.inputMode,
      rendererBackend: this.renderer.getBackend(),
      stageWidthPx: this.stageWidthPx,
      studioActive: this.studioActive,
      studioMode: this.studioMode,
      creationTool: this.creation.getTool(),
      creationActive:
        this.creation.getState() === 'WAITING_FOR_SECOND_HAND' ||
        this.creation.getState() === 'PREVIEW_ACTIVE' ||
        this.creation.getState() === 'FIRST_ENDPOINT_RELEASED',
      selectedStringId: this.editor.getSelectedId(),
      undoDepth: this.history.undoDepth,
      redoDepth: this.history.redoDepth,
      trackedHandsCount: this.lastTrackedHands.length,
      statusHint: this.statusHint,
    };
  }

  private emitUIState(): void {
    const state = this.getUIState();
    for (const fn of this.uiListeners) {
      fn(state);
    }
  }

  async ensureAudioReady(): Promise<void> {
    if (this.audio.getStatus() === 'ready') return;
    await this.audio.initialize();
    this.emitUIState();
  }

  setStudioActive(active: boolean, initialStrings?: readonly StringDefinition[]): void {
    if (this.studioActive === active && !initialStrings) return;
    this.studioActive = active;
    this.creation.cancel();
    this.editor.cancel();
    this.interaction.notifyTrackingLost();
    this.stabilizer.reset();
    this.currentCursor = null;

    if (active) {
      if (initialStrings) {
        this.customStrings = initialStrings.map((s) => ({
          ...s,
          start: { ...s.start },
          end: { ...s.end },
        }));
      }
      this.syncCustomStringsToEngines();
      this.audio.prepareInstrumentSwitch();
      this.physics.reset();
    }

    this.pointer.setEnabled(this.inputMode === 'pointer' && this.isPlayActive());
    this.emitUIState();
  }

  setStudioMode(mode: StudioMode): void {
    if (this.studioMode === mode) return;
    this.creation.cancel();
    this.editor.cancel();
    this.activePointerDragId = null;
    this.interaction.notifyTrackingLost();
    this.stabilizer.reset();
    this.currentCursor = null;
    this.studioMode = mode;
    this.statusHint = null;
    this.pointer.setEnabled(this.inputMode === 'pointer' && this.isPlayActive());
    this.emitStudio({ type: 'mode-changed', mode });
    this.emitUIState();
  }

  setCreationTool(tool: CreationTool): void {
    this.creation.setTool(tool);
    this.emitUIState();
  }

  setTuning(tuning: TuningConfiguration): void {
    this.tuning = { ...tuning };
    this.creation.setTuning(this.tuning);
    this.editor.setTuning(this.tuning);
    this.interaction.setReferenceFrequency(this.tuning.referenceFrequencyHz);
  }

  loadCustomStrings(strings: readonly StringDefinition[], clearHistory = true): void {
    this.audio.prepareInstrumentSwitch();
    this.creation.cancel();
    this.editor.reset();
    this.customStrings = strings.map((s) => ({
      ...s,
      start: { ...s.start },
      end: { ...s.end },
    }));
    if (clearHistory) {
      this.history.clear();
    }
    this.syncCustomStringsToEngines();
    this.physics.reset();
    this.emitStudio({ type: 'strings-changed', strings: this.customStrings, dirty: false });
    this.emitUIState();
  }

  clearCustomStrings(): void {
    if (this.customStrings.length === 0) return;
    this.history.push({ strings: this.customStrings, selectedId: this.editor.getSelectedId() });
    this.customStrings = [];
    this.editor.setSelectedId(null);
    this.audio.silence();
    this.syncCustomStringsToEngines();
    this.physics.reset();
    this.emitStudio({ type: 'strings-changed', strings: this.customStrings, dirty: true });
    this.emitUIState();
  }

  deleteSelectedString(): void {
    const id = this.editor.getSelectedId();
    if (!id) return;
    this.deleteStringById(id);
  }

  deleteStringById(id: string): void {
    if (!this.customStrings.some((s) => s.id === id)) return;
    this.history.push({ strings: this.customStrings, selectedId: this.editor.getSelectedId() });
    this.customStrings = this.customStrings.filter((s) => s.id !== id);
    if (this.editor.getSelectedId() === id) {
      this.editor.setSelectedId(null);
      this.emitStudio({ type: 'selection-changed', selectedId: null });
    }
    this.audio.setStringMuted(id, true);
    this.syncCustomStringsToEngines();
    this.emitStudio({ type: 'string-deleted', id });
    this.emitStudio({ type: 'strings-changed', strings: this.customStrings, dirty: true });
    this.emitUIState();
  }

  duplicateSelectedString(): void {
    const id = this.editor.getSelectedId();
    if (!id) return;
    const target = this.customStrings.find((s) => s.id === id);
    if (!target || this.customStrings.length >= 24) return;
    this.history.push({ strings: this.customStrings, selectedId: id });
    const shift = 0.04;
    const clone: StringDefinition = {
      ...target,
      id: `custom-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)}`,
      start: {
        x: Math.min(0.96, target.start.x + shift),
        y: Math.min(0.96, target.start.y + shift * 0.5),
      },
      end: {
        x: Math.min(0.96, target.end.x + shift),
        y: Math.min(0.96, target.end.y + shift * 0.5),
      },
    };
    this.customStrings = [...this.customStrings, clone];
    this.editor.setSelectedId(clone.id);
    this.syncCustomStringsToEngines();
    this.emitStudio({ type: 'strings-changed', strings: this.customStrings, dirty: true });
    this.emitStudio({ type: 'selection-changed', selectedId: clone.id });
    this.emitUIState();
  }

  updateCustomString(
    id: string,
    patch: Partial<Omit<StringDefinition, 'id'>>,
    recordHistory = true,
  ): void {
    const idx = this.customStrings.findIndex((s) => s.id === id);
    if (idx === -1) return;
    if (recordHistory) {
      this.history.push({ strings: this.customStrings, selectedId: this.editor.getSelectedId() });
    }
    const existing = this.customStrings[idx]!;
    const updated: StringDefinition = {
      ...existing,
      ...patch,
      start: patch.start ? { ...patch.start } : existing.start,
      end: patch.end ? { ...patch.end } : existing.end,
    };
    const next = [...this.customStrings];
    next[idx] = updated;
    this.customStrings = next;
    this.audio.setStringMuted(updated.id, updated.muted);
    this.syncCustomStringsToEngines();
    this.emitStudio({ type: 'strings-changed', strings: this.customStrings, dirty: true });
    this.emitUIState();
  }

  undo(): void {
    if (!this.studioActive) return;
    const prev = this.history.undo({
      strings: this.customStrings,
      selectedId: this.editor.getSelectedId(),
    });
    if (!prev) return;
    this.creation.cancel();
    this.editor.cancel();
    this.customStrings = prev.strings;
    this.editor.setSelectedId(prev.selectedId);
    this.syncCustomStringsToEngines();
    this.emitStudio({ type: 'strings-changed', strings: this.customStrings, dirty: true });
    this.emitStudio({ type: 'selection-changed', selectedId: prev.selectedId });
    this.emitUIState();
  }

  redo(): void {
    if (!this.studioActive) return;
    const next = this.history.redo({
      strings: this.customStrings,
      selectedId: this.editor.getSelectedId(),
    });
    if (!next) return;
    this.creation.cancel();
    this.editor.cancel();
    this.customStrings = next.strings;
    this.editor.setSelectedId(next.selectedId);
    this.syncCustomStringsToEngines();
    this.emitStudio({ type: 'strings-changed', strings: this.customStrings, dirty: true });
    this.emitStudio({ type: 'selection-changed', selectedId: next.selectedId });
    this.emitUIState();
  }

  cancelActiveInteraction(): void {
    this.creation.cancel();
    this.editor.cancel();
    this.activePointerDragId = null;
    this.statusHint = null;
    this.emitUIState();
  }

  private syncCustomStringsToEngines(): void {
    this.interaction.replaceStrings(this.customStrings);
    const ids = this.customStrings.map((s) => s.id);
    this.physics.syncStrings(ids);
    for (const s of this.customStrings) {
      this.audio.setStringMuted(s.id, s.muted);
      this.physics.configureString(s.id, {
        frequencyHz: midiToFrequency(s.midiNote, this.tuning.referenceFrequencyHz),
        damping: s.damping,
        visualAmplitude: 1.0,
      });
    }
  }

  setInstrument(instrument: InstrumentDefinition, silenceExisting = true): void {
    const switchingType = this.instrument.id !== instrument.id;
    this.instrument = instrument;

    if (this.studioActive) {
      return;
    }

    if (silenceExisting && switchingType) {
      this.audio.prepareInstrumentSwitch();
    }

    this.interaction.setReferenceFrequency(instrument.configuration.referenceFrequencyHz);
    this.interaction.setSensitivity(instrument.configuration.sensitivity);
    this.interaction.replaceStrings(instrument.strings);

    this.audio.setSustain(instrument.configuration.sustain);
    for (const str of instrument.strings) {
      this.audio.setStringMuted(str.id, str.muted);
    }

    this.physics.syncStrings(instrument.strings.map((s) => s.id));
    for (const str of instrument.strings) {
      this.physics.configureString(str.id, {
        frequencyHz: midiToFrequency(str.midiNote, instrument.configuration.referenceFrequencyHz),
        damping: str.damping,
        visualAmplitude: instrument.configuration.visualAmplitude,
      });
    }

    if (switchingType) {
      this.physics.reset();
    }
    this.stabilizer.reset();
    this.interaction.notifyTrackingLost();
  }

  applyVisualPreferences(prefs: Partial<VisualPreferences>): void {
    this.visualPrefs = { ...this.visualPrefs, ...prefs };
  }

  setSmoothingMinCutoff(minCutoff: number): void {
    this.stabilizer.setFilterConfig({ minCutoff });
    this.handTracker.setMinCutoff(minCutoff);
  }

  setVolume(volume: number): void {
    this.audio.setVolume(volume);
  }

  setMuted(muted: boolean): void {
    this.audio.setMuted(muted);
  }

  silenceAll(): void {
    this.audio.silence();
    this.physics.reset();
  }

  reset(): void {
    this.stabilizer.reset();
    this.handTracker.reset();
    this.gestureEngine.reset();
    this.creation.reset();
    this.editor.reset();
    this.interaction.reset();
    this.physics.reset();
    this.audio.silence();
    this.currentCursor = null;
    this.lastRawPoint = null;
    this.lastVelocity = 0;
    this.lastTrackedHands = [];
    this.trackingStatus = this.inputMode === 'camera' ? 'waiting-for-hand' : 'pointer-ready';
    this.emitUIState();
  }

  // Calibration controls
  startCalibrationPhase(phase: 'idle' | 'open' | 'closed'): void {
    if (phase === 'open') this.calibration.reset();
    this.calibrationMode = phase;
  }

  finishCalibration(): CalibrationResult {
    this.calibrationMode = 'idle';
    const result = this.calibration.finalize();
    if (result.success) {
      this.gestureEngine.setPinchConfig(GestureCalibration.toPinchConfig(result));
    }
    return result;
  }

  resetCalibration(): void {
    this.calibrationMode = 'idle';
    this.calibration.reset();
    this.gestureEngine.setPinchConfig({ activationRatio: 0.25, releaseRatio: 0.4 });
  }

  async startCamera(): Promise<boolean> {
    void this.ensureAudioReady();
    const ok = await this.camera.start();
    if (!ok) {
      this.setInputMode('pointer');
      this.emitUIState();
      return false;
    }

    this.setInputMode('camera');
    this.emitUIState();

    const visionOk = await this.vision.initialize();
    if (visionOk && this.videoElement && this.camera.getStatus() === 'active') {
      this.vision.start(this.videoElement);
    }
    this.emitUIState();
    return true;
  }

  stopCamera(): void {
    this.vision.stop();
    this.camera.stop();
    this.lastCameraError = null;
    this.handTracker.reset();
    this.gestureEngine.reset();
    this.lastTrackedHands = [];
    this.creation.cancel();
    this.editor.cancel();
    this.handleTrackingLost();
    if (this.inputMode === 'camera') {
      this.setInputMode('pointer');
    }
    this.emitUIState();
  }

  setInputMode(mode: 'camera' | 'pointer'): void {
    if (this.inputMode === mode) return;
    this.inputMode = mode;
    this.stabilizer.reset();
    this.handTracker.reset();
    this.gestureEngine.reset();
    this.lastTrackedHands = [];
    this.creation.cancel();
    this.editor.cancel();
    this.interaction.notifyTrackingLost();
    this.currentCursor = null;
    this.lastRawPoint = null;
    this.lastVelocity = 0;
    this.trackingStatus = mode === 'camera' ? 'waiting-for-hand' : 'pointer-ready';
    this.pointer.setEnabled(mode === 'pointer' && this.isPlayActive());
    this.emitUIState();
  }

  private handleVisionFrame(frame: HandTrackingFrame): void {
    if (this.inputMode !== 'camera' || !this.videoElement || !this.stageElement) return;

    const rect = this.stageElement.getBoundingClientRect();
    const rawHands = frame.hands ?? [];
    const { hands, lostIds, ambiguousIds } = this.handTracker.update(rawHands, frame.timestamp, {
      mirror: false, // cameraToViewport applies mirroring exactly once!
      mapPoint: (pt) =>
        cameraToViewport(
          pt,
          this.videoElement!.videoWidth,
          this.videoElement!.videoHeight,
          rect.width,
          rect.height,
          this.visualPrefs.mirrorCamera,
        ),
    });

    this.lastTrackedHands = hands;
    this.lastInputSource = 'camera';
    this.trackingStatus = hands.length > 0 ? `tracking-${hands.length}h` : 'no-hand';

    // Feed local calibration samples when active
    if (this.calibrationMode !== 'idle' && hands[0]) {
      if (this.calibrationMode === 'open') {
        this.calibration.recordOpen(hands[0].rawPinchRatio);
      } else {
        this.calibration.recordClosed(hands[0].rawPinchRatio);
      }
    }

    this.creation.tick(frame.timestamp);
    this.gestureEngine.processFrame(hands, lostIds, ambiguousIds, frame.timestamp);

    if (hands[0]) {
      this.currentCursor = hands[0].indexTip;
      this.lastRawPoint = hands[0].landmarks[8] ?? null;
    } else {
      this.currentCursor = null;
      this.lastRawPoint = null;
    }
  }

  private handleGestureEvent(ev: GestureEvent): void {
    if (ev.type === 'HAND_APPEARED') {
      this.emitStudio({ type: 'hand-seen' });
      this.emitUIState();
      return;
    }

    if (ev.type === 'HAND_LOST') {
      this.interaction.notifyTrackingLost(ev.handId);
      this.creation.handleTrackingCancelled(ev.handId);
      this.editor.cancel(ev.handId);
      this.emitUIState();
      return;
    }

    if (ev.type === 'PINCH_CANCELLED') {
      this.creation.handleTrackingCancelled(ev.handId);
      this.editor.cancel(ev.handId);
      this.statusHint = 'Gesture cancelled due to tracking loss';
      this.emitUIState();
      return;
    }

    // Play mode: both hands play independently with their index fingertips
    if (this.isPlayActive()) {
      if (ev.type === 'HAND_UPDATED') {
        this.emitPluckFromPoint({
          x: ev.indexTip.x,
          y: ev.indexTip.y,
          timestamp: ev.timestamp,
          source: 'camera',
          trackingId: ev.handId,
        });
      }
      return;
    }

    // Custom Studio CREATE mode
    if (this.studioMode === 'create') {
      if (ev.type === 'PINCH_STARTED') {
        this.emitStudio({ type: 'pinch-started' });
        this.creation.handlePinchStarted(ev.handId, ev.position, ev.timestamp);
        this.emitUIState();
      } else if (ev.type === 'PINCH_MOVED') {
        this.creation.handlePinchMoved(ev.handId, ev.position);
      } else if (ev.type === 'PINCH_ENDED') {
        const res = this.creation.handlePinchEnded(
          ev.handId,
          ev.position,
          ev.timestamp,
          this.customStrings,
        );
        if (res.committed) {
          this.commitCreatedString(res.committed);
        } else if (res.cancelled) {
          this.statusHint = 'Placement cancelled';
        }
        this.emitUIState();
      }
      return;
    }

    // Custom Studio EDIT mode
    if (this.studioMode === 'edit') {
      if (ev.type === 'PINCH_STARTED') {
        this.editor.handleGrabStart(ev.handId, ev.position, this.customStrings);
        this.emitStudio({ type: 'selection-changed', selectedId: this.editor.getSelectedId() });
        this.emitUIState();
      } else if (ev.type === 'PINCH_MOVED') {
        this.editor.handleGrabMove(ev.handId, ev.position, ev.timestamp, this.customStrings);
      } else if (ev.type === 'PINCH_ENDED') {
        this.finishEditGrab(ev.handId, ev.timestamp);
      }
    }
  }

  private commitCreatedString(str: StringDefinition): void {
    this.history.push({ strings: this.customStrings, selectedId: this.editor.getSelectedId() });
    this.customStrings = [...this.customStrings, str];
    this.interaction.notifyTrackingLost();
    this.syncCustomStringsToEngines();
    this.statusHint = `Placed ${str.label}`;
    this.emitStudio({ type: 'string-created', str });
    this.emitStudio({ type: 'strings-changed', strings: this.customStrings, dirty: true });
    this.emitUIState();
  }

  private finishEditGrab(ownerId: string, timestampMs: number): void {
    const res = this.editor.handleGrabEnd(ownerId, timestampMs);
    if (res.action === 'delete' && res.deletedId) {
      this.deleteStringById(res.deletedId);
      this.statusHint = 'String deleted';
    } else if (res.action === 'commit' && res.updated) {
      this.history.push({ strings: this.customStrings, selectedId: this.editor.getSelectedId() });
      this.customStrings = this.customStrings.map((s) =>
        s.id === res.updated!.id ? res.updated! : s,
      );
      this.syncCustomStringsToEngines();
      this.emitStudio({ type: 'strings-changed', strings: this.customStrings, dirty: true });
      this.emitUIState();
    } else if (res.action === 'cancel') {
      this.emitUIState();
    }
  }

  // Pointer fallback for Custom Studio CREATE & EDIT modes
  private toViewport(event: PointerEvent): Vector2 | null {
    if (!this.stageElement) return null;
    const rect = this.stageElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return displayToViewport(
      { x: event.clientX - rect.left, y: event.clientY - rect.top },
      rect.width,
      rect.height,
    );
  }

  private handleStudioPointerDown = (event: PointerEvent): void => {
    void this.ensureAudioReady();
    if (!this.studioActive || this.studioMode === 'play' || this.inputMode !== 'pointer') return;
    if (event.button !== 0 && event.pointerType === 'mouse') return;

    const pt = this.toViewport(event);
    if (!pt) return;

    this.stageElement?.setPointerCapture?.(event.pointerId);
    this.activePointerDragId = event.pointerId;
    const actorId = `ptr-${event.pointerId}`;
    this.currentCursor = pt;
    this.lastInputSource = event.pointerType === 'touch' ? 'touch' : 'mouse';

    if (this.studioMode === 'create') {
      this.emitStudio({ type: 'pinch-started' });
      // Mouse/touch drag always uses single-anchor stretch behavior cleanly.
      this.creation.handlePinchStarted(actorId, pt, performance.now(), 'one-hand');
      this.emitUIState();
    } else if (this.studioMode === 'edit') {
      this.editor.handleGrabStart(actorId, pt, this.customStrings);
      this.emitStudio({ type: 'selection-changed', selectedId: this.editor.getSelectedId() });
      this.emitUIState();
    }
  };

  private handleStudioPointerMove = (event: PointerEvent): void => {
    if (!this.studioActive || this.studioMode === 'play' || this.inputMode !== 'pointer') return;
    const pt = this.toViewport(event);
    if (!pt) return;
    this.currentCursor = pt;
    if (this.activePointerDragId !== event.pointerId) return;

    const actorId = `ptr-${event.pointerId}`;
    if (this.studioMode === 'create') {
      this.creation.handlePinchMoved(actorId, pt);
    } else if (this.studioMode === 'edit') {
      this.editor.handleGrabMove(actorId, pt, performance.now(), this.customStrings);
    }
  };

  private handleStudioPointerUp = (event: PointerEvent): void => {
    if (this.activePointerDragId !== event.pointerId) return;
    const pt = this.toViewport(event) ?? this.currentCursor ?? { x: 0.5, y: 0.5 };
    const actorId = `ptr-${event.pointerId}`;
    this.activePointerDragId = null;

    if (this.studioMode === 'create') {
      const res = this.creation.handlePinchEnded(
        actorId,
        pt,
        performance.now(),
        this.customStrings,
      );
      if (res.committed) {
        this.commitCreatedString(res.committed);
      } else if (res.cancelled) {
        this.statusHint = 'Placement invalid — stretch further';
      }
      this.emitUIState();
    } else if (this.studioMode === 'edit') {
      this.finishEditGrab(actorId, performance.now());
    }
  };

  private handleStudioPointerCancel = (event: PointerEvent): void => {
    if (this.activePointerDragId !== event.pointerId) return;
    const actorId = `ptr-${event.pointerId}`;
    this.activePointerDragId = null;
    this.creation.handleTrackingCancelled(actorId);
    this.editor.cancel(actorId);
    this.emitUIState();
  };

  private handlePointerPlayPoint(point: TrackingPoint): void {
    this.lastInputSource = point.source;
    const sample = this.stabilizer.process(point);
    if (!sample.valid || !sample.point) {
      this.handleTrackingLost();
      return;
    }
    if (sample.resetOccurred) {
      this.interaction.notifyTrackingLost(point.trackingId);
    }
    this.lastRawPoint = sample.rawPoint;
    this.currentCursor = { x: sample.point.x, y: sample.point.y };
    this.lastVelocity = sample.speed;
    this.trackingStatus = 'pointer-active';

    this.emitPluckFromPoint(sample.point);
  }

  private emitPluckFromPoint(point: TrackingPoint): void {
    const events = this.interaction.processPoint(point);
    if (events.length === 0) return;

    this.audio.pluckBatch(events);

    const visualScale = this.visualPrefs.reducedMotion ? 0 : 1;
    for (let i = 0; i < events.length; i++) {
      const ev = events[i]!;
      this.physics.excite(ev, visualScale);

      if (!this.visualPrefs.reducedMotion) {
        const str = this.interaction.getString(ev.stringId);
        if (str) {
          const hitPt = {
            x: str.start.x + (str.end.x - str.start.x) * ev.position,
            y: str.start.y + (str.end.y - str.start.y) * ev.position,
          };
          this.renderer.spawnPluckBurst(hitPt, ev.direction, ev.velocity, str.color);
        }
      }

      this.emitStudio({ type: 'string-plucked', event: ev });
      for (const fn of this.pluckListeners) {
        fn(ev);
      }
    }
  }

  private handleTrackingLost(): void {
    this.interaction.notifyTrackingLost();
    this.currentCursor = null;
    this.lastRawPoint = null;
    this.lastVelocity = 0;
    this.trackingStatus = this.inputMode === 'camera' ? 'no-hand' : 'pointer-idle';
  }

  private updateViewportMetrics(): void {
    if (!this.stageElement) return;
    const rect = this.stageElement.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      this.stageWidthPx = Math.round(rect.width);
      const ratio = rect.width / rect.height;
      this.interaction.setAspectRatio(ratio);
      this.handTracker.setAspectRatio(ratio);
    }
  }

  private handleResize = (): void => {
    this.updateViewportMetrics();
    this.renderer.resize();
    this.emitUIState();
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.vision.stop();
      this.creation.cancel();
      this.editor.cancel();
      this.handleTrackingLost();
    } else if (
      this.inputMode === 'camera' &&
      this.camera.getStatus() === 'active' &&
      this.videoElement
    ) {
      this.vision.start(this.videoElement);
    }
  };

  private startLoop(): void {
    if (this.rafId !== null) return;
    const tick = (nowMs: number) => {
      if (this.disposed) return;

      let dtSec = 0.016;
      if (this.lastRenderMs !== null) {
        const dt = nowMs - this.lastRenderMs;
        if (dt > 0 && dt < 1000) {
          this.renderFrameWindow.push(dt);
          dtSec = dt / 1000;
        }
      }
      this.lastRenderMs = nowMs;

      const collectTiming = this.diagListeners.size > 0;
      const p0 = collectTiming ? performance.now() : 0;
      this.physics.update(nowMs);
      if (collectTiming) this.physicsDurationWindow.push(performance.now() - p0);

      const strings = this.studioActive ? this.customStrings : this.instrument.strings;
      const handDiags = this.gestureEngine.getHandDiagnostics();
      const handCursors: RenderedHandCursor[] = this.lastTrackedHands.map((h) => {
        const diag = handDiags.find((d) => d.handId === h.id);
        return {
          id: h.id,
          indexTip: h.indexTip,
          thumbTip: h.thumbTip,
          pinchPoint: h.pinchPoint,
          pinchProgress: diag?.pinchProgress ?? 0,
          pinched: diag?.pinchState === 'PINCHED' || diag?.pinchState === 'RELEASE_CANDIDATE',
        };
      });

      const r0 = collectTiming ? performance.now() : 0;
      this.renderer.render({
        strings,
        physics: this.physics,
        cursor: this.currentCursor,
        handCursors: this.inputMode === 'camera' ? handCursors : undefined,
        showTrail: this.visualPrefs.showTrail,
        showNoteLabels: this.visualPrefs.showNoteLabels,
        reducedMotion: this.visualPrefs.reducedMotion,
        dtSec,
        studioActive: this.studioActive,
        studioMode: this.studioMode,
        selectedStringId: this.studioActive ? this.editor.getSelectedId() : null,
        creationPreview:
          this.studioActive && this.studioMode === 'create'
            ? this.creation.getPreview(this.customStrings)
            : null,
        activeEdit:
          this.studioActive && this.studioMode === 'edit' ? this.editor.getActiveEdit() : null,
      });
      if (collectTiming) this.renderDurationWindow.push(performance.now() - r0);

      if (this.diagListeners.size > 0 && nowMs - this.lastDiagPushMs >= 160) {
        this.lastDiagPushMs = nowMs;
        const snapshot = this.getDiagnosticsSnapshot();
        for (const fn of this.diagListeners) fn(snapshot);
      }

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  getDiagnosticsSnapshot(): DiagnosticsSnapshot {
    const vd = this.vision.getDiagnostics();
    const ad = this.audio.getDiagnostics();
    const id = this.interaction.getDiagnostics();
    const avgRenderDt = this.renderFrameWindow.average;
    const handDiags = this.gestureEngine.getHandDiagnostics();

    return {
      activeInstrument: this.studioActive ? 'Custom Studio' : this.instrument.name,
      stringCount: this.studioActive
        ? this.customStrings.length
        : this.instrument.strings.length,
      renderFps: avgRenderDt > 0 ? 1000 / avgRenderDt : 0,
      cameraFps: vd.cameraFps,
      inferenceFps: vd.inferenceFps,
      inferenceDurationMs: vd.inferenceDurationMs,
      droppedFrames: vd.droppedFrames,
      inputSource: this.lastInputSource,
      trackingStatus: this.trackingStatus,
      rawPoint: this.lastRawPoint,
      filteredPoint: this.currentCursor,
      velocityNormPerSec: this.lastVelocity,
      stringRearmState: id.nearestRearmState,
      stringDistance: id.nearestDistance,
      pluckCount: id.totalPlucks,
      collisionChecksPerSample: id.checksPerSample,
      validIntersections: id.validIntersections,
      suppressedDuplicates: id.suppressedDuplicates,
      lastStrumStringCount: id.lastStrumStringCount,
      lastStrumDirection: id.lastStrumDirection,
      lastStrumDurationMs: id.lastStrumDurationMs,
      activeAudioVoices: ad.activeVoices,
      maxAudioVoices: ad.maxVoices,
      scheduledAudioEvents: ad.scheduledEvents,
      audioSchedulingDelayMs: ad.lastSchedulingDelayMs,
      audioState: ad.state,
      audioMode: ad.mode,
      audioSampleRate: ad.sampleRate,
      audioBaseLatencyMs: ad.baseLatencyMs,
      audioOutputLatencyMs: ad.outputLatencyMs,
      physicsDurationMs: this.physicsDurationWindow.last,
      physicsDurationMedianMs: this.physicsDurationWindow.median,
      physicsDurationP95Ms: this.physicsDurationWindow.p95,
      renderDurationMs: this.renderDurationWindow.last,
      renderDurationMedianMs: this.renderDurationWindow.median,
      renderDurationP95Ms: this.renderDurationWindow.p95,
      activeVibrations: this.physics.activeVibrationCount,
      visionMode: vd.mode,
      rendererBackend: this.renderer.getBackend(),
      cameraInfo: this.camera.getInfo(),
      studioMode: this.studioMode,
      trackedHandsCount: handDiags.length,
      trackedHands: handDiags.map((h) => ({
        handId: h.handId,
        handedness: h.handedness,
        handednessConfidence: h.handednessConfidence,
        pinchState: h.pinchState,
        rawPinchRatio: h.rawPinchRatio,
        filteredPinchRatio: h.filteredPinchRatio,
      })),
      creationState: this.creation.getState(),
      interactionOwner:
        this.editor.getOwnerId() ?? this.creation.getOwnerIds().join(',') ?? '—',
      selectedStringId: this.studioActive ? this.editor.getSelectedId() : null,
      cancelCount: this.creation.getCancelCount(),
      undoDepth: this.history.undoDepth,
      redoDepth: this.history.redoDepth,
    };
  }

  dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.stageElement) {
      this.stageElement.removeEventListener('pointerdown', this.handleStudioPointerDown);
      this.stageElement.removeEventListener('pointermove', this.handleStudioPointerMove);
      this.stageElement.removeEventListener('pointerup', this.handleStudioPointerUp);
      this.stageElement.removeEventListener('pointercancel', this.handleStudioPointerCancel);
    }
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.handleResize);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);

    for (const unsub of this.unsubs) unsub();
    this.unsubs = [];

    this.pointer.dispose();
    this.vision.dispose();
    this.camera.dispose();
    this.audio.dispose();
    this.renderer.dispose();

    this.uiListeners.clear();
    this.diagListeners.clear();
    this.pluckListeners.clear();
    this.studioListeners.clear();
  }
}
