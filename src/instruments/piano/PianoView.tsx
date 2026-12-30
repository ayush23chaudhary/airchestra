import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import {
  InstrumentWorkspaceFrame,
  type WorkspaceMode,
} from '@/components/instruments/InstrumentWorkspaceFrame';
import {
  DEFAULT_HARMONIUM_KEY_MAP,
  codeToShortLabel,
} from '@/instruments/harmonium/presets/presets';
import { isBlackKey, midiToWesternLabel } from '@/instruments/harmonium/tuning/sargam';
import { detectChords, PIANO_CHORD_PRESETS } from '@/instruments/piano/chords';
import {
  PIANO_PRESETS,
  PianoAudioEngine,
  type PianoPresetId,
} from '@/instruments/piano/PianoAudioEngine';
import { isEditableTarget } from '@/instruments/harmonium/keyboard/keyOwnership';

const PIANO_EXERCISES = [
  { id: 'c-scale', title: 'C Major Scale (Ascent)', notes: [60, 62, 64, 65, 67, 69, 71, 72] },
  { id: 'triads', title: 'C Major Triad Notes', notes: [60, 64, 67, 64, 60] },
  { id: 'adjacent', title: 'Adjacent Step Coordination', notes: [60, 62, 60, 64, 62, 65, 64, 67] },
  { id: 'minor-jump', title: 'A Minor 5-Finger Pattern', notes: [69, 71, 72, 74, 76, 74, 72, 71, 69] },
] as const;

export function PianoView() {
  const audioRef = useRef<PianoAudioEngine | null>(null);
  const pointerMapRef = useRef<Map<number, number>>(new Map());
  const codeToSoundedRef = useRef<Map<string, number>>(new Map());

  const [mode, setMode] = useState<WorkspaceMode>('play');
  const [preset, setPreset] = useState<PianoPresetId>('grand');
  const [octaveStart, setOctaveStart] = useState(4); // C4 visible start
  const [visibleOctaves, setVisibleOctaves] = useState(2);
  const [keyMapOctave, setKeyMapOctave] = useState(4);
  const [sustain, setSustain] = useState(false);
  const [showHints, setShowHints] = useState(true);
  const [hintOpacity, setHintOpacity] = useState(0.75);
  const [velocity, setVelocity] = useState(0.8);
  const [activeMidis, setActiveMidis] = useState<number[]>([]);
  const [highlightChordId, setHighlightChordId] = useState<string | null>(null);
  const [exerciseIdx, setExerciseIdx] = useState(0);
  const [stepIdx, setStepIdx] = useState(0);

  const activeSet = useMemo(() => new Set(activeMidis), [activeMidis]);
  const highlightedChord = useMemo(
    () => PIANO_CHORD_PRESETS.find((c) => c.id === highlightChordId) ?? null,
    [highlightChordId],
  );
  const chordMatches = useMemo(() => detectChords(activeMidis), [activeMidis]);
  const activeExercise = PIANO_EXERCISES[exerciseIdx]!;
  const targetMidi = mode === 'learn' ? activeExercise.notes[stepIdx] ?? null : null;

  const startMidi = Math.max(21, Math.min(96, (octaveStart + 1) * 12));
  const endMidi = Math.min(108, startMidi + visibleOctaves * 12);

  useEffect(() => {
    const engine = new PianoAudioEngine();
    audioRef.current = engine;
    return () => {
      engine.dispose();
      audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    audioRef.current?.setPreset(preset);
  }, [preset]);

  const pressMidi = useCallback(
    (midi: number) => {
      audioRef.current?.noteOn(midi, velocity);
      setActiveMidis((prev) => (prev.includes(midi) ? prev : [...prev, midi]));
      if (mode === 'learn' && targetMidi === midi) {
        setStepIdx((s) => (s + 1) % activeExercise.notes.length);
      }
    },
    [velocity, mode, targetMidi, activeExercise.notes.length],
  );

  const releaseMidi = useCallback((midi: number) => {
    audioRef.current?.noteOff(midi);
    setActiveMidis((prev) => prev.filter((m) => m !== midi));
  }, []);

  const silenceAll = useCallback(() => {
    audioRef.current?.allNotesOff();
    codeToSoundedRef.current.clear();
    pointerMapRef.current.clear();
    setActiveMidis([]);
  }, []);

  // Scoped physical keyboard handler (Space = sustain pedal ONLY on Piano)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) {
          setSustain(true);
          audioRef.current?.setSustain(true);
        }
        return;
      }
      if (e.repeat) return;

      if (e.code === 'KeyZ') {
        setKeyMapOctave((o) => Math.max(1, o - 1));
        return;
      }
      if (e.code === 'KeyX') {
        setKeyMapOctave((o) => Math.min(6, o + 1));
        return;
      }
      if (e.code === 'Escape') {
        silenceAll();
        return;
      }
      const semitone = DEFAULT_HARMONIUM_KEY_MAP[e.code];
      if (semitone !== undefined) {
        e.preventDefault();
        const sounded = Math.max(21, Math.min(108, (keyMapOctave + 1) * 12 + semitone));
        codeToSoundedRef.current.set(e.code, sounded);
        pressMidi(sounded);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSustain(false);
        audioRef.current?.setSustain(false);
        return;
      }
      const sounded = codeToSoundedRef.current.get(e.code);
      if (sounded !== undefined) {
        codeToSoundedRef.current.delete(e.code);
        releaseMidi(sounded);
      }
    };

    const onBlur = () => {
      setSustain(false);
      audioRef.current?.setSustain(false);
      silenceAll();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [keyMapOctave, pressMidi, releaseMidi, silenceAll]);

  const { whiteKeys, blackKeys, codeByMidi } = useMemo(() => {
    const whites: number[] = [];
    const blacks: Array<{ midi: number; leftWhiteIndex: number }> = [];
    let wIdx = 0;
    for (let m = startMidi; m <= endMidi; m++) {
      if (isBlackKey(m)) {
        blacks.push({ midi: m, leftWhiteIndex: wIdx - 0.33 });
      } else {
        whites.push(m);
        wIdx += 1;
      }
    }
    const rev = new Map<number, string>();
    for (const [code, semi] of Object.entries(DEFAULT_HARMONIUM_KEY_MAP)) {
      rev.set((keyMapOctave + 1) * 12 + semi, codeToShortLabel(code));
    }
    return { whiteKeys: whites, blackKeys: blacks, codeByMidi: rev };
  }, [startMidi, endMidi, keyMapOctave]);

  const whiteCount = whiteKeys.length;
  const blackWidthPct = (0.66 / Math.max(1, whiteCount)) * 100;

  const hitTest = (e: ReactPointerEvent<HTMLDivElement>): number | null => {
    const rect = e.currentTarget.getBoundingClientRect();
    const rx = (e.clientX - rect.left) / rect.width;
    const ry = (e.clientY - rect.top) / rect.height;
    if (rx < 0 || rx > 1 || ry < 0 || ry > 1) return null;
    if (ry <= 0.62) {
      const wPos = rx * whiteCount;
      for (const bk of blackKeys) {
        if (wPos >= bk.leftWhiteIndex && wPos <= bk.leftWhiteIndex + 0.66) return bk.midi;
      }
    }
    const idx = Math.max(0, Math.min(whiteCount - 1, Math.floor(rx * whiteCount)));
    return whiteKeys[idx] ?? null;
  };

  return (
    <InstrumentWorkspaceFrame
      instrumentId="piano"
      mode={mode}
      onModeChange={(m) => {
        setMode(m);
        setStepIdx(0);
      }}
      onSilenceAll={silenceAll}
      atmosphereCss="radial-gradient(ellipse at 50% 25%, rgba(221, 183, 122, 0.08) 0%, #0D0E12 68%)"
      bottomExtra={
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="piano-sustain-indicator"
            onPointerDown={() => {
              setSustain(true);
              audioRef.current?.setSustain(true);
            }}
            onPointerUp={() => {
              setSustain(false);
              audioRef.current?.setSustain(false);
            }}
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium ${
              sustain
                ? 'border-[#DDB77A]/60 bg-[#DDB77A]/20 text-[#DDB77A]'
                : 'border-[rgba(243,240,233,0.12)] bg-[#17191F] text-[#9599A5]'
            }`}
          >
            Sustain {sustain ? 'ON' : '(Space)'}
          </button>
        </div>
      }
      settingsContent={
        <div className="space-y-5 text-xs">
          <div className="space-y-2">
            <h2 className="font-semibold text-[#F3F0E9]">Tonal Preset</h2>
            <p className="text-[10.5px] text-[#9599A5]">
              Procedural multi-partial synthesis (approximate acoustic character).
            </p>
            <div className="grid gap-1.5">
              {(Object.keys(PIANO_PRESETS) as PianoPresetId[]).map((pid) => (
                <button
                  key={pid}
                  type="button"
                  onClick={() => setPreset(pid)}
                  className={`rounded-xl border px-3 py-2 text-left ${
                    preset === pid
                      ? 'border-[#DDB77A]/50 bg-[#DDB77A]/14 text-[#DDB77A]'
                      : 'border-[rgba(243,240,233,0.08)] bg-[#17191F] text-[#F3F0E9]'
                  }`}
                >
                  <p className="font-medium">{PIANO_PRESETS[pid].label}</p>
                  <p className="mt-0.5 text-[10px] text-[#9599A5]">
                    {PIANO_PRESETS[pid].description}
                  </p>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <h2 className="font-semibold text-[#F3F0E9]">Visible Range (88-key A0–C8)</h2>
            <div className="flex items-center gap-1.5">
              {[2, 3, 4].map((oct) => (
                <button
                  key={oct}
                  type="button"
                  onClick={() => setVisibleOctaves(oct)}
                  className={`flex-1 rounded-lg border py-1 font-mono ${
                    visibleOctaves === oct
                      ? 'border-[#DDB77A]/50 bg-[#DDB77A]/14 text-[#DDB77A]'
                      : 'border-[rgba(243,240,233,0.1)] bg-[#17191F] text-[#9599A5]'
                  }`}
                >
                  {oct} Oct
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="flex items-center justify-between text-[#9599A5]">
              <span>Keyboard Hints</span>
              <input
                type="checkbox"
                checked={showHints}
                onChange={(e) => setShowHints(e.target.checked)}
              />
            </label>
            <label className="block space-y-1 text-[#9599A5]">
              <span>Hint Opacity ({Math.round(hintOpacity * 100)}%)</span>
              <input
                type="range"
                min={0.15}
                max={1}
                step={0.05}
                value={hintOpacity}
                onChange={(e) => setHintOpacity(Number(e.target.value))}
                className="studio-slider w-full"
              />
            </label>
            <label className="block space-y-1 text-[#9599A5]">
              <span>Key Velocity ({Math.round(velocity * 100)}%)</span>
              <input
                type="range"
                min={0.2}
                max={1}
                step={0.05}
                value={velocity}
                onChange={(e) => setVelocity(Number(e.target.value))}
                className="studio-slider w-full"
              />
            </label>
          </div>
        </div>
      }
    >
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center gap-4">
        {/* Top Row: Chord Assistant + Learn Exercise Banner */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[rgba(243,240,233,0.08)] bg-[#15171D]/90 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#DDB77A]" />
            <span className="text-xs font-semibold text-[#F3F0E9]">Chord Assistant:</span>
            {chordMatches.length > 0 ? (
              <span data-testid="piano-detected-chord" className="flex flex-wrap items-center gap-1.5 text-xs">
                {chordMatches.slice(0, 3).map((m) => (
                  <span
                    key={m.name}
                    className="rounded-md border border-[#72D9C2]/40 bg-[#72D9C2]/15 px-2 py-0.5 font-mono text-[#72D9C2]"
                  >
                    {m.name} ({m.inversion})
                  </span>
                ))}
                {chordMatches.length > 1 && (
                  <span className="text-[10.5px] text-[#9599A5]">ambiguous</span>
                )}
              </span>
            ) : (
              <span className="text-xs text-[#9599A5]">
                Hold 3+ notes to detect chords, or highlight one:
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {PIANO_CHORD_PRESETS.slice(0, 6).map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => setHighlightChordId((prev) => (prev === ch.id ? null : ch.id))}
                className={`rounded-md border px-2 py-0.5 font-mono text-[10.5px] ${
                  highlightChordId === ch.id
                    ? 'border-[#DDB77A]/60 bg-[#DDB77A]/20 text-[#DDB77A]'
                    : 'border-[rgba(243,240,233,0.1)] bg-[#0D0E12] text-[#9599A5]'
                }`}
              >
                {ch.id}
              </button>
            ))}
          </div>
        </div>

        {mode === 'learn' && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DDB77A]/30 bg-[#DDB77A]/10 px-4 py-2 text-xs">
            <div>
              <span className="font-semibold text-[#DDB77A]">{activeExercise.title}</span>
              <span className="ml-2 text-[#F3F0E9]">
                — Step {stepIdx + 1}/{activeExercise.notes.length}: Press{' '}
                <strong className="font-mono text-[#72D9C2]">
                  {targetMidi !== null ? midiToWesternLabel(targetMidi) : ''}
                </strong>
              </span>
            </div>
            <select
              aria-label="Piano exercise"
              value={exerciseIdx}
              onChange={(e) => {
                setExerciseIdx(Number(e.target.value));
                setStepIdx(0);
              }}
              className="rounded-lg border border-[rgba(243,240,233,0.14)] bg-[#17191F] px-2 py-1 text-xs text-[#F3F0E9]"
            >
              {PIANO_EXERCISES.map((ex, i) => (
                <option key={ex.id} value={i}>
                  {ex.title}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Octave Navigation */}
        <div className="flex items-center justify-between gap-2 text-xs text-[#9599A5]">
          <button
            type="button"
            onClick={() => setOctaveStart((o) => Math.max(0, o - 1))}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[rgba(243,240,233,0.1)] bg-[#17191F] px-2.5 py-1 hover:text-[#F3F0E9]"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Lower
          </button>
          <span className="truncate text-center font-mono text-[10.5px] sm:text-[11px]">
            {midiToWesternLabel(startMidi)} – {midiToWesternLabel(endMidi)}
            <span className="hidden sm:inline"> · Keyboard mapped at C{keyMapOctave} (Z/X)</span>
          </span>
          <button
            type="button"
            onClick={() => setOctaveStart((o) => Math.min(6, o + 1))}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[rgba(243,240,233,0.1)] bg-[#17191F] px-2.5 py-1 hover:text-[#F3F0E9]"
          >
            Higher
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Polished Ebony & Warm Ivory Piano Keybed */}
        <div
          data-testid="piano-keyboard"
          onPointerDown={(e) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture?.(e.pointerId);
            const midi = hitTest(e);
            if (midi !== null) {
              pointerMapRef.current.set(e.pointerId, midi);
              pressMidi(midi);
            }
          }}
          onPointerMove={(e) => {
            const cur = pointerMapRef.current.get(e.pointerId);
            if (cur === undefined) return;
            const next = hitTest(e);
            if (next !== null && next !== cur) {
              releaseMidi(cur);
              pointerMapRef.current.set(e.pointerId, next);
              pressMidi(next);
            }
          }}
          onPointerUp={(e) => {
            const cur = pointerMapRef.current.get(e.pointerId);
            if (cur !== undefined) {
              pointerMapRef.current.delete(e.pointerId);
              releaseMidi(cur);
            }
          }}
          onPointerCancel={(e) => {
            const cur = pointerMapRef.current.get(e.pointerId);
            if (cur !== undefined) {
              pointerMapRef.current.delete(e.pointerId);
              releaseMidi(cur);
            }
          }}
          className="relative h-60 w-full touch-none select-none overflow-hidden rounded-2xl border border-[#DDB77A]/25 bg-[#0A0B0E] p-2 shadow-[0_24px_50px_rgba(0,0,0,0.65)] sm:h-72"
        >
          <div className="mb-1.5 h-1.5 rounded-full bg-gradient-to-r from-[#5a3f1d] via-[#ddb77a] to-[#5a3f1d] opacity-70" />
          <div className="relative flex h-[calc(100%-12px)] w-full gap-[2px]">
            {whiteKeys.map((midi) => {
              const pressed = activeSet.has(midi);
              const isChord = highlightedChord?.midis.includes(midi);
              const isTarget = targetMidi === midi;
              const code = codeByMidi.get(midi);
              return (
                <div
                  key={midi}
                  data-testid={`piano-key-${midi}`}
                  data-pressed={pressed ? 'true' : 'false'}
                  className={`relative flex flex-1 flex-col items-center justify-end rounded-b-lg pb-2.5 transition-all duration-75 ${
                    pressed
                      ? 'translate-y-[2px] bg-[#72D9C2] shadow-inner'
                      : isTarget || isChord
                        ? 'bg-[#f4dfb6] ring-2 ring-inset ring-[#DDB77A]'
                        : 'bg-gradient-to-b from-[#ECE6DA] to-[#F7F3EA]'
                  }`}
                >
                  {showHints && code && (
                    <span
                      style={{ opacity: hintOpacity }}
                      className="mb-1 rounded border border-[#141519]/25 bg-[#141519]/10 px-1 font-mono text-[9.5px] font-semibold text-[#141519]"
                    >
                      {code}
                    </span>
                  )}
                  <span className="font-mono text-[9.5px] font-medium text-[#4a4843]">
                    {midiToWesternLabel(midi)}
                  </span>
                </div>
              );
            })}

            {blackKeys.map((bk) => {
              const pressed = activeSet.has(bk.midi);
              const isChord = highlightedChord?.midis.includes(bk.midi);
              const isTarget = targetMidi === bk.midi;
              const code = codeByMidi.get(bk.midi);
              return (
                <div
                  key={bk.midi}
                  data-testid={`piano-key-${bk.midi}`}
                  data-pressed={pressed ? 'true' : 'false'}
                  style={{
                    left: `${(bk.leftWhiteIndex / whiteCount) * 100}%`,
                    width: `${blackWidthPct}%`,
                  }}
                  className={`pointer-events-none absolute top-0 z-10 flex h-[61%] flex-col items-center justify-end rounded-b-md pb-2 shadow-[0_6px_14px_rgba(0,0,0,0.65)] transition-all duration-75 ${
                    pressed
                      ? 'translate-y-[2px] bg-[#72D9C2] text-[#0D0E12]'
                      : isTarget || isChord
                        ? 'bg-[#7d6236] ring-1 ring-[#DDB77A] text-[#F3F0E9]'
                        : 'bg-gradient-to-b from-[#2a2c34] to-[#0f1014] text-[#9599A5]'
                  }`}
                >
                  {showHints && code && (
                    <span
                      style={{ opacity: hintOpacity }}
                      className="rounded border border-white/15 bg-white/10 px-1 font-mono text-[8.5px]"
                    >
                      {code}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </InstrumentWorkspaceFrame>
  );
}
