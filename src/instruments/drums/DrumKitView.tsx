import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Camera } from 'lucide-react';
import {
  InstrumentWorkspaceFrame,
  type WorkspaceMode,
} from '@/components/instruments/InstrumentWorkspaceFrame';
import {
  DRUM_PIECES,
  DrumKitAudioEngine,
  type DrumPieceId,
} from '@/instruments/drums/DrumKitAudioEngine';
import { isEditableTarget } from '@/instruments/harmonium/keyboard/keyOwnership';

const RHYTHM_EXERCISES: Array<{ id: string; title: string; steps: DrumPieceId[] }> = [
  {
    id: 'pulse',
    title: 'Steady 4-Beat Pulse',
    steps: ['kick', 'hihat-closed', 'kick', 'hihat-closed'],
  },
  {
    id: 'basic-groove',
    title: 'Basic Kick & Snare Coordination',
    steps: ['kick', 'hihat-closed', 'snare', 'hihat-closed', 'kick', 'kick', 'snare', 'hihat-closed'],
  },
  {
    id: 'hat-choke',
    title: 'Open → Closed Hi-Hat Choke',
    steps: ['kick', 'hihat-open', 'hihat-closed', 'snare', 'hihat-open', 'hihat-closed'],
  },
  {
    id: 'tom-fill',
    title: 'Simple Descending Tom Fill',
    steps: ['tom-high', 'tom-high', 'tom-mid', 'tom-mid', 'tom-floor', 'tom-floor', 'crash'],
  },
];

export function DrumKitView() {
  const audioRef = useRef<DrumKitAudioEngine | null>(null);
  const [mode, setMode] = useState<WorkspaceMode>('play');
  const [activePieces, setActivePieces] = useState<Record<string, boolean>>({});
  const [velocity, setVelocity] = useState(0.85);
  const [showHints, setShowHints] = useState(true);
  const [lastHit, setLastHit] = useState<string>('Ready');
  const [chokeCount, setChokeCount] = useState(0);
  const [exerciseIdx, setExerciseIdx] = useState(0);
  const [stepIdx, setStepIdx] = useState(0);

  const activeEx = RHYTHM_EXERCISES[exerciseIdx]!;
  const targetPiece = mode === 'learn' ? activeEx.steps[stepIdx] ?? null : null;

  useEffect(() => {
    const engine = new DrumKitAudioEngine();
    audioRef.current = engine;
    return () => {
      engine.dispose();
      audioRef.current = null;
    };
  }, []);

  const triggerHit = useCallback(
    (piece: DrumPieceId) => {
      audioRef.current?.strike(piece, velocity);
      setChokeCount(audioRef.current?.getChokeCount() ?? 0);
      setLastHit(DRUM_PIECES.find((p) => p.id === piece)?.label ?? piece);
      setActivePieces((prev) => ({ ...prev, [piece]: true }));
      window.setTimeout(() => {
        setActivePieces((prev) => ({ ...prev, [piece]: false }));
      }, 150);
      if (mode === 'learn' && targetPiece === piece) {
        setStepIdx((s) => (s + 1) % activeEx.steps.length);
      }
    },
    [velocity, mode, targetPiece, activeEx.steps.length],
  );

  // Scoped keyboard listener (Space = Kick ONLY in Drum Kit!)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const spec = DRUM_PIECES.find((p) => p.keyCode === e.code);
      if (spec) {
        e.preventDefault();
        triggerHit(spec.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [triggerHit]);

  const padClass = (id: DrumPieceId, extra: string) => {
    const hit = activePieces[id];
    const target = targetPiece === id;
    return `${extra} transition-transform duration-100 select-none cursor-pointer flex flex-col items-center justify-center ${
      hit ? 'scale-95 brightness-125' : ''
    } ${target ? 'ring-2 ring-[#72D9C2] shadow-[0_0_24px_rgba(114,217,194,0.45)]' : ''}`;
  };

  return (
    <InstrumentWorkspaceFrame
      instrumentId="drums"
      mode={mode}
      onModeChange={(m) => {
        setMode(m);
        setStepIdx(0);
      }}
      onSilenceAll={() => audioRef.current?.silence()}
      atmosphereCss="radial-gradient(ellipse at 50% 45%, rgba(233, 163, 107, 0.08) 0%, #0D0E12 68%)"
      bottomExtra={
        <div className="flex items-center gap-2">
          <Link
            to="/play/drums/air"
            data-testid="launch-airdrums-link"
            className="inline-flex items-center gap-1 rounded-lg border border-[#DDB77A]/45 bg-[#DDB77A]/14 px-2.5 py-1 text-[10.5px] font-semibold text-[#DDB77A] hover:bg-[#DDB77A]/24"
          >
            <Camera className="h-3 w-3" />
            AirDrums Mode
          </Link>
          <span className="font-mono text-[10.5px] text-[#9599A5]">
            Last: <strong className="text-[#E9A36B]">{lastHit}</strong> · Chokes: {chokeCount}
          </span>
        </div>
      }
      settingsContent={
        <div className="space-y-4 text-xs">
          <div className="space-y-1.5">
            <h2 className="font-semibold text-[#F3F0E9]">Velocity Control</h2>
            <p className="text-[10.5px] text-[#9599A5]">
              Standard laptop keys are not pressure sensitive; adjust default strike velocity here.
            </p>
            <input
              type="range"
              min={0.2}
              max={1}
              step={0.05}
              value={velocity}
              onChange={(e) => setVelocity(Number(e.target.value))}
              className="studio-slider w-full"
            />
          </div>
          <label className="flex items-center justify-between text-[#9599A5]">
            <span>Show Keyboard Hints</span>
            <input
              type="checkbox"
              checked={showHints}
              onChange={(e) => setShowHints(e.target.checked)}
            />
          </label>
          <div className="space-y-2">
            <h2 className="font-semibold text-[#F3F0E9]">Component Levels</h2>
            {DRUM_PIECES.map((p) => (
              <label key={p.id} className="flex items-center justify-between gap-2 text-[11px] text-[#9599A5]">
                <span>{p.label}</span>
                <input
                  type="range"
                  min={0}
                  max={1.2}
                  step={0.05}
                  defaultValue={p.defaultVolume}
                  onChange={(e) => audioRef.current?.setComponentVolume(p.id, Number(e.target.value))}
                  className="studio-slider w-24"
                />
              </label>
            ))}
          </div>
        </div>
      }
    >
      <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center gap-4">
        {mode === 'learn' && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#72D9C2]/30 bg-[#72D9C2]/10 px-4 py-2 text-xs">
            <span>
              <strong className="text-[#72D9C2]">{activeEx.title}</strong> — Beat{' '}
              {stepIdx + 1}/{activeEx.steps.length}: Hit{' '}
              <strong className="font-mono text-[#F3F0E9]">
                {DRUM_PIECES.find((p) => p.id === targetPiece)?.label}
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
              {RHYTHM_EXERCISES.map((ex, i) => (
                <option key={ex.id} value={i}>
                  {ex.title}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Perspective Acoustic Drum Kit Stage */}
        <div
          data-testid="drum-kit-stage"
          className="relative grid grid-cols-3 gap-3 rounded-3xl border border-[rgba(243,240,233,0.09)] bg-[#13151B]/90 p-5 shadow-2xl sm:grid-cols-4 sm:gap-4 sm:p-7"
        >
          {/* Row 1: Cymbals & Toms */}
          <button
            type="button"
            data-testid="drum-crash"
            onPointerDown={() => triggerHit('crash')}
            className={padClass(
              'crash',
              'h-24 rounded-full border-2 border-[#DDB77A]/60 bg-gradient-to-br from-[#8c6e38] to-[#3f3117] text-[#F3F0E9] shadow-lg sm:h-28',
            )}
          >
            <span className="text-xs font-semibold">Crash</span>
            {showHints && <span className="mt-1 rounded bg-black/40 px-1.5 font-mono text-[10px]">W</span>}
          </button>

          <button
            type="button"
            data-testid="drum-tom-high"
            onPointerDown={() => triggerHit('tom-high')}
            className={padClass(
              'tom-high',
              'h-24 rounded-full border-4 border-[#5a606e] bg-gradient-to-b from-[#2f333d] to-[#1a1c22] text-[#F3F0E9] shadow-xl sm:h-28',
            )}
          >
            <span className="text-xs font-semibold">High Tom</span>
            {showHints && <span className="mt-1 rounded bg-black/40 px-1.5 font-mono text-[10px]">S</span>}
          </button>

          <button
            type="button"
            data-testid="drum-tom-mid"
            onPointerDown={() => triggerHit('tom-mid')}
            className={padClass(
              'tom-mid',
              'h-24 rounded-full border-4 border-[#5a606e] bg-gradient-to-b from-[#2f333d] to-[#1a1c22] text-[#F3F0E9] shadow-xl sm:h-28',
            )}
          >
            <span className="text-xs font-semibold">Mid Tom</span>
            {showHints && <span className="mt-1 rounded bg-black/40 px-1.5 font-mono text-[10px]">G</span>}
          </button>

          <button
            type="button"
            data-testid="drum-ride"
            onPointerDown={() => triggerHit('ride')}
            className={padClass(
              'ride',
              'h-24 rounded-full border-2 border-[#DDB77A]/55 bg-gradient-to-br from-[#7e6435] to-[#362a14] text-[#F3F0E9] shadow-lg sm:h-28',
            )}
          >
            <span className="text-xs font-semibold">Ride</span>
            {showHints && <span className="mt-1 rounded bg-black/40 px-1.5 font-mono text-[10px]">R</span>}
          </button>

          {/* Row 2: Hi-Hats, Snare, Floor Tom */}
          <button
            type="button"
            data-testid="drum-hihat-open"
            onPointerDown={() => triggerHit('hihat-open')}
            className={padClass(
              'hihat-open',
              'h-24 rounded-full border-2 border-[#e0be7f]/65 bg-gradient-to-br from-[#a38344] to-[#4c3c1b] text-[#F3F0E9] shadow-lg sm:h-28',
            )}
          >
            <span className="text-xs font-semibold">Open HH</span>
            {showHints && <span className="mt-1 rounded bg-black/40 px-1.5 font-mono text-[10px]">E</span>}
          </button>

          <button
            type="button"
            data-testid="drum-hihat-closed"
            onPointerDown={() => triggerHit('hihat-closed')}
            className={padClass(
              'hihat-closed',
              'h-24 rounded-full border-2 border-[#d1b072]/60 bg-gradient-to-br from-[#886d39] to-[#3c3018] text-[#F3F0E9] shadow-lg sm:h-28',
            )}
          >
            <span className="text-xs font-semibold">Closed HH</span>
            <span className="text-[9px] text-[#f0d4a2]">chokes</span>
            {showHints && <span className="mt-0.5 rounded bg-black/40 px-1.5 font-mono text-[10px]">D</span>}
          </button>

          <button
            type="button"
            data-testid="drum-snare"
            onPointerDown={() => triggerHit('snare')}
            className={padClass(
              'snare',
              'h-24 rounded-full border-4 border-[#9599A5] bg-gradient-to-b from-[#ebe6dc] to-[#cfc8ba] text-[#141519] shadow-2xl sm:h-28',
            )}
          >
            <span className="text-xs font-bold">Snare</span>
            {showHints && (
              <span className="mt-1 rounded bg-[#141519]/15 px-1.5 font-mono text-[10px] font-semibold">
                F
              </span>
            )}
          </button>

          <button
            type="button"
            data-testid="drum-tom-floor"
            onPointerDown={() => triggerHit('tom-floor')}
            className={padClass(
              'tom-floor',
              'h-24 rounded-full border-4 border-[#5a606e] bg-gradient-to-b from-[#2b2e38] to-[#17191f] text-[#F3F0E9] shadow-xl sm:h-28',
            )}
          >
            <span className="text-xs font-semibold">Floor Tom</span>
            {showHints && <span className="mt-1 rounded bg-black/40 px-1.5 font-mono text-[10px]">H</span>}
          </button>

          {/* Row 3: Kick & Rimshot */}
          <button
            type="button"
            data-testid="drum-kick"
            onPointerDown={() => triggerHit('kick')}
            className={padClass(
              'kick',
              'col-span-2 h-24 rounded-2xl border-4 border-[#4d515c] bg-gradient-to-b from-[#252831] to-[#101217] text-[#F3F0E9] shadow-2xl sm:col-span-3',
            )}
          >
            <span className="text-sm font-bold tracking-wide">Kick Drum</span>
            {showHints && (
              <span className="mt-1 rounded bg-black/50 px-2 py-0.5 font-mono text-[10.5px] text-[#E9A36B]">
                Space
              </span>
            )}
          </button>

          <button
            type="button"
            data-testid="drum-rimshot"
            onPointerDown={() => triggerHit('rimshot')}
            className={padClass(
              'rimshot',
              'h-24 rounded-2xl border-2 border-[#E9A36B]/45 bg-[#20232B] text-[#F3F0E9] shadow-lg',
            )}
          >
            <span className="text-xs font-semibold">Rimshot</span>
            {showHints && <span className="mt-1 rounded bg-black/40 px-1.5 font-mono text-[10px]">J</span>}
          </button>
        </div>
      </div>
    </InstrumentWorkspaceFrame>
  );
}
