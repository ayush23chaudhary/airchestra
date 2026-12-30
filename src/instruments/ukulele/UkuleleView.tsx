import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import {
  InstrumentWorkspaceFrame,
  type WorkspaceMode,
} from '@/components/instruments/InstrumentWorkspaceFrame';
import { isEditableTarget } from '@/instruments/harmonium/keyboard/keyOwnership';
import { UkuleleAudioEngine } from '@/instruments/ukulele/UkuleleAudioEngine';
import {
  computeUkuleleChordMidis,
  computeUkuleleChordNotes,
  fretDistanceRatio,
  UKULELE_CHORDS,
  UKULELE_TUNINGS,
  type UkuleleTuningId,
} from '@/instruments/ukulele/ukuleleTheory';

const FRET_COUNT = 8;

export function UkuleleView() {
  const audioRef = useRef<UkuleleAudioEngine | null>(null);
  const [mode, setMode] = useState<WorkspaceMode>('play');
  const [tuningId, setTuningId] = useState<UkuleleTuningId>('standard-reentrant');
  const [capo, setCapo] = useState(0);
  const [activeChordId, setActiveChordId] = useState('C');
  const [customFrets, setCustomFrets] = useState<[number, number, number, number]>([0, 0, 0, 3]);
  const [activeStrings, setActiveStrings] = useState<Record<number, boolean>>({});
  const [lastStrum, setLastStrum] = useState<string>('Ready');

  const midis = useMemo(
    () => computeUkuleleChordMidis(customFrets, tuningId, capo),
    [customFrets, tuningId, capo],
  );
  const noteNames = useMemo(
    () => computeUkuleleChordNotes(customFrets, tuningId, capo),
    [customFrets, tuningId, capo],
  );

  useEffect(() => {
    const engine = new UkuleleAudioEngine();
    audioRef.current = engine;
    return () => {
      engine.dispose();
      audioRef.current = null;
    };
  }, []);

  const flashString = useCallback((idx: number) => {
    setActiveStrings((prev) => ({ ...prev, [idx]: true }));
    window.setTimeout(() => {
      setActiveStrings((prev) => ({ ...prev, [idx]: false }));
    }, 220);
  }, []);

  const handleStrum = useCallback(
    (dir: 'down' | 'up') => {
      audioRef.current?.strum(midis, dir, 0.85, flashString);
      setLastStrum(`${dir === 'down' ? 'Downstroke' : 'Upstroke'} (${activeChordId})`);
    },
    [midis, activeChordId, flashString],
  );

  const selectChord = useCallback((chordId: string) => {
    const shape = UKULELE_CHORDS.find((c) => c.id === chordId);
    if (!shape) return;
    setActiveChordId(chordId);
    setCustomFrets([...shape.frets] as [number, number, number, number]);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const chord = UKULELE_CHORDS.find((c) => c.keyCode === e.code);
      if (chord) {
        selectChord(chord.id);
        return;
      }
      if (e.code === 'ArrowDown' || e.code === 'Space') {
        e.preventDefault();
        handleStrum('down');
      } else if (e.code === 'ArrowUp') {
        e.preventDefault();
        handleStrum('up');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectChord, handleStrum]);

  return (
    <InstrumentWorkspaceFrame
      instrumentId="ukulele"
      mode={mode}
      onModeChange={setMode}
      onSilenceAll={() => audioRef.current?.silence()}
      atmosphereCss="radial-gradient(ellipse at 50% 45%, rgba(221, 183, 122, 0.09) 0%, #0D0E12 70%)"
      bottomExtra={
        <span className="font-mono text-[10.5px] text-[#9599A5]">
          Chord: <strong className="text-[#DDB77A]">{activeChordId}</strong> ({noteNames.join(' · ')}) · {lastStrum}
        </span>
      }
      settingsContent={
        <div className="space-y-4 text-xs">
          <label className="block space-y-1 text-[#9599A5]">
            <span>Tuning</span>
            <select
              data-testid="uku-tuning-select"
              value={tuningId}
              onChange={(e) => setTuningId(e.target.value as UkuleleTuningId)}
              className="w-full rounded-lg border border-[rgba(243,240,233,0.12)] bg-[#0D0E12] px-2.5 py-1.5 text-[#F3F0E9]"
            >
              {(Object.keys(UKULELE_TUNINGS) as UkuleleTuningId[]).map((tid) => (
                <option key={tid} value={tid}>
                  {UKULELE_TUNINGS[tid].label}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1 text-[#9599A5]">
            <span>Virtual Capo (Fret {capo})</span>
            <input
              type="range"
              min={0}
              max={5}
              value={capo}
              onChange={(e) => setCapo(Number(e.target.value))}
              className="studio-slider w-full"
            />
          </label>
        </div>
      }
    >
      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center gap-5">
        {/* Chord Selector Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[rgba(243,240,233,0.09)] bg-[#15171D] p-3.5">
          <div className="flex flex-wrap gap-1.5">
            {UKULELE_CHORDS.map((ch) => (
              <button
                key={ch.id}
                type="button"
                data-testid={`uku-chord-${ch.id}`}
                onClick={() => selectChord(ch.id)}
                className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  activeChordId === ch.id
                    ? 'border-[#DDB77A]/60 bg-[#DDB77A]/20 text-[#DDB77A]'
                    : 'border-[rgba(243,240,233,0.1)] bg-[#0D0E12] text-[#F3F0E9] hover:border-[#DDB77A]/35'
                }`}
              >
                {ch.id} <span className="ml-1 font-mono text-[10px] opacity-60">{ch.keyLabel}</span>
              </button>
            ))}
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              data-testid="uku-strum-down"
              onClick={() => handleStrum('down')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#DDB77A] px-3.5 py-2 text-xs font-semibold text-[#0D0E12]"
            >
              <ArrowDown className="h-3.5 w-3.5" />
              Down (↓ / Space)
            </button>
            <button
              type="button"
              data-testid="uku-strum-up"
              onClick={() => handleStrum('up')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#72D9C2]/45 bg-[#72D9C2]/15 px-3.5 py-2 text-xs font-semibold text-[#72D9C2]"
            >
              <ArrowUp className="h-3.5 w-3.5" />
              Up (↑)
            </button>
          </div>
        </div>

        {/* Koa-Inspired Virtual Fretboard & Sound Hole Strings */}
        <div
          data-testid="ukulele-fretboard"
          className="relative overflow-hidden rounded-3xl border border-[#DDB77A]/30 bg-gradient-to-r from-[#5a321a] via-[#472614] to-[#26160e] p-5 shadow-2xl sm:p-7"
        >
          {/* Sound Hole on Left */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-10 h-32 w-32 -translate-y-1/2 rounded-full border-4 border-[#DDB77A]/45 bg-[#120b07] shadow-[inset_0_12px_28px_rgba(0,0,0,0.85)]"
          />

          <div className="relative z-10 flex items-stretch gap-4">
            {/* Playable Individual Strings over Sound Hole */}
            <div className="flex w-36 shrink-0 flex-col justify-between gap-3 rounded-2xl border border-white/10 bg-black/25 p-3">
              {['G4', 'C4', 'E4', 'A4'].map((openLbl, sIdx) => {
                const m = midis[sIdx];
                const vibrating = Boolean(activeStrings[sIdx]);
                const lbl =
                  tuningId === 'low-g' && sIdx === 0 ? 'G3' : openLbl;
                return (
                  <button
                    key={sIdx}
                    type="button"
                    data-testid={`uku-string-${sIdx}`}
                    onPointerDown={() => {
                      if (m !== null && m !== undefined) {
                        audioRef.current?.pluckString(m, 0.85);
                        flashString(sIdx);
                      }
                    }}
                    className="group flex items-center gap-2 py-1 focus-visible:outline-none"
                  >
                    <span className="w-6 font-mono text-[10px] text-[#DDB77A]">{lbl}</span>
                    <span
                      className={`h-[2px] flex-1 rounded-full transition-all ${
                        vibrating
                          ? 'h-[4px] bg-[#72D9C2] shadow-[0_0_14px_rgba(114,217,194,0.9)]'
                          : 'bg-[#F3F0E9]/80 group-hover:bg-[#72D9C2]'
                      }`}
                    />
                    <span className="font-mono text-[9.5px] text-[#9599A5]">
                      {customFrets[sIdx] === -1 ? '×' : customFrets[sIdx]}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Equal-Temperament Fretboard */}
            <div className="relative min-h-[168px] flex-1 overflow-hidden rounded-xl border border-[#DDB77A]/25 bg-[#24160f]">
              {Array.from({ length: FRET_COUNT }, (_, fIdx) => {
                const fretNum = fIdx + 1;
                const leftPct = (fretDistanceRatio(fretNum) / fretDistanceRatio(FRET_COUNT)) * 100;
                return (
                  <div
                    key={fretNum}
                    style={{ left: `${leftPct}%` }}
                    className="absolute inset-y-0 w-[2px] bg-[#DDB77A]/55"
                  >
                    <span className="absolute -bottom-0.5 right-1 font-mono text-[8.5px] text-[#DDB77A]/70">
                      {fretNum}
                    </span>
                  </div>
                );
              })}

              {/* Clickable fret rows */}
              <div className="relative z-10 flex h-full flex-col justify-between py-2">
                {[0, 1, 2, 3].map((sIdx) => {
                  const chosenFret = customFrets[sIdx]!;
                  return (
                    <div key={sIdx} className="relative flex h-8 items-center">
                      <div className="pointer-events-none absolute inset-x-0 h-[1.5px] bg-[#F3F0E9]/65" />
                      {Array.from({ length: FRET_COUNT }, (_, fIdx) => {
                        const f = fIdx + 1;
                        const prevPct =
                          (fretDistanceRatio(fIdx) / fretDistanceRatio(FRET_COUNT)) * 100;
                        const curPct =
                          (fretDistanceRatio(f) / fretDistanceRatio(FRET_COUNT)) * 100;
                        const active = chosenFret === f;
                        return (
                          <button
                            key={f}
                            type="button"
                            aria-label={`String ${4 - sIdx} fret ${f}`}
                            onClick={() => {
                              setActiveChordId('Custom');
                              setCustomFrets((prev) => {
                                const next = [...prev] as [number, number, number, number];
                                next[sIdx] = prev[sIdx] === f ? 0 : f;
                                return next;
                              });
                            }}
                            style={{ left: `${prevPct}%`, width: `${curPct - prevPct}%` }}
                            className="absolute inset-y-0 flex items-center justify-center"
                          >
                            {active && (
                              <span className="h-5 w-5 rounded-full bg-[#72D9C2] text-[9px] font-bold leading-5 text-[#0D0E12] shadow-md">
                                {f}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
        <p className="text-[11px] text-[#9599A5]">
          Standard re-entrant tuning puts G4 above C4 and E4. Click fretboard positions to customize, or press 1–6 to select chords and ↓ / ↑ / Space to strum.
        </p>
      </div>
    </InstrumentWorkspaceFrame>
  );
}
