import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { HarmoniumDiagnostics } from '@/instruments/harmonium/components/HarmoniumDiagnostics';
import { HarmoniumKeyboard } from '@/instruments/harmonium/components/HarmoniumKeyboard';
import { HarmoniumSettingsDrawer } from '@/instruments/harmonium/components/HarmoniumSettingsDrawer';
import { HarmoniumEngine } from '@/instruments/harmonium/engine/HarmoniumEngine';
import { PRACTICE_EXERCISES, type PracticeState } from '@/instruments/harmonium/engine/practice';
import {
  getAllPresets,
  loadHarmoniumConfig,
  loadUserPresets,
  saveHarmoniumConfig,
  saveUserPresets,
} from '@/instruments/harmonium/engine/storage';
import { codeToShortLabel } from '@/instruments/harmonium/presets/presets';
import {
  midiToSargam,
  midiToWesternLabel,
} from '@/instruments/harmonium/tuning/sargam';
import type {
  BellowsMode,
  DroneName,
  HarmoniumConfiguration,
  HarmoniumPreset,
  LidAvailability,
  NotationMode,
  PracticeModeId,
  RegisterType,
} from '@/instruments/harmonium/types';
import { NOTE_NAMES } from '@/music/theory';

interface HarmoniumViewProps {
  onSelectInstrument: (id: 'single' | 'harp' | 'custom' | 'harmonium') => void;
}

const STOP_LABELS: Record<RegisterType, { title: string; sub: string }> = {
  bass: { title: 'Bass', sub: '−1 Oct' },
  male: { title: 'Male', sub: 'Main' },
  female: { title: 'Female', sub: '+1 Oct' },
};

/**
 * Handcrafted digital Indian Harmonium.
 * Completely independent of webcam/microphone/PixiJS string collision.
 */
export function HarmoniumView({ onSelectInstrument }: HarmoniumViewProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<HarmoniumEngine | null>(null);
  const [config, setConfig] = useState<HarmoniumConfiguration>(() => loadHarmoniumConfig());
  const [engineInstance, setEngineInstance] = useState<HarmoniumEngine | null>(null);
  const [userPresets, setUserPresets] = useState<HarmoniumPreset[]>(() => loadUserPresets());
  const [activeNotes, setActiveNotes] = useState<number[]>([]);
  const [showSettings, setShowSettings] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [audioStatus, setAudioStatus] = useState<string>('idle');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [lidAvail, setLidAvail] = useState<LidAvailability>({
    status: 'native-unavailable',
    message: 'Click Physical Lid to probe optional macOS companion sensor.',
  });
  const [practiceId, setPracticeId] = useState<PracticeModeId>('free');
  const [practiceState, setPracticeState] = useState<PracticeState>({
    exerciseId: 'free',
    stepIndex: 0,
    completed: false,
    lastFeedback: null,
    mistakes: 0,
  });

  // High-frequency DOM refs updated directly outside React render cycle (~20 Hz)
  const pressureFillRef = useRef<HTMLDivElement | null>(null);
  const pressureTextRef = useRef<HTMLSpanElement | null>(null);
  const airFillRef = useRef<HTMLDivElement | null>(null);
  const bellowsPleatsRef = useRef<HTMLDivElement | null>(null);
  const freqHzRef = useRef<HTMLSpanElement | null>(null);
  const freqNoteRef = useRef<HTMLSpanElement | null>(null);
  const dragLastYRef = useRef<number | null>(null);
  const dragCompRef = useRef<number>(0.3);

  const updateConfig = (patch: Partial<HarmoniumConfiguration>) => {
    setConfig((prev) => {
      const next = { ...prev, ...patch };
      saveHarmoniumConfig(next);
      return next;
    });
  };

  // Mount headless HarmoniumEngine once (StrictMode-safe).
  useEffect(() => {
    const engine = new HarmoniumEngine(config);
    engineRef.current = engine;
    const mountTimer = window.setTimeout(() => setEngineInstance(engine), 0);

    const unsubNotes = engine.onActiveNotes(setActiveNotes);
    const unsubShortcuts = engine.onConfigShortcut((patch) => {
      setConfig((prev) => {
        const next = { ...prev, ...patch };
        saveHarmoniumConfig(next);
        return next;
      });
    });
    const unsubNoteEv = engine.onNoteEvent((ev) => {
      if (ev.type === 'note-on') {
        setPracticeState(engine.practice.getState());
      }
    });
    const unsubSnap = engine.onSnapshot((snap) => {
      setAudioStatus(snap.audioStatus);
      setLidAvail(snap.lidAvailability);
      const pPct = Math.round(snap.bellows.pressure * 100);
      const aPct = Math.round(snap.bellows.airAmount * 100);
      if (pressureFillRef.current) pressureFillRef.current.style.width = `${pPct}%`;
      if (pressureTextRef.current) pressureTextRef.current.textContent = `${pPct}%`;
      if (airFillRef.current) airFillRef.current.style.width = `${aPct}%`;
      if (bellowsPleatsRef.current && !config.reducedMotion) {
        const scaleY = 0.65 + (1 - snap.bellows.compression) * 0.5;
        bellowsPleatsRef.current.style.transform = `scaleY(${scaleY.toFixed(3)})`;
      }
      if (freqHzRef.current) {
        freqHzRef.current.textContent =
          snap.detectedFrequencyHz !== null
            ? `${snap.detectedFrequencyHz.toFixed(1)} Hz`
            : '— Hz';
      }
      if (freqNoteRef.current) {
        freqNoteRef.current.textContent =
          snap.activeNotes.length > 0
            ? midiToSargam(snap.activeNotes[snap.activeNotes.length - 1]!, config.tonicMidi).display
            : '--';
      }
    });

    void engine.mount();

    const onKeyDiag = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.code === 'KeyD' && (e.metaKey || e.ctrlKey || e.shiftKey)) {
        // Leave normal KeyD reserved for musical note E4!
        e.preventDefault();
        setShowDiagnostics((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDiag);

    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);

    return () => {
      window.clearTimeout(mountTimer);
      window.removeEventListener('keydown', onKeyDiag);
      document.removeEventListener('fullscreenchange', onFs);
      unsubNotes();
      unsubShortcuts();
      unsubNoteEv();
      unsubSnap();
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    engineRef.current?.applyConfig(config);
  }, [config]);

  const handleSelectBellowsMode = async (mode: BellowsMode) => {
    updateConfig({ bellowsMode: mode });
    if (mode === 'physical-lid') {
      const res = await engineRef.current?.enablePhysicalLid();
      if (res) setLidAvail(res);
    } else {
      engineRef.current?.disablePhysicalLid();
    }
  };

  const handleSelectPractice = (id: PracticeModeId) => {
    setPracticeId(id);
    engineRef.current?.practice.setExercise(id);
    setPracticeState(
      engineRef.current?.practice.getState() ?? {
        exerciseId: id,
        stepIndex: 0,
        completed: false,
        lastFeedback: null,
        mistakes: 0,
      },
    );
  };

  const handleBellowsPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    void engineRef.current?.ensureAudio();
    if (config.bellowsMode !== 'virtual') {
      updateConfig({ bellowsMode: 'virtual' });
    }
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragLastYRef.current = e.clientY;
  };

  const handleBellowsPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragLastYRef.current === null) return;
    const dy = dragLastYRef.current - e.clientY; // drag up = compress
    dragLastYRef.current = e.clientY;
    const deltaNorm = dy / 140;
    dragCompRef.current = Math.max(0.05, Math.min(0.95, dragCompRef.current + deltaNorm));
    engineRef.current?.handleVirtualBellowsDrag(deltaNorm, dragCompRef.current);
  };

  const handleBellowsPointerUp = () => {
    dragLastYRef.current = null;
  };

  const handleApplyPreset = (preset: HarmoniumPreset) => {
    updateConfig({
      presetId: preset.id,
      registers: {
        bass: { ...preset.registers.bass },
        male: { ...preset.registers.male },
        female: { ...preset.registers.female },
      },
      couplerEnabled: preset.couplerEnabled,
      attackTime: preset.attackTime,
      releaseTime: preset.releaseTime,
      automaticPressure: preset.automaticPressure,
    });
  };

  const handleSaveUserPreset = (name: string) => {
    const preset: HarmoniumPreset = {
      id: `user-${Date.now().toString(36)}`,
      name,
      description: 'Custom user preset',
      builtIn: false,
      registers: {
        bass: { ...config.registers.bass },
        male: { ...config.registers.male },
        female: { ...config.registers.female },
      },
      couplerEnabled: config.couplerEnabled,
      attackTime: config.attackTime,
      releaseTime: config.releaseTime,
      automaticPressure: config.automaticPressure,
    };
    const next = [...userPresets, preset];
    setUserPresets(next);
    saveUserPresets(next);
    updateConfig({ presetId: preset.id });
  };

  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement && rootRef.current?.requestFullscreen) {
      void rootRef.current.requestFullscreen().catch(() => undefined);
    } else if (document.fullscreenElement && document.exitFullscreen) {
      void document.exitFullscreen().catch(() => undefined);
    }
  };

  const allRegistersDisabled =
    !config.registers.bass.enabled &&
    !config.registers.male.enabled &&
    !config.registers.female.enabled;

  const activeExercise = PRACTICE_EXERCISES.find((e) => e.id === practiceId) ?? PRACTICE_EXERCISES[0]!;
  const expectedOffset =
    !practiceState.completed && activeExercise.offsets.length > 0
      ? activeExercise.offsets[practiceState.stepIndex]
      : undefined;
  const expectedMidi = expectedOffset !== undefined ? config.tonicMidi + expectedOffset : null;

  const expectedKeyCode =
    expectedMidi !== null
      ? Object.entries(config.keyMap).find(
          ([, semi]) =>
            60 + config.octaveShift * 12 + config.transposeSemitones + semi === expectedMidi,
        )?.[0]
      : undefined;

  const allPresets = getAllPresets(userPresets);
  const activePreset = allPresets.find((p) => p.id === config.presetId) ?? allPresets[0]!;
  const activeDronesCount = (['Sa', 'Pa', 'Ma', 'Ni'] as DroneName[]).filter(
    (d) => config.drones[d].enabled,
  ).length;
  const totalPracticeSteps = activeExercise.offsets.length;

  return (
    <div
      ref={rootRef}
      data-testid="harmonium-view"
      className="studio-scroll relative flex h-full w-full flex-col justify-between overflow-x-hidden overflow-y-auto bg-[#100F0E] text-[#F3ECE1]"
      style={{
        backgroundImage:
          'radial-gradient(ellipse at 50% 28%, rgba(103, 65, 43, 0.24) 0%, rgba(16, 15, 14, 0.98) 68%)',
      }}
    >
      {/* Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#CBA66B]/15 bg-[#16100c]/80 px-4 py-3 backdrop-blur-md">
        <div className="flex items-center gap-2.5">
          <span className="inline-block h-4 w-[2px] rounded-full bg-[#CBA66B] shadow-[0_0_10px_rgba(203,166,107,0.75)]" />
          <span className="text-xs font-semibold tracking-[0.14em] uppercase sm:text-sm">
            AirStrings
          </span>
          {/* Live Sound Frequency Pill */}
          <div
            data-testid="harmonium-freq-meter"
            className="flex items-center gap-2 rounded-full border border-[#CBA66B]/25 bg-black/35 px-2.5 py-0.5 font-mono text-[10.5px]"
          >
            <span ref={freqNoteRef} className="w-6 text-center font-bold text-[#EBC580]">
              --
            </span>
            <span className="h-3 w-px bg-[#CBA66B]/25" />
            <span ref={freqHzRef} className="w-15 text-right tabular-nums text-[#F3ECE1]">
              — Hz
            </span>
          </div>
        </div>

        {/* Instrument Selector */}
        <nav
          aria-label="Instrument selector"
          className="flex items-center rounded-full border border-[#CBA66B]/25 bg-black/40 p-0.5 text-[11px]"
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
              aria-pressed={id === 'harmonium'}
              onClick={() => onSelectInstrument(id)}
              className={`rounded-full px-2.5 py-1 transition ${
                id === 'harmonium'
                  ? 'bg-[#CBA66B]/25 text-[#EBC580]'
                  : 'text-[#b7a182] hover:text-[#F3ECE1]'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        {/* Right Controls */}
        <div className="flex items-center gap-1.5 text-[11px]">
          <span className="hidden rounded-full border border-[#CBA66B]/20 bg-black/30 px-2.5 py-1 text-[#d7c6b0] lg:inline-block">
            {activePreset.name}
          </span>
          <button
            type="button"
            onClick={() => void engineRef.current?.ensureAudio()}
            className="flex items-center gap-1.5 rounded-full border border-[#CBA66B]/25 bg-black/35 px-2.5 py-1 text-[#d7c6b0] hover:text-[#F3ECE1]"
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                audioStatus === 'ready'
                  ? 'bg-[#EBC580] shadow-[0_0_8px_rgba(235,197,128,0.8)]'
                  : 'bg-[#8C96A8]/50'
              }`}
            />
            <span>{audioStatus === 'ready' ? 'Audio' : 'Enable Audio'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowDiagnostics((v) => !v)}
            className="rounded-full border border-[#CBA66B]/20 bg-black/35 px-2.5 py-1 text-[#b7a182] hover:text-[#F3ECE1]"
          >
            Diag
          </button>
          <button
            type="button"
            data-testid="harmonium-settings-button"
            onClick={() => setShowSettings((v) => !v)}
            className={`rounded-full border px-2.5 py-1 transition ${
              showSettings
                ? 'border-[#EBC580] bg-[#CBA66B]/20 text-[#EBC580]'
                : 'border-[#CBA66B]/25 bg-black/35 text-[#F3ECE1]'
            }`}
          >
            Settings
          </button>
          <button
            type="button"
            onClick={handleToggleFullscreen}
            className="hidden rounded-full border border-[#CBA66B]/20 bg-black/35 px-2.5 py-1 text-[#b7a182] hover:text-[#F3ECE1] sm:inline-block"
          >
            {isFullscreen ? 'Exit' : 'Full'}
          </button>
        </div>
      </header>

      {/* Main Harmonium Stage */}
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-center justify-center gap-3 px-3 py-4 sm:px-6">
        {/* Contextual Notices */}
        {allRegistersDisabled && (
          <div
            role="status"
            data-testid="all-registers-disabled-warning"
            className="rounded-full border border-amber-400/35 bg-[#2a1a10] px-4 py-1 text-xs text-amber-200"
          >
            All reed registers (Bass / Male / Female) are pushed in. Pull a stop to produce sound.
          </div>
        )}

        {config.bellowsMode === 'physical-lid' && (
          <div
            role="status"
            data-testid="physical-lid-notice"
            className="flex max-w-2xl flex-wrap items-center justify-center gap-2 rounded-xl border border-[#CBA66B]/30 bg-[#22160f]/92 px-4 py-2 text-center text-[11px] text-[#e6d5bc]"
          >
            <span>
              <strong>Lid Sensor ({lidAvail.status}):</strong> {lidAvail.message}
            </span>
            <span className="text-[10px] italic text-[#c7b396]">
              Use gentle display adjustments only. Automatic bellows are recommended for extended playing.
            </span>
            {lidAvail.status !== 'ready' && (
              <button
                type="button"
                onClick={() => void handleSelectBellowsMode('automatic')}
                className="rounded-full bg-[#CBA66B] px-2.5 py-0.5 text-[10px] font-semibold text-[#1a120e]"
              >
                Use Auto Bellows
              </button>
            )}
          </div>
        )}

        {/* Practice Mode Banner */}
        {practiceId !== 'free' && (
          <div
            data-testid="practice-banner"
            className="flex flex-wrap items-center justify-center gap-3 rounded-full border border-[#CBA66B]/35 bg-[#1f150f]/90 px-4 py-1.5 text-xs"
          >
            <span className="font-semibold text-[#EBC580]">
              {PRACTICE_EXERCISES.find((e) => e.id === practiceId)?.name}
            </span>
            {practiceState.completed ? (
              <span className="text-emerald-300">
                Complete! ({practiceState.mistakes} mistakes)
              </span>
            ) : expectedMidi !== null ? (
              <span>
                Play:{' '}
                <strong className="text-[#EBC580]">
                  {midiToSargam(expectedMidi, config.tonicMidi).display}
                </strong>{' '}
                ({midiToWesternLabel(expectedMidi)})
                {expectedKeyCode ? (
                  <span className="ml-1 rounded border border-[#CBA66B]/40 bg-black/35 px-1.5 py-0.5 font-mono text-[10px]">
                    {codeToShortLabel(expectedKeyCode)}
                  </span>
                ) : null}
              </span>
            ) : null}
            <span className="font-mono text-[10px] text-[#c7b396]">
              {Math.min(practiceState.stepIndex, totalPracticeSteps)}/{totalPracticeSteps}
            </span>
            <button
              type="button"
              onClick={() => handleSelectPractice(practiceId)}
              className="text-[10.5px] text-[#EBC580] underline"
            >
              Restart
            </button>
          </div>
        )}

        {/* Handcrafted Wooden Harmonium Body */}
        <section
          aria-label="Virtual Indian Harmonium"
          className="w-full rounded-[22px] border-2 border-[#CBA66B]/40 p-3 shadow-[0_28px_70px_rgba(0,0,0,0.75),inset_0_2px_0_rgba(235,197,128,0.28)] sm:p-5"
          style={{
            background:
              'linear-gradient(175deg, #67412B 0%, #4b2d1f 28%, #352018 75%, #24140e 100%)',
          }}
        >
          {/* Upper Region: Decorative Air Grille + Brass Pull Stops + Pressure Gauge */}
          <div className="mb-3 flex flex-col gap-3 rounded-xl border border-[#CBA66B]/25 bg-[#22140d]/70 p-3 shadow-[inset_0_4px_12px_rgba(0,0,0,0.55)] lg:flex-row lg:items-center lg:justify-between">
            {/* Register Stops + Coupler */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                {(['bass', 'male', 'female'] as RegisterType[]).map((reg) => {
                  const on = config.registers[reg].enabled;
                  return (
                    <button
                      key={reg}
                      type="button"
                      data-testid={`stop-${reg}`}
                      aria-pressed={on}
                      onClick={() =>
                        updateConfig({
                          registers: {
                            ...config.registers,
                            [reg]: { ...config.registers[reg], enabled: !on },
                          },
                        })
                      }
                      className="group flex flex-col items-center gap-1 focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#EBC580]"
                    >
                      <span
                        className={`flex h-9 w-9 items-center justify-center rounded-full border-2 transition-all duration-150 ${
                          on
                            ? 'translate-y-[-3px] scale-105 border-[#EBC580] bg-gradient-to-br from-[#f0d69b] via-[#CBA66B] to-[#8f6d34] shadow-[0_6px_14px_rgba(0,0,0,0.6),0_0_12px_rgba(235,197,128,0.4)]'
                            : 'border-[#5a4128] bg-gradient-to-br from-[#473326] to-[#1e1510] shadow-[inset_0_2px_6px_rgba(0,0,0,0.7)]'
                        }`}
                      >
                        <span
                          className={`h-2.5 w-2.5 rounded-full ${
                            on ? 'bg-[#352018]' : 'bg-[#67412B]/60'
                          }`}
                        />
                      </span>
                      <span className="text-[9.5px] font-semibold tracking-wider text-[#e6d5bc] uppercase">
                        {STOP_LABELS[reg].title}
                      </span>
                      <span className="text-[8px] text-[#b7a182]">{STOP_LABELS[reg].sub}</span>
                    </button>
                  );
                })}

                {/* Coupler Knob */}
                <button
                  type="button"
                  data-testid="stop-coupler"
                  aria-pressed={config.couplerEnabled}
                  onClick={() => updateConfig({ couplerEnabled: !config.couplerEnabled })}
                  className="ml-1 flex flex-col items-center gap-1 focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#EBC580]"
                >
                  <span
                    className={`flex h-8 w-8 items-center justify-center rounded-full border-2 transition-all duration-150 ${
                      config.couplerEnabled
                        ? 'translate-y-[-2px] border-[#EBC580] bg-[#CBA66B] text-[#1f130c] shadow-[0_4px_12px_rgba(235,197,128,0.35)]'
                        : 'border-[#5a4128] bg-[#241912] text-[#a8957c]'
                    }`}
                  >
                    <span className="font-mono text-[9px] font-bold">+8</span>
                  </span>
                  <span className="text-[9.5px] font-semibold tracking-wider text-[#e6d5bc] uppercase">
                    Coupler
                  </span>
                  <span className="text-[8px] text-[#b7a182]">Octave</span>
                </button>
              </div>
            </div>

            {/* Decorative Pierced Brass Grille + Live Air Gauge */}
            <div className="flex flex-1 flex-col items-center justify-center gap-1.5 px-2">
              <div
                aria-hidden="true"
                className="flex h-6 w-full max-w-xs items-center justify-evenly rounded-md border border-[#CBA66B]/30 bg-[#140d09]/85 px-2"
              >
                {Array.from({ length: 14 }).map((_, i) => (
                  <span
                    key={i}
                    className="h-3.5 w-1.5 rounded-full bg-gradient-to-b from-[#CBA66B]/45 to-[#352018]/90"
                  />
                ))}
              </div>
              <div className="flex w-full max-w-xs items-center gap-2 font-mono text-[9.5px] text-[#d7c6b0]">
                <span className="uppercase tracking-wider text-[#CBA66B]">Air</span>
                <div className="relative h-2 flex-1 overflow-hidden rounded-full border border-[#CBA66B]/30 bg-black/50">
                  <div
                    ref={airFillRef}
                    className="absolute inset-y-0 left-0 w-[72%] bg-[#946441]/55"
                  />
                  <div
                    ref={pressureFillRef}
                    className="absolute inset-y-0 left-0 w-[74%] rounded-full bg-gradient-to-r from-[#946441] via-[#CBA66B] to-[#EBC580]"
                  />
                </div>
                <span ref={pressureTextRef} className="w-8 text-right tabular-nums text-[#EBC580]">
                  74%
                </span>
              </div>
            </div>

            {/* Drone Stops */}
            <div className="flex items-center gap-2">
              {(['Sa', 'Pa', 'Ma', 'Ni'] as DroneName[]).map((d) => {
                const on = config.drones[d].enabled;
                return (
                  <button
                    key={d}
                    type="button"
                    data-testid={`drone-${d}`}
                    aria-pressed={on}
                    onClick={() =>
                      updateConfig({
                        drones: {
                          ...config.drones,
                          [d]: { ...config.drones[d], enabled: !on },
                        },
                      })
                    }
                    className="flex flex-col items-center gap-1 focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#EBC580]"
                  >
                    <span
                      className={`flex h-7 w-7 items-center justify-center rounded-full border transition-all ${
                        on
                          ? 'translate-y-[-2px] border-[#EBC580] bg-[#CBA66B] text-[#21150e] shadow-[0_0_10px_rgba(235,197,128,0.45)]'
                          : 'border-[#5a4128] bg-[#241912] text-[#a8957c]'
                      }`}
                    >
                      <span className="text-[10px] font-bold">{d}</span>
                    </span>
                    <span className="text-[8px] text-[#b7a182]">Drone</span>
                  </button>
                );
              })}
              {activeDronesCount > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    updateConfig({
                      drones: {
                        Sa: { ...config.drones.Sa, enabled: false },
                        Pa: { ...config.drones.Pa, enabled: false },
                        Ma: { ...config.drones.Ma, enabled: false },
                        Ni: { ...config.drones.Ni, enabled: false },
                      },
                    })
                  }
                  className="rounded border border-[#CBA66B]/30 px-1.5 py-0.5 text-[9px] text-[#e6d5bc]"
                >
                  Off
                </button>
              )}
            </div>
          </div>

          {/* Central Region: Realistic Interactive Keyboard */}
          <HarmoniumKeyboard
            config={config}
            activeNotes={activeNotes}
            expectedMidi={expectedMidi}
            onNoteOn={(midi, src, id) => engineRef.current?.triggerNoteOn(midi, src, id)}
            onNoteOff={(src, id) => engineRef.current?.triggerNoteOff(src, id)}
          />

          {/* Lower Region: Animated Pleated Bellows & Drag Handle */}
          <div className="mt-3 flex flex-col items-center">
            <div
              data-testid="virtual-bellows"
              aria-label="Virtual bellows drag handle"
              onPointerDown={handleBellowsPointerDown}
              onPointerMove={handleBellowsPointerMove}
              onPointerUp={handleBellowsPointerUp}
              onPointerCancel={handleBellowsPointerUp}
              className="group relative flex h-14 w-full max-w-2xl cursor-ns-resize touch-none flex-col items-center justify-center overflow-hidden rounded-xl border border-[#CBA66B]/35 bg-[#190f0a] shadow-[inset_0_4px_14px_rgba(0,0,0,0.75)]"
            >
              <div
                ref={bellowsPleatsRef}
                className="flex h-full w-full flex-col justify-between px-4 py-1.5 transition-transform duration-75"
              >
                {Array.from({ length: 4 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-1.5 w-full rounded-full bg-gradient-to-r from-[#24160f] via-[#7c5136] to-[#24160f] shadow-[0_1px_2px_rgba(0,0,0,0.85)]"
                  />
                ))}
              </div>
              <div className="pointer-events-none absolute flex items-center gap-2 rounded-full border border-[#CBA66B]/40 bg-[#1a110c]/85 px-3 py-0.5 text-[10px] tracking-wider text-[#EBC580] uppercase">
                <span>
                  {config.bellowsMode === 'automatic'
                    ? 'Auto Bellows'
                    : config.bellowsMode === 'keyboard'
                      ? 'Press Space to Pump'
                      : config.bellowsMode === 'virtual'
                        ? 'Drag Up/Down to Pump'
                        : 'Physical Lid Mode'}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Active Notes Display */}
        {config.showActiveNote && (
          <div className="flex min-h-6 items-center gap-2 font-mono text-xs text-[#e6d5bc]">
            {activeNotes.length === 0 ? (
              <span className="text-[11px] text-[#a8957c]">
                Press laptop keys A–&apos; (white) · W E T Y U O P (black) · Space to pump · Esc silence
              </span>
            ) : (
              activeNotes.map((m) => (
                <span
                  key={m}
                  className="rounded-full border border-[#CBA66B]/45 bg-[#CBA66B]/15 px-2.5 py-0.5 text-[11px] text-[#EBC580]"
                >
                  {midiToSargam(m, config.tonicMidi).display} · {midiToWesternLabel(m)}
                </span>
              ))
            )}
          </div>
        )}
      </main>

      {/* Bottom Control Bar */}
      <footer className="flex flex-wrap items-center justify-center gap-2 border-t border-[#CBA66B]/15 bg-[#16100c]/88 px-3 py-2.5 text-[11px] backdrop-blur-md">
        {/* Bellows Mode */}
        <div
          role="radiogroup"
          aria-label="Bellows mode"
          className="flex rounded-full border border-[#CBA66B]/25 bg-black/40 p-0.5"
        >
          {(
            [
              ['automatic', 'Auto'],
              ['keyboard', 'Space'],
              ['virtual', 'Drag'],
              ['physical-lid', 'Lid'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              data-testid={`bellows-mode-${id}`}
              aria-pressed={config.bellowsMode === id}
              onClick={() => void handleSelectBellowsMode(id)}
              className={`rounded-full px-2.5 py-1 transition ${
                config.bellowsMode === id
                  ? 'bg-[#CBA66B]/25 text-[#EBC580]'
                  : 'text-[#b7a182] hover:text-[#F3ECE1]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Tonic (Sa) */}
        <label className="flex items-center gap-1 text-[#b7a182]">
          <span>Sa</span>
          <select
            aria-label="Tonic Sa"
            data-testid="harmonium-tonic-select"
            value={config.tonicMidi}
            onChange={(e) => updateConfig({ tonicMidi: Number(e.target.value) })}
            className="rounded border border-[#CBA66B]/25 bg-black/50 px-1.5 py-1 font-mono text-[#F3ECE1]"
          >
            {NOTE_NAMES.map((name, pc) => (
              <option key={name} value={60 + pc}>
                {name}4
              </option>
            ))}
          </select>
        </label>

        {/* Octave */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => updateConfig({ octaveShift: Math.max(-2, config.octaveShift - 1) })}
            className="rounded border border-[#CBA66B]/25 px-2 py-0.5 font-mono"
            title="Octave down (Z)"
          >
            −
          </button>
          <span className="w-10 text-center font-mono text-[10.5px] text-[#EBC580]">
            Oct {config.octaveShift >= 0 ? `+${config.octaveShift}` : config.octaveShift}
          </span>
          <button
            type="button"
            onClick={() => updateConfig({ octaveShift: Math.min(2, config.octaveShift + 1) })}
            className="rounded border border-[#CBA66B]/25 px-2 py-0.5 font-mono"
            title="Octave up (X)"
          >
            +
          </button>
        </div>

        {/* Volume */}
        <label className="flex items-center gap-1.5">
          <span className="sr-only">Volume</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={config.muted ? 0 : config.masterVolume}
            onChange={(e) =>
              updateConfig({ masterVolume: Number(e.target.value), muted: false })
            }
            className="air-slider w-18"
          />
          <span className="w-7 font-mono text-[10px] tabular-nums">
            {config.muted ? '0%' : `${Math.round(config.masterVolume * 100)}%`}
          </span>
        </label>

        {/* Hints */}
        <button
          type="button"
          onClick={() => updateConfig({ showKeyboardHints: !config.showKeyboardHints })}
          aria-pressed={config.showKeyboardHints}
          className={`rounded-full border px-2.5 py-1 ${
            config.showKeyboardHints
              ? 'border-[#CBA66B]/45 bg-[#CBA66B]/15 text-[#EBC580]'
              : 'border-[#CBA66B]/20 text-[#b7a182]'
          }`}
        >
          Hints
        </button>

        {/* Notation */}
        <select
          aria-label="Notation mode"
          data-testid="harmonium-notation-select"
          value={config.notationMode}
          onChange={(e) => updateConfig({ notationMode: e.target.value as NotationMode })}
          className="rounded border border-[#CBA66B]/25 bg-black/50 px-2 py-1 text-[#F3ECE1]"
        >
          <option value="both">Sargam + West</option>
          <option value="sargam">Sargam</option>
          <option value="western">Western</option>
          <option value="hidden">Clean</option>
        </select>

        {/* Practice Mode */}
        <select
          aria-label="Practice mode"
          data-testid="harmonium-practice-select"
          value={practiceId}
          onChange={(e) => handleSelectPractice(e.target.value as PracticeModeId)}
          className="rounded border border-[#CBA66B]/25 bg-black/50 px-2 py-1 text-[#F3ECE1]"
        >
          {PRACTICE_EXERCISES.map((ex) => (
            <option key={ex.id} value={ex.id}>
              {ex.name}
            </option>
          ))}
        </select>

        {/* Mute & Silence */}
        <button
          type="button"
          data-testid="harmonium-mute-button"
          onClick={() => updateConfig({ muted: !config.muted })}
          className={`rounded-full border px-2.5 py-1 ${
            config.muted
              ? 'border-rose-400/50 bg-rose-400/15 text-rose-200'
              : 'border-[#CBA66B]/20 text-[#b7a182]'
          }`}
        >
          {config.muted ? 'Muted' : 'Mute'}
        </button>
        <button
          type="button"
          data-testid="harmonium-silence-button"
          onClick={() => engineRef.current?.panic()}
          className="rounded-full border border-[#CBA66B]/25 px-2.5 py-1 text-[#d7c6b0] hover:text-[#F3ECE1]"
        >
          Silence
        </button>
      </footer>

      {/* Settings Drawer */}
      {showSettings && (
        <HarmoniumSettingsDrawer
          config={config}
          presets={allPresets}
          lidAvailability={lidAvail}
          onUpdate={updateConfig}
          onApplyPreset={handleApplyPreset}
          onSaveUserPreset={handleSaveUserPreset}
          onReset={() => {
            engineRef.current?.disablePhysicalLid();
            const def = loadHarmoniumConfig({ getItem: () => null });
            setConfig(def);
            saveHarmoniumConfig(def);
          }}
          onClose={() => setShowSettings(false)}
          showDiagnostics={showDiagnostics}
          onToggleDiagnostics={() => setShowDiagnostics((v) => !v)}
        />
      )}

      {/* Diagnostics Overlay */}
      {showDiagnostics && (
        <HarmoniumDiagnostics
          engine={engineInstance}
          onClose={() => setShowDiagnostics(false)}
        />
      )}
    </div>
  );
}
