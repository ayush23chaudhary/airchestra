import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import {
  InstrumentWorkspaceFrame,
  type WorkspaceMode,
} from '@/components/instruments/InstrumentWorkspaceFrame';
import { isEditableTarget } from '@/instruments/harmonium/keyboard/keyOwnership';
import { NOTE_NAMES } from '@/music/theory';
import { TAAL_LIST, TAALS, type TaalId } from '@/instruments/tabla/taal';
import {
  TABLA_BOLS,
  TablaAudioEngine,
  type TablaBolId,
} from '@/instruments/tabla/TablaAudioEngine';

export function TablaView() {
  const audioRef = useRef<TablaAudioEngine | null>(null);
  const [mode, setMode] = useState<WorkspaceMode>('play');
  const [dayanMidi, setDayanMidi] = useState(60); // C4
  const [lastBol, setLastBol] = useState<string>('Ready');
  const [flash, setFlash] = useState<'bayan' | 'dayan' | 'both' | null>(null);
  const [bayanBend, setBayanBend] = useState(0);

  // Taal educational cycle state
  const [taalId, setTaalId] = useState<TaalId>('teentaal');
  const [taalBpm, setTaalBpm] = useState(96);
  const [taalRunning, setTaalRunning] = useState(false);
  const [currentBeatIdx, setCurrentBeatIdx] = useState(0);

  const activeTaal = TAALS[taalId];

  useEffect(() => {
    const engine = new TablaAudioEngine();
    audioRef.current = engine;
    return () => {
      engine.dispose();
      audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    audioRef.current?.setDayanTuningMidi(dayanMidi);
  }, [dayanMidi]);

  useEffect(() => {
    audioRef.current?.setBayanBend(bayanBend);
  }, [bayanBend]);

  const triggerBol = useCallback((bol: TablaBolId) => {
    audioRef.current?.playBol(bol, 0.88);
    const spec = TABLA_BOLS.find((b) => b.id === bol);
    setLastBol(spec?.label ?? bol);
    setFlash(spec?.drum ?? 'dayan');
    window.setTimeout(() => setFlash(null), 150);
  }, []);

  // Scoped keyboard listener for configurable bol preset
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const spec = TABLA_BOLS.find((b) => b.keyCode === e.code);
      if (spec) {
        e.preventDefault();
        triggerBol(spec.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [triggerBol]);

  // Educational Taal beat stepper
  useEffect(() => {
    if (!taalRunning) return;
    const ms = Math.max(200, Math.round(60000 / Math.max(40, Math.min(200, taalBpm))));
    const timer = setInterval(() => {
      setCurrentBeatIdx((prev) => (prev + 1) % activeTaal.matras);
    }, ms);
    return () => clearInterval(timer);
  }, [taalRunning, taalBpm, activeTaal.matras]);

  return (
    <InstrumentWorkspaceFrame
      instrumentId="tabla"
      mode={mode}
      onModeChange={setMode}
      onSilenceAll={() => setTaalRunning(false)}
      atmosphereCss="radial-gradient(ellipse at 50% 45%, rgba(233, 163, 107, 0.09) 0%, #0D0E12 70%)"
      bottomExtra={
        <span className="font-mono text-[10.5px] text-[#9599A5]">
          Last Bol: <strong className="text-[#E9A36B]">{lastBol}</strong> · Dayan: {NOTE_NAMES[dayanMidi % 12]}
        </span>
      }
      settingsContent={
        <div className="space-y-4 text-xs">
          <p className="text-[10.5px] text-[#9599A5]">
            Bol keyboard presets are configurable teaching aids; exact stroke mappings vary across tabla gharanas. Sounds are approximate procedural models.
          </p>
          <label className="block space-y-1 text-[#9599A5]">
            <span>Dayan Tuning ({NOTE_NAMES[dayanMidi % 12]}4)</span>
            <select
              data-testid="tabla-tuning-select"
              value={dayanMidi}
              onChange={(e) => setDayanMidi(Number(e.target.value))}
              className="w-full rounded-lg border border-[rgba(243,240,233,0.12)] bg-[#0D0E12] px-2.5 py-1.5 text-[#F3F0E9]"
            >
              {[55, 57, 58, 59, 60, 61, 62, 63, 64, 65, 67].map((m) => (
                <option key={m} value={m}>
                  {NOTE_NAMES[m % 12]} {Math.floor(m / 12) - 1}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1 text-[#9599A5]">
            <span>Bayan Pitch Mod ({bayanBend.toFixed(1)} st)</span>
            <input
              type="range"
              min={-2}
              max={4}
              step={0.1}
              value={bayanBend}
              onChange={(e) => setBayanBend(Number(e.target.value))}
              className="studio-slider w-full"
            />
          </label>
        </div>
      }
    >
      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center gap-5">
        {/* Dual Drumheads + Taal Visualizer */}
        <div className="grid items-center gap-6 lg:grid-cols-5">
          {/* Bayan & Dayan */}
          <div className="flex flex-wrap items-center justify-center gap-6 lg:col-span-3">
            {/* Bayan (larger left metal bass drum) */}
            <div className="flex flex-col items-center gap-2">
              <div
                data-testid="tabla-bayan"
                onPointerDown={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const r = Math.hypot(
                    (e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2),
                    (e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2),
                  );
                  triggerBol(r < 0.48 ? 'ge' : 'ke');
                }}
                onPointerMove={(e) => {
                  if (e.buttons !== 1) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const ny = 1 - (e.clientY - rect.top) / rect.height;
                  setBayanBend(Math.max(-2, Math.min(4, (ny - 0.5) * 6)));
                }}
                className={`relative flex h-44 w-44 cursor-pointer touch-none items-center justify-center rounded-full border-[6px] border-[#8b909d] bg-gradient-to-br from-[#ede0c8] to-[#cbb593] shadow-2xl transition-transform sm:h-52 sm:w-52 ${
                  flash === 'bayan' || flash === 'both' ? 'scale-97 ring-4 ring-[#E9A36B]/60' : ''
                }`}
              >
                <div className="h-20 w-20 translate-x-3 -translate-y-2 rounded-full bg-[#171514] shadow-inner" />
                <span className="absolute bottom-3 rounded bg-black/55 px-2 py-0.5 text-[10px] font-medium text-[#F3F0E9]">
                  Bayan (Ge / Ke)
                </span>
              </div>
              <span className="text-[10.5px] text-[#9599A5]">Drag vertically to bend pitch</span>
            </div>

            {/* Dayan (smaller right wooden treble drum) */}
            <div className="flex flex-col items-center gap-2">
              <div
                data-testid="tabla-dayan"
                onPointerDown={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const r = Math.hypot(
                    (e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2),
                    (e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2),
                  );
                  if (r < 0.36) triggerBol('tun');
                  else if (r < 0.68) triggerBol('tin');
                  else triggerBol('na');
                }}
                className={`relative flex h-36 w-36 cursor-pointer touch-none items-center justify-center rounded-full border-[6px] border-[#5f3720] bg-gradient-to-br from-[#f2e4cc] to-[#d6be9b] shadow-2xl transition-transform sm:h-44 sm:w-44 ${
                  flash === 'dayan' || flash === 'both' ? 'scale-97 ring-4 ring-[#DDB77A]/70' : ''
                }`}
              >
                <div className="h-14 w-14 rounded-full bg-[#171514] shadow-inner" />
                <span className="absolute bottom-2.5 rounded bg-black/55 px-2 py-0.5 text-[10px] font-medium text-[#F3F0E9]">
                  Dayan (Tun / Tin / Na)
                </span>
              </div>
              <span className="text-[10.5px] text-[#9599A5]">Syahi · Inner · Edge zones</span>
            </div>
          </div>

          {/* Circular Taal Learning Visualizer */}
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-[rgba(243,240,233,0.09)] bg-[#15171D] p-4 lg:col-span-2">
            <div className="flex w-full items-center justify-between gap-2">
              <select
                aria-label="Select Taal"
                data-testid="tabla-taal-select"
                value={taalId}
                onChange={(e) => {
                  setTaalId(e.target.value as TaalId);
                  setCurrentBeatIdx(0);
                }}
                className="rounded-lg border border-[rgba(243,240,233,0.12)] bg-[#0D0E12] px-2 py-1 text-xs font-medium text-[#F3F0E9]"
              >
                {TAAL_LIST.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.matras})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setTaalRunning((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg bg-[#DDB77A] px-2.5 py-1 text-xs font-semibold text-[#0D0E12]"
              >
                {taalRunning ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                {taalRunning ? 'Stop' : 'Cycle'}
              </button>
            </div>

            <svg viewBox="0 0 200 200" className="h-44 w-44">
              <circle cx="100" cy="100" r="76" fill="none" stroke="rgba(243,240,233,0.1)" strokeWidth="2" />
              {activeTaal.beats.map((b, i) => {
                const angle = (i / activeTaal.matras) * Math.PI * 2 - Math.PI / 2;
                const x = 100 + Math.cos(angle) * 76;
                const y = 100 + Math.sin(angle) * 76;
                const isCur = i === currentBeatIdx;
                const color =
                  b.marker === 'sam'
                    ? '#DDB77A'
                    : b.marker === 'khali'
                      ? '#72D9C2'
                      : b.marker === 'taali'
                        ? '#E9A36B'
                        : '#363a45';
                return (
                  <g key={b.beat}>
                    <circle
                      cx={x}
                      cy={y}
                      r={isCur ? 11 : b.marker ? 8 : 5.5}
                      fill={isCur ? '#F3F0E9' : color}
                    />
                    <text
                      x={x}
                      y={y + 3}
                      textAnchor="middle"
                      fontSize="7.5"
                      fontWeight="700"
                      fill={isCur ? '#0D0E12' : b.marker ? '#0D0E12' : '#F3F0E9'}
                    >
                      {b.marker === 'sam' ? 'X' : b.marker === 'khali' ? '0' : b.beat}
                    </text>
                  </g>
                );
              })}
              <text x="100" y="96" textAnchor="middle" fill="#DDB77A" fontSize="14" fontWeight="700">
                {activeTaal.beats[currentBeatIdx]?.bol}
              </text>
              <text x="100" y="114" textAnchor="middle" fill="#9599A5" fontSize="9">
                Beat {currentBeatIdx + 1} / {activeTaal.matras}
              </text>
            </svg>

            <p className="text-center text-[10.5px] text-[#9599A5]">
              {activeTaal.vibhagPattern} · {activeTaal.note}
            </p>
            <input
              type="range"
              aria-label="Taal BPM"
              min={50}
              max={160}
              value={taalBpm}
              onChange={(e) => setTaalBpm(Number(e.target.value))}
              className="studio-slider w-full"
            />
          </div>
        </div>

        {/* Playable Bol Preset Pad Bar */}
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
          {TABLA_BOLS.map((b) => (
            <button
              key={b.id}
              type="button"
              data-testid={`tabla-bol-${b.id}`}
              onPointerDown={() => triggerBol(b.id)}
              className="flex flex-col items-center rounded-xl border border-[rgba(243,240,233,0.1)] bg-[#17191F] px-2 py-2.5 text-center transition hover:border-[#DDB77A]/50 active:scale-95"
            >
              <span className="font-display text-xl text-[#F3F0E9]">{b.label}</span>
              <span className="mt-0.5 rounded bg-[#0D0E12] px-1.5 font-mono text-[10px] text-[#DDB77A]">
                {b.keyLabel}
              </span>
            </button>
          ))}
        </div>
      </div>
    </InstrumentWorkspaceFrame>
  );
}
