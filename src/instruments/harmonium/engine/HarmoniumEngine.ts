import { HarmoniumAudioEngine } from '@/instruments/harmonium/audio/HarmoniumAudioEngine';
import { BellowsEngine } from '@/instruments/harmonium/bellows/BellowsEngine';
import {
  LidMovementMapper,
  NativeBridgeLidProvider,
} from '@/instruments/harmonium/bellows/LidSensorProvider';
import { PracticeTracker } from '@/instruments/harmonium/engine/practice';
import {
  KeyOwnershipTracker,
  isEditableTarget,
} from '@/instruments/harmonium/keyboard/keyOwnership';
import { createDefaultHarmoniumConfig } from '@/instruments/harmonium/presets/presets';
import type {
  BellowsState,
  DroneName,
  HarmoniumConfiguration,
  HarmoniumDiagnostics,
  LidAngleSample,
  LidAvailability,
  MusicalKeyEvent,
  RegisterType,
} from '@/instruments/harmonium/types';
import { clamp, RollingWindow } from '@/utils/math';

export interface HarmoniumSnapshot {
  activeNotes: number[];
  bellows: BellowsState;
  audioStatus: string;
  lidAvailability: LidAvailability;
  lastLidAngle: number | null;
  lidIsSynthetic: boolean;
  detectedFrequencyHz: number | null;
  detectedRms: number;
}

/**
 * Headless real-time Harmonium runtime engine.
 * Completely independent of camera, MediaPipe, PixiJS, and string collision.
 */
export class HarmoniumEngine {
  readonly audio = new HarmoniumAudioEngine();
  readonly bellows = new BellowsEngine();
  readonly keys = new KeyOwnershipTracker();
  readonly lidProvider = new NativeBridgeLidProvider();
  readonly lidMapper = new LidMovementMapper();
  readonly practice = new PracticeTracker();

  private config: HarmoniumConfiguration = createDefaultHarmoniumConfig();
  private lidAvailability: LidAvailability = {
    status: 'native-unavailable',
    message: 'Lid sensor has not been checked yet.',
  };
  private lidUnsub: (() => void) | null = null;
  private lidIsSynthetic = false;
  private readonly lidRateWindow = new RollingWindow(20);
  private readonly renderFpsWindow = new RollingWindow(45);
  private lastLidSampleMs: number | null = null;
  private lastRafMs: number | null = null;
  private rafId: number | null = null;
  private lastNotePushMs = 0;

  private readonly snapshotListeners = new Set<(snap: HarmoniumSnapshot) => void>();
  private readonly diagListeners = new Set<(diag: HarmoniumDiagnostics) => void>();
  private readonly activeNotesListeners = new Set<(notes: number[]) => void>();
  private readonly configShortcutListeners = new Set<(patch: Partial<HarmoniumConfiguration>) => void>();
  private readonly noteEventListeners = new Set<(ev: MusicalKeyEvent) => void>();
  private lastDiagPushMs = 0;
  private disposed = false;

  constructor(initialConfig?: HarmoniumConfiguration) {
    if (initialConfig) {
      this.applyConfig(initialConfig);
    }
  }

  async mount(): Promise<void> {
    if (this.disposed) return;

    this.lidAvailability = await this.lidProvider.getAvailability();

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('visibilitychange', this.handleVisibility);

    this.startLoop();
  }

  async ensureAudio(): Promise<void> {
    if (this.audio.getStatus() === 'ready') return;
    await this.audio.initialize();
    this.syncAudioConfig();
  }

  onSnapshot(listener: (snap: HarmoniumSnapshot) => void): () => void {
    this.snapshotListeners.add(listener);
    return () => this.snapshotListeners.delete(listener);
  }

  onActiveNotes(listener: (notes: number[]) => void): () => void {
    this.activeNotesListeners.add(listener);
    listener(this.keys.getActiveNotes());
    return () => this.activeNotesListeners.delete(listener);
  }

  onDiagnostics(listener: (diag: HarmoniumDiagnostics) => void): () => void {
    this.diagListeners.add(listener);
    listener(this.getDiagnostics());
    return () => this.diagListeners.delete(listener);
  }

  onConfigShortcut(listener: (patch: Partial<HarmoniumConfiguration>) => void): () => void {
    this.configShortcutListeners.add(listener);
    return () => this.configShortcutListeners.delete(listener);
  }

  onNoteEvent(listener: (ev: MusicalKeyEvent) => void): () => void {
    this.noteEventListeners.add(listener);
    return () => this.noteEventListeners.delete(listener);
  }

  private emitActiveNotes(): void {
    const notes = this.keys.getActiveNotes();
    for (const fn of this.activeNotesListeners) fn(notes);
  }

  applyConfig(cfg: HarmoniumConfiguration): void {
    this.config = cfg;
    this.bellows.setMode(cfg.bellowsMode);
    this.bellows.setTargetPressure(cfg.automaticPressure);
    this.bellows.setSensitivity(cfg.bellowsSensitivity);
    this.bellows.setSpaceBehavior(cfg.spaceBellowsBehavior);
    this.lidMapper.setConfig({
      reverseDirection: cfg.lidReverseDirection,
      sensitivity: cfg.lidSensitivity,
    });
    this.audio.setVolume(cfg.masterVolume);
    this.audio.setMuted(cfg.muted);
    this.syncAudioConfig();
  }

  private syncAudioConfig(): void {
    this.audio.applyConfig({
      attackSec: this.config.attackTime,
      releaseSec: this.config.releaseTime,
      referenceFreq: this.config.referenceFrequency,
      couplerEnabled: this.config.couplerEnabled,
      couplerDirection: this.config.couplerDirection,
      registers: this.config.registers,
    });
    this.audio.syncDrones(this.config.drones, this.config.tonicMidi);
  }

  async enablePhysicalLid(): Promise<LidAvailability> {
    const avail = await this.lidProvider.getAvailability();
    this.lidAvailability = avail;
    if (avail.status !== 'ready') {
      return avail;
    }
    try {
      await this.lidProvider.start();
      if (!this.lidUnsub) {
        this.lidUnsub = this.lidProvider.subscribe((sample) => this.handleLidSample(sample));
      }
      this.lidAvailability = { status: 'ready', message: 'Connected to native MacBook lid sensor.' };
      return this.lidAvailability;
    } catch (err) {
      this.lidAvailability = {
        status: 'error',
        message: err instanceof Error ? err.message : 'Failed to start lid sensor.',
      };
      return this.lidAvailability;
    }
  }

  disablePhysicalLid(): void {
    this.lidProvider.stop();
    if (this.lidUnsub) {
      this.lidUnsub();
      this.lidUnsub = null;
    }
    this.lidMapper.reset();
    this.lidIsSynthetic = false;
  }

  /** Accepts real native lid samples or explicitly labelled synthetic dev/test samples. */
  handleLidSample(sample: LidAngleSample): void {
    this.lidIsSynthetic = Boolean(sample.synthetic);
    if (this.lastLidSampleMs !== null) {
      const dt = sample.timestamp - this.lastLidSampleMs;
      if (dt > 0 && dt < 1000) this.lidRateWindow.push(dt);
    }
    this.lastLidSampleMs = sample.timestamp;
    const mapped = this.lidMapper.processSample(sample);
    if (mapped.valid && mapped.pumpAmount > 0 && this.config.bellowsMode === 'physical-lid') {
      this.bellows.addPumpImpulse(mapped.pumpAmount, mapped.direction);
    }
  }

  getLidAvailability(): LidAvailability {
    return this.lidAvailability;
  }

  triggerNoteOn(
    note: number,
    source: MusicalKeyEvent['source'],
    sourceId: string,
  ): void {
    void this.ensureAudio();
    const res = this.keys.noteOn({
      note,
      source,
      sourceId,
      timestamp: performance.now(),
    });
    if (res.newlyActive) {
      this.audio.noteOn(note);
      this.emitActiveNotes();
    }
    const ev: MusicalKeyEvent = {
      type: 'note-on',
      note,
      source,
      sourceId,
      timestamp: performance.now(),
    };
    this.practice.onNotePlayed(note, this.config.tonicMidi);
    for (const fn of this.noteEventListeners) fn(ev);
  }

  triggerNoteOff(source: MusicalKeyEvent['source'], sourceId: string): void {
    const res = this.keys.noteOff(source, sourceId);
    if (res.releasedNote !== null && res.becameSilent) {
      this.audio.noteOff(res.releasedNote);
      this.emitActiveNotes();
    }
    if (res.releasedNote !== null) {
      const ev: MusicalKeyEvent = {
        type: 'note-off',
        note: res.releasedNote,
        source,
        sourceId,
        timestamp: performance.now(),
      };
      for (const fn of this.noteEventListeners) fn(ev);
    }
  }

  handleVirtualBellowsDrag(deltaNorm: number, compressionNorm: number): void {
    this.bellows.setCompressionVisual(compressionNorm);
    const speed = Math.abs(deltaNorm);
    if (speed > 0.002) {
      const dir: -1 | 1 = deltaNorm > 0 ? 1 : -1;
      // Only meaningful dragging supplies airflow; stationary bellows contributes zero.
      const amount = clamp(speed * (dir === 1 ? 2.4 : 0.7), 0, 0.42);
      this.bellows.addPumpImpulse(amount, dir);
    }
  }

  panic(): void {
    this.keys.releaseAll();
    this.audio.panic();
    this.emitActiveNotes();
  }

  private resolvePhysicalCodeToMidi(code: string): number | null {
    const semitone = this.config.keyMap[code];
    if (semitone === undefined) return null;
    const base = 60 + this.config.octaveShift * 12 + this.config.transposeSemitones + semitone;
    return clamp(base, 36, 96);
  }

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (isEditableTarget(event.target)) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;

    const code = event.code;

    if (code === 'Space') {
      event.preventDefault();
      if (this.config.bellowsMode !== 'keyboard') {
        this.bellows.setMode('keyboard');
        for (const fn of this.configShortcutListeners) fn({ bellowsMode: 'keyboard' });
      }
      this.bellows.triggerSpaceDown(event.repeat);
      return;
    }

    if (event.repeat) return;

    // Harmonium musical key?
    const midi = this.resolvePhysicalCodeToMidi(code);
    if (midi !== null) {
      event.preventDefault();
      this.triggerNoteOn(midi, 'keyboard', code);
      return;
    }

    // Instrument control shortcuts
    if (code === 'KeyZ') {
      for (const fn of this.configShortcutListeners) {
        fn({ octaveShift: clamp(this.config.octaveShift - 1, -2, 2) });
      }
    } else if (code === 'KeyX') {
      for (const fn of this.configShortcutListeners) {
        fn({ octaveShift: clamp(this.config.octaveShift + 1, -2, 2) });
      }
    } else if (code === 'KeyB') {
      const next = this.config.bellowsMode === 'automatic' ? 'keyboard' : 'automatic';
      for (const fn of this.configShortcutListeners) fn({ bellowsMode: next });
    } else if (code === 'KeyV') {
      for (const fn of this.configShortcutListeners) {
        fn({ showKeyboardHints: !this.config.showKeyboardHints });
      }
    } else if (code === 'KeyN') {
      const order = ['sargam', 'western', 'both', 'hidden'] as const;
      const idx = order.indexOf(this.config.notationMode);
      for (const fn of this.configShortcutListeners) {
        fn({ notationMode: order[(idx + 1) % order.length]! });
      }
    } else if (code === 'ArrowUp') {
      event.preventDefault();
      for (const fn of this.configShortcutListeners) {
        fn({ automaticPressure: clamp(this.config.automaticPressure + 0.06, 0.2, 1) });
      }
    } else if (code === 'ArrowDown') {
      event.preventDefault();
      for (const fn of this.configShortcutListeners) {
        fn({ automaticPressure: clamp(this.config.automaticPressure - 0.06, 0.2, 1) });
      }
    } else if (code === 'Escape') {
      this.panic();
    }
  };

  private handleKeyUp = (event: KeyboardEvent): void => {
    if (event.code === 'Space') {
      this.bellows.triggerSpaceUp();
      return;
    }
    this.triggerNoteOff('keyboard', event.code);
  };

  private handleBlur = (): void => {
    this.panic();
  };

  private handleVisibility = (): void => {
    if (document.hidden) {
      this.panic();
      this.lidMapper.reset();
    }
  };

  private startLoop(): void {
    if (this.rafId !== null) return;
    const tick = (nowMs: number) => {
      if (this.disposed) return;

      let dtSec = 0.016;
      if (this.lastRafMs !== null) {
        const dt = nowMs - this.lastRafMs;
        if (dt > 0 && dt < 1000) {
          this.renderFpsWindow.push(dt);
          dtSec = dt / 1000;
        }
      }
      this.lastRafMs = nowMs;

      const enabledRegisters = (['bass', 'male', 'female'] as RegisterType[]).filter(
        (r) => this.config.registers[r].enabled,
      );
      const activeDrones = (['Sa', 'Pa', 'Ma', 'Ni'] as DroneName[]).filter(
        (d) => this.config.drones[d].enabled,
      );

      const bellowsState = this.bellows.step(dtSec, {
        activeNoteCount: this.keys.getActiveNoteCount(),
        enabledRegisterCount: enabledRegisters.length,
        activeDroneCount: activeDrones.length,
        couplerEnabled: this.config.couplerEnabled,
      });

      this.audio.setPressure(bellowsState.pressure);

      // Push snapshot throttled (~20 Hz) for smooth bellows/gauge UI without React churn.
      if (this.snapshotListeners.size > 0 && nowMs - this.lastNotePushMs >= 50) {
        this.lastNotePushMs = nowMs;
        const { frequencyHz, rms } = this.audio.getLiveFrequency();
        const snap: HarmoniumSnapshot = {
          activeNotes: this.keys.getActiveNotes(),
          bellows: bellowsState,
          audioStatus: this.audio.getStatus(),
          lidAvailability: this.lidAvailability,
          lastLidAngle: this.lidMapper.getLastAngle(),
          lidIsSynthetic: this.lidIsSynthetic,
          detectedFrequencyHz: frequencyHz,
          detectedRms: rms,
        };
        for (const fn of this.snapshotListeners) fn(snap);
      }

      if (this.diagListeners.size > 0 && nowMs - this.lastDiagPushMs >= 160) {
        this.lastDiagPushMs = nowMs;
        const diag = this.getDiagnostics();
        for (const fn of this.diagListeners) fn(diag);
      }

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  getDiagnostics(): HarmoniumDiagnostics {
    const ad = this.audio.getDiagnostics();
    const bs = this.bellows.getState();
    const enabledRegisters = (['bass', 'male', 'female'] as RegisterType[]).filter(
      (r) => this.config.registers[r].enabled,
    );
    const activeDrones = (['Sa', 'Pa', 'Ma', 'Ni'] as DroneName[]).filter(
      (d) => this.config.drones[d].enabled,
    );
    const avgDt = this.renderFpsWindow.average;
    const avgLidDt = this.lidRateWindow.average;
    const { frequencyHz } = this.audio.getLiveFrequency();

    return {
      activeKeys: this.keys.getActiveNotes(),
      activePointerSources: this.keys.getActivePointerCount(),
      activeReedVoices: this.audio.getActiveVoices(),
      maxReedVoices: 14,
      enabledRegisters,
      activeDrones,
      bellowsMode: this.config.bellowsMode,
      airAmount: bs.airAmount,
      pressure: bs.pressure,
      pumpInput: bs.pumpInput,
      consumptionRate: bs.consumptionRate,
      audioSampleRate: ad.sampleRate,
      audioState: ad.state,
      audioOutputLatencyMs: ad.outputLatencyMs,
      renderFps: avgDt > 0 ? 1000 / avgDt : 0,
      sensorStatus: this.lidAvailability.status,
      lidAngleDegrees: this.lidMapper.getLastAngle(),
      lidUpdateHz: avgLidDt > 0 ? 1000 / avgLidDt : 0,
      lidInterruptions: this.lidMapper.getInterruptions(),
      lidIsSynthetic: this.lidIsSynthetic,
      detectedFrequencyHz: frequencyHz,
      heldPhysicalCodes: this.keys.getHeldPhysicalCodes(),
    };
  }

  dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.disablePhysicalLid();
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    this.audio.dispose();
    this.snapshotListeners.clear();
    this.diagListeners.clear();
    this.activeNotesListeners.clear();
    this.configShortcutListeners.clear();
    this.noteEventListeners.clear();
  }
}
