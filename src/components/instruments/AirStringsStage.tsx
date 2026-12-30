import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAppStore } from '@/app/store';
import {
  CalibrationPanel,
  StudioTutorialBanner,
} from '@/components/CalibrationAndTutorial';
import { DiagnosticsOverlay } from '@/components/DiagnosticsOverlay';
import { FrequencyMeter } from '@/components/FrequencyMeter';
import { SettingsPanel } from '@/components/SettingsPanel';
import { StringPropertiesPanel } from '@/components/StringPropertiesPanel';
import { StudioLibraryModal } from '@/components/StudioLibraryModal';
import {
  AirStringsRuntime,
  type RuntimeUIState,
  type StudioEvent,
} from '@/engines/runtime/AirStringsRuntime';
import {
  computeHarpHorizontalMargins,
  createSingleStringInstrument,
  createVirtualHarpInstrument,
  HARP_STRING_COUNT_PRESETS,
} from '@/instruments/InstrumentModel';
import { HarmoniumView } from '@/instruments/harmonium/components/HarmoniumView';
import { NOTE_NAMES, SCALE_LIST, type NoteName, type ScaleId } from '@/music/theory';
import {
  DEFAULT_TUNING_CONFIG,
  type TuningConfiguration,
  type TuningMode,
} from '@/music/tuning';
import {
  listSavedInstruments,
  SAVED_INSTRUMENT_SCHEMA_VERSION,
  saveInstrumentRecord,
  type SavedInstrument,
} from '@/studio/instrumentStorage';
import type { StringDefinition, StudioMode } from '@/types';

const INITIAL_UI_STATE: RuntimeUIState = {
  cameraStatus: 'idle',
  cameraError: null,
  cameraInfo: null,
  visionStatus: 'idle',
  visionMode: 'none',
  visionError: null,
  audioStatus: 'idle',
  audioMode: 'none',
  inputMode: 'pointer',
  rendererBackend: 'none',
  stageWidthPx: 1280,
  studioActive: false,
  studioMode: 'create',
  creationTool: 'two-hand',
  creationActive: false,
  selectedStringId: null,
  undoDepth: 0,
  redoDepth: 0,
  trackedHandsCount: 0,
  statusHint: null,
};

function statusDotColor(active: boolean, warn = false, error = false): string {
  if (error) return 'bg-rose-400';
  if (warn) return 'bg-amber-400';
  if (active) return 'bg-[#5DE4FF] shadow-[0_0_8px_rgba(93,228,255,0.7)]';
  return 'bg-[#8C96A8]/50';
}

const TUTORIAL_DONE_KEY = 'airstrings:studio-tutorial-done';

export interface AirStringsStageProps {
  routeInstrument?: 'single' | 'harp' | 'custom' | 'harmonium';
  onNavigateInstrument?: (id: 'single' | 'harp' | 'custom' | 'harmonium') => void;
}

export function AirStringsStage({
  routeInstrument,
  onNavigateInstrument,
}: AirStringsStageProps = {}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const runtimeRef = useRef<AirStringsRuntime | null>(null);

  const [ui, setUi] = useState<RuntimeUIState>(INITIAL_UI_STATE);
  const [runtimeInstance, setRuntimeInstance] = useState<AirStringsRuntime | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Custom Studio state (low-frequency only)
  const [studioStrings, setStudioStrings] = useState<StringDefinition[]>([]);
  const [studioName, setStudioName] = useState('Untitled Instrument');
  const [studioId, setStudioId] = useState<string>(() => `inst-${Date.now().toString(36)}`);
  const [studioDirty, setStudioDirty] = useState(false);
  const [studioTuning, setStudioTuning] = useState<TuningConfiguration>({
    ...DEFAULT_TUNING_CONFIG,
  });
  const [savedInstruments, setSavedInstruments] = useState<SavedInstrument[]>([]);
  const [showLibrary, setShowLibrary] = useState(false);
  const [showCalibration, setShowCalibration] = useState(false);
  const [tutorialStep, setTutorialStep] = useState<number>(() => {
    try {
      return localStorage.getItem(TUTORIAL_DONE_KEY) === '1' ? 99 : 0;
    } catch {
      return 0;
    }
  });
  const [showTutorial, setShowTutorial] = useState(true);

  const config = useAppStore((s) => s.config);
  const showSettings = useAppStore((s) => s.showSettings);
  const showDiagnostics = useAppStore((s) => s.showDiagnostics);
  const welcomeDismissed = useAppStore((s) => s.welcomeDismissed);

  const updateConfig = useAppStore((s) => s.updateConfig);
  const updateVisual = useAppStore((s) => s.updateVisual);
  const toggleMuted = useAppStore((s) => s.toggleMuted);
  const setShowSettings = useAppStore((s) => s.setShowSettings);
  const toggleSettings = useAppStore((s) => s.toggleSettings);
  const toggleDiagnostics = useAppStore((s) => s.toggleDiagnostics);
  const dismissWelcome = useAppStore((s) => s.dismissWelcome);
  const resetDefaults = useAppStore((s) => s.resetDefaults);

  const effectiveInstrument = routeInstrument ?? config.instrumentType;
  const isStudio = effectiveInstrument === 'custom';
  const isHarmonium = effectiveInstrument === 'harmonium';

  const selectInstrument = useCallback(
    (id: 'single' | 'harp' | 'custom' | 'harmonium') => {
      updateConfig({ instrumentType: id });
      onNavigateInstrument?.(id);
    },
    [updateConfig, onNavigateInstrument],
  );

  const activeInstrument = useMemo(() => {
    const shared = {
      rootNote: config.rootNote,
      scale: config.scale,
      startOctave: config.startOctave,
      pitchOrder: config.pitchOrder,
      damping: config.damping,
      sustain: config.sustain,
      sensitivity: config.sensitivity,
      visualAmplitude: config.visualAmplitude,
      graduatedLengths: config.visual.graduatedLengths,
      showNoteLabels: config.visual.showNoteLabels,
    };
    if (effectiveInstrument === 'single') {
      return createSingleStringInstrument(shared);
    }
    return createVirtualHarpInstrument({
      ...shared,
      stringCount: config.stringCount,
    });
  }, [
    effectiveInstrument,
    config.stringCount,
    config.rootNote,
    config.scale,
    config.startOctave,
    config.pitchOrder,
    config.damping,
    config.sustain,
    config.sensitivity,
    config.visualAmplitude,
    config.visual.graduatedLengths,
    config.visual.showNoteLabels,
  ]);

  const refreshLibrary = useCallback(async () => {
    const list = await listSavedInstruments();
    setSavedInstruments(list);
  }, []);

  // Mount headless runtime once per lifecycle (skipped when Harmonium free-reed mode is active)
  useEffect(() => {
    if (isHarmonium) return;
    const stageEl = stageRef.current;
    const videoEl = videoRef.current;
    if (!stageEl || !videoEl) return;

    const runtime = new AirStringsRuntime(activeInstrument);
    runtimeRef.current = runtime;
    setRuntimeInstance(runtime);

    const unsubUI = runtime.onUIState(setUi);
    const unsubStudio = runtime.onStudioEvent((ev: StudioEvent) => {
      if (ev.type === 'strings-changed') {
        setStudioStrings(ev.strings);
        setStudioDirty(ev.dirty);
      } else if (ev.type === 'hand-seen') {
        setTutorialStep((s) => (s === 0 ? 1 : s));
      } else if (ev.type === 'pinch-started') {
        setTutorialStep((s) => (s <= 1 ? 2 : s === 2 ? 3 : s));
      } else if (ev.type === 'string-created') {
        setTutorialStep((s) => (s <= 3 ? 4 : s));
      } else if (ev.type === 'mode-changed' && ev.mode === 'play') {
        setTutorialStep((s) => (s === 4 ? 5 : s));
      } else if (ev.type === 'string-plucked') {
        setTutorialStep((s) => {
          if (s === 5) {
            try {
              localStorage.setItem(TUTORIAL_DONE_KEY, '1');
            } catch {
              // ignore
            }
            return 6;
          }
          return s;
        });
      }
    });

    void runtime.mount(stageEl, videoEl);
    void refreshLibrary();

    return () => {
      unsubUI();
      unsubStudio();
      runtime.dispose();
      runtimeRef.current = null;
      setRuntimeInstance(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHarmonium]);

  useEffect(() => {
    if (isHarmonium) return;
    runtimeRef.current?.setStudioActive(isStudio);
    if (!isStudio) {
      runtimeRef.current?.setInstrument(activeInstrument);
    }
  }, [isHarmonium, isStudio, activeInstrument]);

  useEffect(() => {
    runtimeRef.current?.setTuning(studioTuning);
  }, [studioTuning]);

  useEffect(() => {
    runtimeRef.current?.applyVisualPreferences(config.visual);
  }, [config.visual]);

  useEffect(() => {
    runtimeRef.current?.setSmoothingMinCutoff(config.smoothingMinCutoff);
  }, [config.smoothingMinCutoff]);

  useEffect(() => {
    runtimeRef.current?.setVolume(config.volume);
  }, [config.volume]);

  useEffect(() => {
    runtimeRef.current?.setMuted(config.muted);
  }, [config.muted]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Global keyboard shortcuts (disabled in Harmonium mode so musical keys never conflict)
  useEffect(() => {
    if (isHarmonium) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLSelectElement ||
        event.target instanceof HTMLTextAreaElement
      ) {
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
        if (isStudio) {
          event.preventDefault();
          if (event.shiftKey) {
            runtimeRef.current?.redo();
          } else {
            runtimeRef.current?.undo();
          }
        }
        return;
      }

      if (event.key === 'd' || event.key === 'D') {
        toggleDiagnostics();
      } else if (event.key === 'm' || event.key === 'M') {
        toggleMuted();
      } else if (event.key === 'r' || event.key === 'R') {
        runtimeRef.current?.reset();
      } else if (event.key === ' ') {
        event.preventDefault();
        runtimeRef.current?.silenceAll();
      } else if (event.key === 'Escape') {
        setShowSettings(false);
        setShowLibrary(false);
        setShowCalibration(false);
        runtimeRef.current?.cancelActiveInteraction();
      } else if (isStudio) {
        if (event.key === 'c' || event.key === 'C') {
          runtimeRef.current?.setStudioMode('create');
        } else if (event.key === 'p' || event.key === 'P') {
          runtimeRef.current?.setStudioMode('play');
        } else if (event.key === 'e' || event.key === 'E') {
          runtimeRef.current?.setStudioMode('edit');
        } else if (event.key === 'Delete' || event.key === 'Backspace') {
          runtimeRef.current?.deleteSelectedString();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isHarmonium, isStudio, toggleDiagnostics, toggleMuted, setShowSettings]);

  const handleSaveCurrent = async (overrideName?: string) => {
    const now = new Date().toISOString();
    const targetId = overrideName ? `inst-${Date.now().toString(36)}` : studioId;
    const record: SavedInstrument = {
      schemaVersion: SAVED_INSTRUMENT_SCHEMA_VERSION,
      id: targetId,
      name: (overrideName ?? studioName).trim() || 'Untitled Instrument',
      createdAt: now,
      updatedAt: now,
      tuning: studioTuning,
      strings: [...(runtimeRef.current?.getCustomStrings() ?? studioStrings)],
    };
    await saveInstrumentRecord(record);
    setStudioId(record.id);
    setStudioName(record.name);
    setStudioDirty(false);
    await refreshLibrary();
  };

  const handleLoadInstrument = (inst: SavedInstrument) => {
    setStudioId(inst.id);
    setStudioName(inst.name);
    setStudioTuning(inst.tuning);
    setStudioDirty(false);
    updateConfig({ instrumentType: 'custom' });
    runtimeRef.current?.setTuning(inst.tuning);
    runtimeRef.current?.setStudioActive(true);
    runtimeRef.current?.loadCustomStrings(inst.strings);
    runtimeRef.current?.setStudioMode('play');
  };

  const handleNewBlank = () => {
    setStudioId(`inst-${Date.now().toString(36)}`);
    setStudioName('Untitled Instrument');
    setStudioDirty(false);
    updateConfig({ instrumentType: 'custom' });
    runtimeRef.current?.setStudioActive(true);
    runtimeRef.current?.loadCustomStrings([]);
    runtimeRef.current?.setStudioMode('create');
  };

  const handleStartCamera = async () => {
    dismissWelcome();
    await runtimeRef.current?.startCamera();
  };

  const handleStopCamera = () => {
    runtimeRef.current?.stopCamera();
  };

  const handleTryPointer = () => {
    dismissWelcome();
    runtimeRef.current?.setInputMode('pointer');
    void runtimeRef.current?.ensureAudioReady();
  };

  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement && rootRef.current?.requestFullscreen) {
      void rootRef.current.requestFullscreen().catch(() => undefined);
    } else if (document.fullscreenElement && document.exitFullscreen) {
      void document.exitFullscreen().catch(() => undefined);
    }
  };

  const cameraActive = ui.cameraStatus === 'active';
  const cameraError =
    ui.cameraStatus === 'denied' ||
    ui.cameraStatus === 'unavailable' ||
    ui.cameraStatus === 'in-use' ||
    ui.cameraStatus === 'error';

  const spacingCheck =
    effectiveInstrument === 'harp'
      ? computeHarpHorizontalMargins(config.stringCount, ui.stageWidthPx)
      : null;

  const selectedString =
    isStudio && ui.studioMode === 'edit' && ui.selectedStringId
      ? studioStrings.find((s) => s.id === ui.selectedStringId) ?? null
      : null;

  if (isHarmonium) {
    return (
      <HarmoniumView
        onSelectInstrument={selectInstrument}
      />
    );
  }

  return (
    <div
      ref={rootRef}
      className="relative h-full w-full overflow-hidden bg-[#0D0E12] text-[#F3F0E9] select-none"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(93,228,255,0.055)_0%,rgba(8,10,15,0.92)_68%,#080A0F_100%)]"
      />

      {/* Interactive Stage */}
      <div
        ref={stageRef}
        data-testid="instrument-stage"
        className={`relative h-full w-full touch-none overflow-hidden ${
          isStudio && ui.studioMode === 'create' ? 'cursor-cell' : 'cursor-crosshair'
        }`}
      >
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover transition-opacity duration-500"
          style={{
            opacity: cameraActive ? config.visual.cameraOpacity : 0,
            transform: config.visual.mirrorCamera ? 'scaleX(-1)' : 'none',
          }}
        />
        {cameraActive && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[#080A0F]/45"
          />
        )}
      </div>

      {/* Top Bar */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5">
        {/* Left: Wordmark + Live Frequency Meter (+ editable name in Custom Studio) */}
        <div className="pointer-events-auto flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="inline-block h-4 w-[2px] rounded-full bg-[#5DE4FF] shadow-[0_0_12px_rgba(93,228,255,0.9)]"
          />
          <span className="text-xs font-semibold tracking-[0.14em] text-[#F2F5FA] uppercase sm:text-sm">
            AirStrings
          </span>
          <FrequencyMeter runtime={runtimeInstance} />
          {isStudio && (
            <div className="hidden items-center gap-1.5 lg:flex">
              <input
                type="text"
                value={studioName}
                maxLength={32}
                aria-label="Custom instrument name"
                onChange={(e) => {
                  setStudioName(e.target.value);
                  setStudioDirty(true);
                }}
                className="w-36 rounded-md border border-[#8C96A8]/20 bg-[#11151D]/80 px-2 py-0.5 text-xs text-[#F2F5FA] focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#5DE4FF]"
              />
              {studioDirty && (
                <span
                  title="Unsaved changes"
                  className="h-1.5 w-1.5 rounded-full bg-amber-400"
                />
              )}
            </div>
          )}
        </div>

        {/* Center: Instrument Selector */}
        <nav
          aria-label="Instrument selector"
          className="pointer-events-auto flex items-center rounded-full border border-[#8C96A8]/20 bg-[#11151D]/82 p-0.5 text-[11px] backdrop-blur-md"
        >
          {(
            [
              ['single', 'Single'],
              ['harp', 'Harp'],
              ['custom', 'Custom Studio'],
              ['harmonium', 'Harmonium'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              data-testid={`instrument-${id}`}
              aria-pressed={effectiveInstrument === id}
              onClick={() => selectInstrument(id)}
              className={`rounded-full px-2.5 py-1 transition focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#DDB77A] ${
                effectiveInstrument === id
                  ? 'bg-[#DDB77A]/20 text-[#DDB77A]'
                  : 'text-[#9599A5] hover:text-[#F3F0E9]'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        {/* Right: Tracking, Audio, Studio Library/Save, Camera, Settings */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          {isStudio && (
            <>
              <button
                type="button"
                data-testid="studio-save-button"
                onClick={() => void handleSaveCurrent()}
                className="rounded-full border border-[#5DE4FF]/40 bg-[#5DE4FF]/10 px-2.5 py-1 text-[11px] text-[#5DE4FF] hover:bg-[#5DE4FF]/20"
              >
                {studioDirty ? 'Save*' : 'Save'}
              </button>
              <button
                type="button"
                data-testid="studio-library-button"
                onClick={() => {
                  void refreshLibrary();
                  setShowLibrary(true);
                }}
                className="rounded-full border border-[#8C96A8]/25 bg-[#11151D]/78 px-2.5 py-1 text-[11px] text-[#F2F5FA] hover:border-[#8C96A8]/45"
              >
                Library
              </button>
            </>
          )}

          <div
            className="hidden items-center gap-1.5 rounded-full border border-[#8C96A8]/20 bg-[#11151D]/78 px-2.5 py-1 text-[11px] text-[#8C96A8] backdrop-blur-md xl:flex"
            title={`Camera: ${ui.cameraStatus} · Tracked hands: ${ui.trackedHandsCount}`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${statusDotColor(
                cameraActive,
                ui.cameraStatus === 'requesting',
                cameraError,
              )}`}
            />
            <span>{cameraActive ? `${ui.trackedHandsCount}H` : 'Ptr'}</span>
          </div>

          <button
            type="button"
            onClick={() => void runtimeRef.current?.ensureAudioReady()}
            className="flex items-center gap-1.5 rounded-full border border-[#8C96A8]/20 bg-[#11151D]/78 px-2.5 py-1 text-[11px] text-[#8C96A8] backdrop-blur-md transition hover:text-[#F2F5FA]"
            title="Audio status (click to enable)"
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${statusDotColor(
                ui.audioStatus === 'ready',
                ui.audioStatus === 'suspended' || ui.audioStatus === 'initializing',
                ui.audioStatus === 'error',
              )}`}
            />
            <span className="hidden sm:inline">
              {ui.audioStatus === 'ready' ? 'Audio' : 'Enable'}
            </span>
          </button>

          <button
            type="button"
            onClick={cameraActive ? handleStopCamera : () => void handleStartCamera()}
            className={`rounded-full border px-2.5 py-1 text-[11px] backdrop-blur-md transition ${
              cameraActive
                ? 'border-rose-400/40 bg-rose-400/10 text-rose-200'
                : 'border-[#5DE4FF]/40 bg-[#5DE4FF]/10 text-[#5DE4FF]'
            }`}
          >
            {cameraActive ? 'Stop Cam' : 'Camera'}
          </button>

          <button
            type="button"
            onClick={toggleSettings}
            aria-expanded={showSettings}
            aria-label="Toggle settings"
            className={`rounded-full border px-2.5 py-1 text-[11px] backdrop-blur-md transition ${
              showSettings
                ? 'border-[#5DE4FF]/60 bg-[#5DE4FF]/15 text-[#5DE4FF]'
                : 'border-[#8C96A8]/20 bg-[#11151D]/78 text-[#F2F5FA]'
            }`}
          >
            Settings
          </button>
        </div>
      </header>

      {/* Custom Studio Interactive Tutorial Pill */}
      {isStudio && showTutorial && tutorialStep < 7 && !ui.cameraError && (
        <StudioTutorialBanner
          step={tutorialStep}
          onSkip={() => {
            setShowTutorial(false);
            try {
              localStorage.setItem(TUTORIAL_DONE_KEY, '1');
            } catch {
              // ignore
            }
          }}
          onRestart={() => {
            setTutorialStep(0);
            setShowTutorial(true);
            runtimeRef.current?.setStudioMode('create');
          }}
        />
      )}

      {/* Custom Studio Empty Hint (hidden while actively stretching a string) */}
      {isStudio && studioStrings.length === 0 && ui.studioMode === 'create' && !ui.creationActive && (
        <div className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center px-6 text-center">
          <div className="space-y-1.5 rounded-2xl border border-[#8C96A8]/15 bg-[#11151D]/65 px-6 py-4 backdrop-blur-sm">
            <p className="text-sm font-medium text-[#F2F5FA]">
              {ui.inputMode === 'camera'
                ? 'Pinch both hands to stretch your first string'
                : 'Click and drag anywhere to create a string'}
            </p>
            <p className="text-[11px] text-[#8C96A8]">
              C: Create · P: Play · E: Edit · Cmd/Ctrl+Z: Undo
            </p>
          </div>
        </div>
      )}

      {/* Camera / Vision Error Banner */}
      {(ui.cameraError || ui.visionError) && (
        <div
          role="alert"
          data-testid="camera-error-banner"
          className="pointer-events-auto fixed top-16 left-1/2 z-30 w-[min(92vw,32rem)] -translate-x-1/2 rounded-xl border border-amber-400/30 bg-[#11151D]/92 px-4 py-2 text-center text-xs text-[#F2F5FA] shadow-xl backdrop-blur-md"
        >
          {ui.cameraError || ui.visionError}
        </div>
      )}

      {/* Gentle spacing warning for narrow harp layouts */}
      {spacingCheck?.isTight && !ui.cameraError && (
        <div
          role="status"
          data-testid="narrow-spacing-warning"
          className="pointer-events-none fixed top-19 left-1/2 z-20 w-[min(92vw,26rem)] -translate-x-1/2 rounded-full border border-amber-400/25 bg-[#11151D]/88 px-3.5 py-1 text-center text-[10.5px] text-amber-200 backdrop-blur-md sm:top-14"
        >
          Strings are closely spaced ({Math.round(spacingCheck.spacingPx)}px). Consider fewer strings for comfortable playing.
        </div>
      )}

      {/* Compact Welcome Prompt */}
      {!welcomeDismissed && !cameraActive && !isStudio && (
        <div className="pointer-events-none fixed inset-x-0 bottom-20 z-20 flex justify-center px-4">
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="pointer-events-auto flex max-w-2xl flex-col items-center gap-2 rounded-2xl border border-[#8C96A8]/20 bg-[#11151D]/86 px-5 py-2.5 text-center shadow-2xl backdrop-blur-xl sm:flex-row sm:gap-4 sm:text-left"
          >
            <div className="space-y-0.5">
              <p className="text-xs font-medium text-[#F2F5FA]">
                Sweep across the strings with your fingertip or cursor.
              </p>
              <p className="text-[10px] text-[#8C96A8]">
                Local processing only — no frames leave your browser, no microphone accessed.
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => void handleStartCamera()}
                className="rounded-full bg-[#5DE4FF] px-4 py-1.5 text-xs font-semibold text-[#080A0F] shadow-[0_0_20px_rgba(93,228,255,0.35)] hover:bg-[#82ECFF]"
              >
                Start Camera
              </button>
              <button
                type="button"
                onClick={handleTryPointer}
                className="rounded-full border border-[#8C96A8]/35 bg-white/[0.03] px-4 py-1.5 text-xs font-medium text-[#F2F5FA] hover:border-[#5DE4FF]/60 hover:text-[#5DE4FF]"
              >
                Try with Mouse
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Contextual Toolbar */}
      <footer className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex justify-center px-3 pb-3.5">
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onPointerMove={(e) => e.stopPropagation()}
          className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-2 rounded-2xl border border-[#8C96A8]/20 bg-[#11151D]/86 px-3 py-2 text-[11px] shadow-2xl backdrop-blur-xl"
        >
          {/* Custom Studio Mode Switcher */}
          {isStudio && (
            <>
              <div
                role="tablist"
                aria-label="Custom Studio mode"
                className="flex rounded-full border border-[#8C96A8]/25 bg-[#080A0F]/70 p-0.5"
              >
                {(['create', 'play', 'edit'] as StudioMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    role="tab"
                    data-testid={`studio-mode-${mode}`}
                    aria-selected={ui.studioMode === mode}
                    onClick={() => runtimeRef.current?.setStudioMode(mode)}
                    className={`rounded-full px-3 py-1 font-medium capitalize transition ${
                      ui.studioMode === mode
                        ? mode === 'create'
                          ? 'bg-[#5DE4FF]/25 text-[#5DE4FF]'
                          : mode === 'play'
                            ? 'bg-emerald-400/20 text-emerald-300'
                            : 'bg-[#A78BFA]/25 text-[#A78BFA]'
                        : 'text-[#8C96A8] hover:text-[#F2F5FA]'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
              <span className="hidden h-4 w-px bg-[#8C96A8]/20 sm:inline-block" />
            </>
          )}

          {/* Contextual Studio CREATE controls */}
          {isStudio && ui.studioMode === 'create' ? (
            <>
              <div className="flex rounded-full border border-[#8C96A8]/20 bg-[#080A0F]/60 p-0.5 text-[10.5px]">
                <button
                  type="button"
                  onClick={() => runtimeRef.current?.setCreationTool('one-hand')}
                  className={`rounded-full px-2 py-0.5 ${
                    ui.creationTool === 'one-hand'
                      ? 'bg-[#5DE4FF]/20 text-[#5DE4FF]'
                      : 'text-[#8C96A8]'
                  }`}
                >
                  1-Hand
                </button>
                <button
                  type="button"
                  onClick={() => runtimeRef.current?.setCreationTool('two-hand')}
                  className={`rounded-full px-2 py-0.5 ${
                    ui.creationTool === 'two-hand'
                      ? 'bg-[#5DE4FF]/20 text-[#5DE4FF]'
                      : 'text-[#8C96A8]'
                  }`}
                >
                  2-Hand
                </button>
              </div>

              <select
                aria-label="Tuning mode"
                data-testid="tuning-mode-select"
                value={studioTuning.mode}
                onChange={(e) =>
                  setStudioTuning((t) => ({ ...t, mode: e.target.value as TuningMode }))
                }
                className="rounded-md border border-[#8C96A8]/25 bg-[#080A0F]/80 px-2 py-1 text-[11px]"
              >
                <option value="scale-snap">Scale Snap</option>
                <option value="physical">Physical Length</option>
                <option value="manual">Manual Pitch</option>
              </select>

              {studioTuning.mode === 'scale-snap' && (
                <>
                  <select
                    aria-label="Studio root note"
                    value={studioTuning.rootNote}
                    onChange={(e) =>
                      setStudioTuning((t) => ({ ...t, rootNote: e.target.value as NoteName }))
                    }
                    className="rounded-md border border-[#8C96A8]/25 bg-[#080A0F]/80 px-1.5 py-1 font-mono text-[11px]"
                  >
                    {NOTE_NAMES.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Studio scale"
                    value={studioTuning.scale}
                    onChange={(e) =>
                      setStudioTuning((t) => ({ ...t, scale: e.target.value as ScaleId }))
                    }
                    className="rounded-md border border-[#8C96A8]/25 bg-[#080A0F]/80 px-1.5 py-1 text-[11px]"
                  >
                    {SCALE_LIST.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </>
              )}

              <button
                type="button"
                data-testid="undo-button"
                disabled={ui.undoDepth === 0}
                onClick={() => runtimeRef.current?.undo()}
                className="rounded-full border border-[#8C96A8]/20 px-2.5 py-1 text-[#F2F5FA] disabled:opacity-35"
              >
                Undo
              </button>
              <button
                type="button"
                data-testid="redo-button"
                disabled={ui.redoDepth === 0}
                onClick={() => runtimeRef.current?.redo()}
                className="rounded-full border border-[#8C96A8]/20 px-2.5 py-1 text-[#F2F5FA] disabled:opacity-35"
              >
                Redo
              </button>
              <button
                type="button"
                onClick={() => setShowCalibration(true)}
                className="rounded-full border border-[#8C96A8]/20 px-2.5 py-1 text-[#8C96A8] hover:text-[#F2F5FA]"
              >
                Calibrate
              </button>
            </>
          ) : isStudio && ui.studioMode === 'edit' ? (
            <>
              <button
                type="button"
                data-testid="undo-button"
                disabled={ui.undoDepth === 0}
                onClick={() => runtimeRef.current?.undo()}
                className="rounded-full border border-[#8C96A8]/20 px-2.5 py-1 text-[#F2F5FA] disabled:opacity-35"
              >
                Undo
              </button>
              <button
                type="button"
                data-testid="redo-button"
                disabled={ui.redoDepth === 0}
                onClick={() => runtimeRef.current?.redo()}
                className="rounded-full border border-[#8C96A8]/20 px-2.5 py-1 text-[#F2F5FA] disabled:opacity-35"
              >
                Redo
              </button>
              <button
                type="button"
                disabled={!ui.selectedStringId}
                onClick={() => runtimeRef.current?.duplicateSelectedString()}
                className="rounded-full border border-[#8C96A8]/20 px-2.5 py-1 text-[#F2F5FA] disabled:opacity-35"
              >
                Duplicate
              </button>
              <button
                type="button"
                disabled={!ui.selectedStringId}
                onClick={() => runtimeRef.current?.deleteSelectedString()}
                className="rounded-full border border-rose-400/35 bg-rose-400/10 px-2.5 py-1 text-rose-200 disabled:opacity-35"
              >
                Delete
              </button>
              <button
                type="button"
                disabled={studioStrings.length === 0}
                onClick={() => runtimeRef.current?.clearCustomStrings()}
                className="rounded-full border border-[#8C96A8]/20 px-2.5 py-1 text-[#8C96A8] hover:text-rose-200 disabled:opacity-35"
              >
                Clear All
              </button>
            </>
          ) : (
            <>
              {/* Play Controls (Single String / Virtual Harp / Studio Play) */}
              <div className="flex rounded-full border border-[#8C96A8]/20 bg-[#080A0F]/60 p-0.5">
                <button
                  type="button"
                  onClick={() => {
                    dismissWelcome();
                    if (cameraActive) runtimeRef.current?.setInputMode('camera');
                    else void handleStartCamera();
                  }}
                  className={`rounded-full px-2.5 py-1 transition ${
                    ui.inputMode === 'camera'
                      ? 'bg-[#5DE4FF]/20 text-[#5DE4FF]'
                      : 'text-[#8C96A8] hover:text-[#F2F5FA]'
                  }`}
                >
                  Cam
                </button>
                <button
                  type="button"
                  onClick={handleTryPointer}
                  className={`rounded-full px-2.5 py-1 transition ${
                    ui.inputMode === 'pointer'
                      ? 'bg-[#5DE4FF]/20 text-[#5DE4FF]'
                      : 'text-[#8C96A8] hover:text-[#F2F5FA]'
                  }`}
                >
                  Ptr
                </button>
              </div>

              {!isStudio && (
                <>
                  <select
                    aria-label="Root note"
                    data-testid="root-select"
                    value={config.rootNote}
                    onChange={(e) => updateConfig({ rootNote: e.target.value as NoteName })}
                    className="rounded-md border border-[#8C96A8]/25 bg-[#080A0F]/80 px-2 py-1 font-mono text-[11px]"
                  >
                    {NOTE_NAMES.map((note) => (
                      <option key={note} value={note}>
                        {note}
                      </option>
                    ))}
                  </select>

                  {effectiveInstrument === 'harp' && (
                    <>
                      <select
                        aria-label="Musical scale"
                        data-testid="scale-select"
                        value={config.scale}
                        onChange={(e) => updateConfig({ scale: e.target.value as ScaleId })}
                        className="rounded-md border border-[#8C96A8]/25 bg-[#080A0F]/80 px-2 py-1 text-[11px]"
                      >
                        {SCALE_LIST.map((sc) => (
                          <option key={sc.id} value={sc.id}>
                            {sc.label}
                          </option>
                        ))}
                      </select>

                      <select
                        aria-label="String count"
                        data-testid="string-count-select"
                        value={config.stringCount}
                        onChange={(e) => updateConfig({ stringCount: Number(e.target.value) })}
                        className="rounded-md border border-[#8C96A8]/25 bg-[#080A0F]/80 px-2 py-1 font-mono text-[11px]"
                      >
                        {HARP_STRING_COUNT_PRESETS.map((n) => (
                          <option key={n} value={n}>
                            {n} strings
                          </option>
                        ))}
                      </select>
                    </>
                  )}
                </>
              )}

              <label className="flex items-center gap-1.5 text-[#8C96A8]">
                <span className="sr-only">Master volume</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={config.muted ? 0 : config.volume}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    updateConfig({ volume: v, muted: v === 0 ? config.muted : false });
                  }}
                  aria-label="Master volume"
                  className="air-slider w-18 sm:w-22"
                />
                <span className="w-7 font-mono text-[10px] text-[#F2F5FA] tabular-nums">
                  {config.muted ? '0%' : `${Math.round(config.volume * 100)}%`}
                </span>
              </label>

              <button
                type="button"
                onClick={toggleMuted}
                aria-pressed={config.muted}
                data-testid="mute-button"
                className={`rounded-full border px-2.5 py-1 transition ${
                  config.muted
                    ? 'border-[#A78BFA]/60 bg-[#A78BFA]/20 text-[#A78BFA]'
                    : 'border-[#8C96A8]/20 bg-white/[0.02] text-[#8C96A8] hover:text-[#F2F5FA]'
                }`}
              >
                {config.muted ? 'Muted' : 'Mute'}
              </button>

              <button
                type="button"
                onClick={() => runtimeRef.current?.silenceAll()}
                data-testid="silence-button"
                className="rounded-full border border-[#8C96A8]/20 bg-white/[0.02] px-2.5 py-1 text-[#8C96A8] hover:text-[#F2F5FA]"
              >
                Silence
              </button>

              <button
                type="button"
                onClick={handleToggleFullscreen}
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                className="hidden rounded-full border border-[#8C96A8]/20 bg-white/[0.02] px-2.5 py-1 text-[#8C96A8] hover:text-[#F2F5FA] sm:inline-block"
              >
                {isFullscreen ? 'Exit FS' : 'Full'}
              </button>
            </>
          )}
        </div>
      </footer>

      {/* Properties Inspector (Edit Mode when a string is selected) */}
      {selectedString && !showSettings && (
        <StringPropertiesPanel
          str={selectedString}
          referenceFrequencyHz={studioTuning.referenceFrequencyHz}
          onChange={(patch) => runtimeRef.current?.updateCustomString(selectedString.id, patch)}
          onDuplicate={() => runtimeRef.current?.duplicateSelectedString()}
          onDelete={() => runtimeRef.current?.deleteSelectedString()}
        />
      )}

      {/* Settings Panel */}
      {showSettings && (
        <SettingsPanel
          config={config}
          onUpdateConfig={updateConfig}
          onUpdateVisual={updateVisual}
          onToggleDiagnostics={toggleDiagnostics}
          onResetDefaults={() => {
            resetDefaults();
            runtimeRef.current?.reset();
          }}
          onClose={() => setShowSettings(false)}
          showDiagnostics={showDiagnostics}
        />
      )}

      {/* Diagnostics Overlay */}
      {showDiagnostics && (
        <DiagnosticsOverlay runtime={runtimeInstance} onClose={toggleDiagnostics} />
      )}

      {/* Instrument Library Modal */}
      {showLibrary && (
        <StudioLibraryModal
          instruments={savedInstruments}
          activeId={studioId}
          onRefresh={refreshLibrary}
          onLoad={handleLoadInstrument}
          onNewBlank={handleNewBlank}
          onSaveCurrentAs={handleSaveCurrent}
          onClose={() => setShowLibrary(false)}
        />
      )}

      {/* Gesture Calibration Dialog */}
      {showCalibration && (
        <CalibrationPanel
          runtime={runtimeInstance}
          onClose={() => setShowCalibration(false)}
        />
      )}
    </div>
  );
}
