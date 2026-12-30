import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  InstrumentWorkspaceFrame,
  type WorkspaceMode,
} from '@/components/instruments/InstrumentWorkspaceFrame';
import { isEditableTarget } from '@/instruments/harmonium/keyboard/keyOwnership';
import { midiToSargam, midiToWesternLabel } from '@/instruments/harmonium/tuning/sargam';
import {
  XylophoneAudioEngine,
  type XylophoneMaterial,
} from '@/instruments/xylophone/XylophoneAudioEngine';
import { generateScaleNotes } from '@/music/theory';

type XyloLayout = '8' | '15' | 'chromatic';

const BAR_COLORS = [
  '#E47878',
  '#E9A36B',
  '#DDB77A',
  '#9AD29E',
  '#72D9C2',
  '#7FB4E8',
  '#A995EF',
  '#E292BA',
];

const XYLO_KEYS = ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon'];
const XYLO_LABELS = ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', ';'];

const XYLO_EXERCISES = [
  { id: 'rainbow', title: 'Ascending Rainbow Bars', midis: [60, 62, 64, 65, 67, 69, 71, 72] },
  { id: 'bounce', title: 'Mallet Bounce Pattern', midis: [60, 64, 67, 64, 60, 67, 72] },
  { id: 'alt', title: 'Descending Steps', midis: [72, 71, 69, 67, 65, 64, 62, 60] },
] as const;

export function XylophoneView() {
  const audioRef = useRef<XylophoneAudioEngine | null>(null);
  const [mode, setMode] = useState<WorkspaceMode>('play');
  const [layout, setLayout] = useState<XyloLayout>('8');
  const [material, setMaterial] = useState<XylophoneMaterial>('wood');
  const [showSargam, setShowSargam] = useState(true);
  const [activeBars, setActiveBars] = useState<Record<number, boolean>>({});
  const [exerciseIdx, setExerciseIdx] = useState(0);
  const [stepIdx, setStepIdx] = useState(0);

  const midis = useMemo(() => {
    if (layout === '8') return generateScaleNotes('C', 'major', 5, 8);
    if (layout === '15') return generateScaleNotes('C', 'major', 4, 15);
    return generateScaleNotes('C', 'chromatic', 5, 13);
  }, [layout]);

  const activeEx = XYLO_EXERCISES[exerciseIdx]!;
  const targetMidi =
    mode === 'learn'
      ? (activeEx.midis[stepIdx] ?? 60) + (layout === '8' || layout === 'chromatic' ? 12 : 0)
      : null;

  useEffect(() => {
    const engine = new XylophoneAudioEngine();
    audioRef.current = engine;
    return () => {
      engine.dispose();
      audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    audioRef.current?.setMaterial(material);
  }, [material]);

  const strikeBar = useCallback(
    (midi: number) => {
      audioRef.current?.strike(midi, 0.88);
      setActiveBars((prev) => ({ ...prev, [midi]: true }));
      window.setTimeout(() => {
        setActiveBars((prev) => ({ ...prev, [midi]: false }));
      }, 170);
      if (mode === 'learn' && targetMidi === midi) {
        setStepIdx((s) => (s + 1) % activeEx.midis.length);
      }
    },
    [mode, targetMidi, activeEx.midis.length],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const idx = XYLO_KEYS.indexOf(e.code);
      if (idx >= 0 && midis[idx] !== undefined) {
        e.preventDefault();
        strikeBar(midis[idx]!);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [midis, strikeBar]);

  return (
    <InstrumentWorkspaceFrame
      instrumentId="xylophone"
      mode={mode}
      onModeChange={(m) => {
        setMode(m);
        setStepIdx(0);
      }}
      onSilenceAll={() => setActiveBars({})}
      atmosphereCss="radial-gradient(ellipse at 50% 45%, rgba(169, 149, 239, 0.08) 0%, #0D0E12 70%)"
      settingsContent={
        <div className="space-y-4 text-xs">
          <div className="space-y-1.5">
            <h2 className="font-semibold text-[#F3F0E9]">Bar Layout</h2>
            <div className="flex gap-1.5">
              {(
                [
                  ['8', '8 Bars'],
                  ['15', '15 Bars'],
                  ['chromatic', 'Chromatic'],
                ] as const
              ).map(([val, lbl]) => (
                <button
                  key={val}
                  type="button"
                  data-testid={`xylo-layout-${val}`}
                  onClick={() => setLayout(val)}
                  className={`flex-1 rounded-lg border py-1.5 ${
                    layout === val
                      ? 'border-[#A995EF]/55 bg-[#A995EF]/18 text-[#A995EF]'
                      : 'border-[rgba(243,240,233,0.1)] bg-[#17191F] text-[#9599A5]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <h2 className="font-semibold text-[#F3F0E9]">Bar Material</h2>
            <div className="flex gap-1.5">
              {(['wood', 'metal'] as const).map((mat) => (
                <button
                  key={mat}
                  type="button"
                  onClick={() => setMaterial(mat)}
                  className={`flex-1 rounded-lg border py-1.5 capitalize ${
                    material === mat
                      ? 'border-[#DDB77A]/55 bg-[#DDB77A]/16 text-[#DDB77A]'
                      : 'border-[rgba(243,240,233,0.1)] bg-[#17191F] text-[#9599A5]'
                  }`}
                >
                  {mat}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center justify-between text-[#9599A5]">
            <span>Show Sargam Labels</span>
            <input
              type="checkbox"
              checked={showSargam}
              onChange={(e) => setShowSargam(e.target.checked)}
            />
          </label>
        </div>
      }
    >
      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col items-center justify-center gap-5">
        {mode === 'learn' && (
          <div className="flex w-full max-w-3xl flex-wrap items-center justify-between gap-2 rounded-xl border border-[#A995EF]/35 bg-[#A995EF]/10 px-4 py-2 text-xs">
            <span>
              <strong className="text-[#A995EF]">{activeEx.title}</strong> — Step {stepIdx + 1}/
              {activeEx.midis.length}: Strike{' '}
              <strong className="font-mono text-[#F3F0E9]">
                {targetMidi !== null ? midiToWesternLabel(targetMidi) : ''}
              </strong>
            </span>
            <select
              value={exerciseIdx}
              onChange={(e) => {
                setExerciseIdx(Number(e.target.value));
                setStepIdx(0);
              }}
              className="rounded-lg border border-[rgba(243,240,233,0.14)] bg-[#17191F] px-2 py-1 text-xs"
            >
              {XYLO_EXERCISES.map((ex, i) => (
                <option key={ex.id} value={i}>
                  {ex.title}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Xylophone Frame */}
        <div
          data-testid="xylophone-bars"
          className="relative flex h-72 w-full items-center justify-between gap-1.5 rounded-3xl border border-[rgba(243,240,233,0.09)] bg-[#14161D] px-4 py-5 shadow-2xl sm:gap-2.5 sm:px-8"
        >
          {midis.map((midi, i) => {
            const heightPct = 96 - (i / Math.max(1, midis.length - 1)) * 42;
            const color = BAR_COLORS[i % BAR_COLORS.length]!;
            const hit = Boolean(activeBars[midi]);
            const isTarget = targetMidi === midi;
            const keyLbl = XYLO_LABELS[i];
            return (
              <button
                key={`${layout}-${midi}`}
                type="button"
                data-testid={`xylo-bar-${i}`}
                onPointerDown={() => strikeBar(midi)}
                style={{
                  height: `${heightPct}%`,
                  backgroundColor: material === 'metal' ? '#C9CFD9' : color,
                }}
                className={`relative flex flex-1 flex-col items-center justify-between rounded-xl border border-black/20 py-3 text-[#141519] shadow-lg transition-transform duration-100 select-none ${
                  hit ? 'scale-95 brightness-125' : ''
                } ${isTarget ? 'ring-4 ring-[#F3F0E9]' : ''}`}
              >
                <span className="h-2.5 w-2.5 rounded-full bg-[#17191F]/80" />
                <div className="flex flex-col items-center leading-tight">
                  <span className="font-mono text-[10px] font-bold sm:text-xs">
                    {midiToWesternLabel(midi)}
                  </span>
                  {showSargam && (
                    <span className="text-[9px] font-semibold opacity-75">
                      {midiToSargam(midi, 60).short}
                    </span>
                  )}
                  {keyLbl && (
                    <span className="mt-1 hidden rounded bg-black/15 px-1 font-mono text-[8.5px] font-semibold md:inline">
                      {keyLbl}
                    </span>
                  )}
                </div>
                <span className="h-2.5 w-2.5 rounded-full bg-[#17191F]/80" />
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-[#9599A5]">
          Tap or use keys A–L to strike bars. Switch to metallic mode in Settings for a glockenspiel timbre. Air Mallet downward-strike detection module is ready for gesture integration.
        </p>
      </div>
    </InstrumentWorkspaceFrame>
  );
}
