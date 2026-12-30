import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  InstrumentWorkspaceFrame,
  type WorkspaceMode,
} from '@/components/instruments/InstrumentWorkspaceFrame';
import { isEditableTarget } from '@/instruments/harmonium/keyboard/keyOwnership';
import { buildKalimbaLayout } from '@/instruments/kalimba/kalimbaLayout';
import { KalimbaAudioEngine } from '@/instruments/kalimba/KalimbaAudioEngine';

const KALIMBA_EXERCISES = [
  { id: 'center', title: 'Find Center & Alternate Thumbs', midis: [60, 62, 64, 65, 67, 69, 71, 72] },
  { id: 'thirds', title: 'Alternating Thumb Intervals', midis: [60, 64, 62, 65, 64, 67, 65, 69] },
  { id: 'upper', title: 'Bright Upper Tines', midis: [72, 74, 76, 79, 76, 74, 72] },
] as const;

export function KalimbaView() {
  const audioRef = useRef<KalimbaAudioEngine | null>(null);
  const [mode, setMode] = useState<WorkspaceMode>('play');
  const [transpose, setTranspose] = useState(0);
  const [sustainSec, setSustainSec] = useState(1.9);
  const [showKeys, setShowKeys] = useState(true);
  const [activeTines, setActiveTines] = useState<Record<number, boolean>>({});
  const [exerciseIdx, setExerciseIdx] = useState(0);
  const [stepIdx, setStepIdx] = useState(0);

  const tines = useMemo(() => buildKalimbaLayout(transpose), [transpose]);
  const activeEx = KALIMBA_EXERCISES[exerciseIdx]!;
  const targetMidi = mode === 'learn' ? activeEx.midis[stepIdx] ?? null : null;

  useEffect(() => {
    const engine = new KalimbaAudioEngine();
    audioRef.current = engine;
    return () => {
      engine.dispose();
      audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    audioRef.current?.setSustainSec(sustainSec);
  }, [sustainSec]);

  const pluckTine = useCallback(
    (index: number, midi: number) => {
      audioRef.current?.pluck(midi, 0.85);
      setActiveTines((prev) => ({ ...prev, [index]: true }));
      window.setTimeout(() => {
        setActiveTines((prev) => ({ ...prev, [index]: false }));
      }, 240);
      if (mode === 'learn' && targetMidi === midi) {
        setStepIdx((s) => (s + 1) % activeEx.midis.length);
      }
    },
    [mode, targetMidi, activeEx.midis.length],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const t = tines.find((item) => item.keyCode === e.code);
      if (t) {
        e.preventDefault();
        pluckTine(t.index, t.midi);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tines, pluckTine]);

  return (
    <InstrumentWorkspaceFrame
      instrumentId="kalimba"
      mode={mode}
      onModeChange={(m) => {
        setMode(m);
        setStepIdx(0);
      }}
      onSilenceAll={() => setActiveTines({})}
      atmosphereCss="radial-gradient(ellipse at 50% 45%, rgba(114, 217, 194, 0.08) 0%, #0D0E12 70%)"
      settingsContent={
        <div className="space-y-4 text-xs">
          <label className="block space-y-1 text-[#9599A5]">
            <span>Tuning Transpose ({transpose > 0 ? `+${transpose}` : transpose} st)</span>
            <input
              type="range"
              min={-5}
              max={7}
              value={transpose}
              onChange={(e) => setTranspose(Number(e.target.value))}
              className="studio-slider w-full"
            />
          </label>
          <label className="block space-y-1 text-[#9599A5]">
            <span>Tine Sustain ({sustainSec.toFixed(1)}s)</span>
            <input
              type="range"
              min={0.7}
              max={3.4}
              step={0.1}
              value={sustainSec}
              onChange={(e) => setSustainSec(Number(e.target.value))}
              className="studio-slider w-full"
            />
          </label>
          <label className="flex items-center justify-between text-[#9599A5]">
            <span>Show Keyboard Hints</span>
            <input
              type="checkbox"
              checked={showKeys}
              onChange={(e) => setShowKeys(e.target.checked)}
            />
          </label>
        </div>
      }
    >
      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col items-center justify-center gap-4">
        {mode === 'learn' && (
          <div className="flex w-full max-w-3xl flex-wrap items-center justify-between gap-2 rounded-xl border border-[#72D9C2]/30 bg-[#72D9C2]/10 px-4 py-2 text-xs">
            <span>
              <strong className="text-[#72D9C2]">{activeEx.title}</strong> — Step {stepIdx + 1}/
              {activeEx.midis.length} (target highlighted on tine)
            </span>
            <select
              value={exerciseIdx}
              onChange={(e) => {
                setExerciseIdx(Number(e.target.value));
                setStepIdx(0);
              }}
              className="rounded-lg border border-[rgba(243,240,233,0.14)] bg-[#17191F] px-2 py-1 text-xs"
            >
              {KALIMBA_EXERCISES.map((ex, i) => (
                <option key={ex.id} value={i}>
                  {ex.title}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Wooden Walnut Body + Sound Hole + 17 Metallic Tines */}
        <div
          data-testid="kalimba-body"
          className="relative w-full max-w-4xl overflow-hidden rounded-[2rem] border border-[#DDB77A]/30 bg-gradient-to-b from-[#5d3a24] via-[#4a2d1b] to-[#2e1b10] px-4 pt-6 pb-8 shadow-[0_28px_60px_rgba(0,0,0,0.65)] sm:px-8"
        >
          {/* Acoustic sound hole */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute bottom-5 left-1/2 h-28 w-28 -translate-x-1/2 rounded-full border-4 border-[#8e6341]/50 bg-[#180e08] shadow-[inset_0_12px_28px_rgba(0,0,0,0.85)]"
          />

          {/* Metallic bridge bar */}
          <div className="relative z-10 mb-1 h-3 w-full rounded-full bg-gradient-to-b from-[#d8dce4] to-[#7c808a] shadow-md" />

          {/* 17 Tines */}
          <div className="relative z-10 flex h-72 items-start justify-between gap-1 sm:gap-2">
            {tines.map((t) => {
              const active = Boolean(activeTines[t.index]);
              const isTarget = targetMidi === t.midi;
              return (
                <button
                  key={t.index}
                  type="button"
                  data-testid={`kalimba-tine-${t.index}`}
                  onPointerDown={() => pluckTine(t.index, t.midi)}
                  style={{ height: `${Math.round(t.lengthNorm * 95)}%` }}
                  className={`group flex flex-1 flex-col items-center justify-end rounded-b-full border pb-2.5 shadow-lg transition-all duration-100 select-none ${
                    active
                      ? 'translate-y-[3px] border-[#72D9C2] bg-gradient-to-b from-[#8ce7d3] to-[#4bc4a9] text-[#0D0E12] shadow-[0_0_20px_rgba(114,217,194,0.65)]'
                      : isTarget
                        ? 'border-[#DDB77A] bg-gradient-to-b from-[#f0d8a8] to-[#c7a161] text-[#0D0E12] ring-2 ring-[#DDB77A]'
                        : 'border-white/30 bg-gradient-to-b from-[#dcdfe6] via-[#bfc5cf] to-[#989fad] text-[#17191F] hover:brightness-110'
                  }`}
                >
                  <span className="font-mono text-[9px] font-bold sm:text-[10px]">
                    {t.label}
                  </span>
                  <span className="hidden text-[8px] opacity-70 sm:inline">{t.degreeLabel}</span>
                  {showKeys && t.keyLabel && (
                    <span className="mt-1 hidden rounded bg-black/15 px-1 font-mono text-[8px] font-semibold md:inline">
                      {t.keyLabel}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
        <p className="text-[11px] text-[#9599A5]">
          Center tine is lowest (C4); alternating pitches ascend outward left &amp; right. Tap with both thumbs on mobile.
        </p>
      </div>
    </InstrumentWorkspaceFrame>
  );
}
