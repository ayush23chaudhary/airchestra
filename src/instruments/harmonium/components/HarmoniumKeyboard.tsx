import { useMemo, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { codeToShortLabel } from '@/instruments/harmonium/presets/presets';
import {
  isBlackKey,
  midiToSargam,
  midiToWesternLabel,
} from '@/instruments/harmonium/tuning/sargam';
import type { HarmoniumConfiguration } from '@/instruments/harmonium/types';

interface HarmoniumKeyboardProps {
  config: HarmoniumConfiguration;
  activeNotes: readonly number[];
  expectedMidi: number | null;
  onNoteOn: (midi: number, source: 'pointer' | 'touch', sourceId: string) => void;
  onNoteOff: (source: 'pointer' | 'touch', sourceId: string) => void;
}

interface WhiteKeyEntry {
  midi: number;
  index: number;
}

interface BlackKeyEntry {
  midi: number;
  /** Left edge position in white-key index units (0..whiteCount). */
  leftWhiteIndex: number;
}

/**
 * Realistic chromatic Indian harmonium keyboard supporting:
 * - Accurate white & raised black key geometry (groups of 2 & 3, no black key between E-F or B-C).
 * - Multi-touch, pointer capture, glissando drag between white & black keys.
 * - Translucent physical laptop keycap instructions, Sargam swaras, and Western labels.
 * - Visual pressed state driven by actual key ownership (independent of air pressure).
 */
export function HarmoniumKeyboard({
  config,
  activeNotes,
  expectedMidi,
  onNoteOn,
  onNoteOff,
}: HarmoniumKeyboardProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pointerDownRef = useRef<Map<number, { midi: number; source: 'pointer' | 'touch' }>>(
    new Map(),
  );

  // Full 3-octave desktop keyboard (C3..C6) or compact mapped-focused range (C4..F5).
  const startMidi = config.fullKeyboardRange ? 48 : 60;
  const endMidi = config.fullKeyboardRange ? 84 : 77;

  const { whiteKeys, blackKeys, codeByMidi } = useMemo(() => {
    const whites: WhiteKeyEntry[] = [];
    const blacks: BlackKeyEntry[] = [];
    let whiteIdx = 0;

    for (let m = startMidi; m <= endMidi; m++) {
      if (isBlackKey(m)) {
        // Place black key straddling the boundary between previous and next white key.
        blacks.push({ midi: m, leftWhiteIndex: whiteIdx - 0.34 });
      } else {
        whites.push({ midi: m, index: whiteIdx });
        whiteIdx += 1;
      }
    }

    const revMap = new Map<number, string>();
    for (const [code, semitone] of Object.entries(config.keyMap)) {
      const sounding = 60 + config.octaveShift * 12 + config.transposeSemitones + semitone;
      revMap.set(sounding, codeToShortLabel(code));
    }

    return { whiteKeys: whites, blackKeys: blacks, codeByMidi: revMap };
  }, [startMidi, endMidi, config.keyMap, config.octaveShift, config.transposeSemitones]);

  const activeSet = useMemo(() => new Set(activeNotes), [activeNotes]);
  const whiteCount = whiteKeys.length;
  const blackWidthPct = (0.68 / whiteCount) * 100;

  const hitTestKey = (clientX: number, clientY: number): number | null => {
    const el = containerRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const rx = (clientX - rect.left) / rect.width;
    const ry = (clientY - rect.top) / rect.height;
    if (rx < 0 || rx > 1 || ry < 0 || ry > 1) return null;

    // Check raised black keys first (upper 61% of keyboard height).
    if (ry <= 0.62) {
      const whitePos = rx * whiteCount;
      for (let i = 0; i < blackKeys.length; i++) {
        const bk = blackKeys[i]!;
        if (whitePos >= bk.leftWhiteIndex && whitePos <= bk.leftWhiteIndex + 0.68) {
          return bk.midi;
        }
      }
    }

    const wIdx = Math.min(whiteCount - 1, Math.max(0, Math.floor(rx * whiteCount)));
    return whiteKeys[wIdx]?.midi ?? null;
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    const midi = hitTestKey(e.clientX, e.clientY);
    if (midi === null) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const source: 'pointer' | 'touch' = e.pointerType === 'touch' ? 'touch' : 'pointer';
    pointerDownRef.current.set(e.pointerId, { midi, source });
    onNoteOn(midi, source, `ptr-${e.pointerId}`);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const entry = pointerDownRef.current.get(e.pointerId);
    if (!entry) return;
    const midi = hitTestKey(e.clientX, e.clientY);
    if (midi === null || midi === entry.midi) return;
    // Glissando slide cleanly transfers ownership from old key to new key.
    entry.midi = midi;
    onNoteOn(midi, entry.source, `ptr-${e.pointerId}`);
  };

  const handlePointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    const entry = pointerDownRef.current.get(e.pointerId);
    if (!entry) return;
    pointerDownRef.current.delete(e.pointerId);
    onNoteOff(entry.source, `ptr-${e.pointerId}`);
  };

  const showHints = config.showKeyboardHints && config.assistancePreset !== 'professional';
  const showSargam = config.notationMode === 'sargam' || config.notationMode === 'both';
  const showWestern = config.notationMode === 'western' || config.notationMode === 'both';
  const hintScale = config.assistancePreset === 'beginner' ? 'text-[10.5px]' : 'text-[9px]';
  const hintOpacity = Math.max(0, Math.min(1, config.keyboardHintOpacity));

  return (
    <div
      ref={containerRef}
      data-testid="harmonium-keyboard"
      aria-label="Playable harmonium keyboard"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      className="relative h-48 w-full touch-none select-none overflow-hidden rounded-lg border border-[#352018] bg-[#171614] p-1 shadow-[inset_0_8px_18px_rgba(0,0,0,0.65)] sm:h-56"
    >
      {/* Subtle crimson felt strip along the top of the keybed */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-1 top-1 z-0 h-2 bg-gradient-to-b from-[#4a1818] to-[#260b0b]"
      />

      {/* White Keys */}
      <div className="relative z-10 flex h-full w-full gap-[2px] pt-1.5">
        {whiteKeys.map((wk) => {
          const pressed = activeSet.has(wk.midi);
          const isTarget = expectedMidi === wk.midi;
          const isTonic = ((wk.midi - config.tonicMidi) % 12 + 12) % 12 === 0;
          const keyHint = codeByMidi.get(wk.midi);
          const sargam = midiToSargam(wk.midi, config.tonicMidi);
          const western = midiToWesternLabel(wk.midi);

          return (
            <div
              key={wk.midi}
              data-testid={`harmonium-key-${wk.midi}`}
              data-pressed={pressed ? 'true' : 'false'}
              style={{
                transform: pressed ? 'translateY(3px)' : 'translateY(0px)',
              }}
              className={`relative flex flex-1 flex-col items-center justify-end rounded-b-[5px] border border-[#9d8f77]/50 pb-2 transition-all duration-75 ${
                pressed
                  ? 'bg-gradient-to-b from-[#e8cf97] to-[#d9b874] shadow-[inset_0_5px_10px_rgba(53,32,24,0.35)]'
                  : isTarget
                    ? 'bg-gradient-to-b from-[#fff3d1] to-[#ecd08a] shadow-[inset_0_0_0_2px_#CBA66B,0_4px_6px_rgba(0,0,0,0.35)]'
                    : keyHint
                      ? 'bg-gradient-to-b from-[#f8f3e9] to-[#ece3d1] shadow-[0_4px_6px_rgba(0,0,0,0.35)]'
                      : 'bg-gradient-to-b from-[#ece4d5] to-[#ddd2be] shadow-[0_3px_5px_rgba(0,0,0,0.3)]'
              }`}
            >
              {/* Subtle tonic indicator dot */}
              {isTonic && (
                <span
                  aria-hidden="true"
                  className="mb-auto mt-1 h-1 w-1 rounded-full bg-[#CBA66B]/85"
                />
              )}

              {/* Translucent Physical Keycap Hint */}
              {showHints && keyHint && (
                <span
                  data-testid={`key-hint-${wk.midi}`}
                  style={{ opacity: hintOpacity }}
                  className={`mb-1 flex h-5 min-w-5 items-center justify-center rounded border border-[#67412B]/40 bg-[#352018]/12 px-1 font-mono font-bold text-[#352018] ${hintScale}`}
                >
                  {keyHint}
                </span>
              )}

              {/* Indian Sargam Label */}
              {showSargam && (
                <span
                  data-testid={`key-sargam-${wk.midi}`}
                  className={`text-[10px] leading-tight font-semibold ${
                    pressed ? 'text-[#28160d]' : 'text-[#67412B]'
                  }`}
                >
                  {config.showOctaveMarkings ? sargam.display : sargam.short}
                </span>
              )}

              {/* Western Pitch Label */}
              {showWestern && (
                <span className="font-mono text-[8.5px] leading-tight text-[#6f6250]">
                  {western}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* Raised Black Keys */}
      {blackKeys.map((bk) => {
        const pressed = activeSet.has(bk.midi);
        const isTarget = expectedMidi === bk.midi;
        const keyHint = codeByMidi.get(bk.midi);
        const sargam = midiToSargam(bk.midi, config.tonicMidi);
        const western = midiToWesternLabel(bk.midi);
        const leftPct = (bk.leftWhiteIndex / whiteCount) * 100;

        return (
          <div
            key={bk.midi}
            data-testid={`harmonium-key-${bk.midi}`}
            data-pressed={pressed ? 'true' : 'false'}
            style={{
              left: `${leftPct}%`,
              width: `${blackWidthPct}%`,
              transform: pressed ? 'translateY(3px)' : 'translateY(0px)',
            }}
            className={`pointer-events-none absolute top-1.5 z-20 flex h-[60%] flex-col items-center justify-end rounded-b-[4px] border border-black/80 pb-1.5 transition-all duration-75 ${
              pressed
                ? 'bg-gradient-to-b from-[#3d3124] to-[#67412B] shadow-[inset_0_2px_6px_rgba(0,0,0,0.65)]'
                : isTarget
                  ? 'bg-gradient-to-b from-[#5d4226] to-[#2c2118] shadow-[inset_0_0_0_1.5px_#EBC580,0_5px_8px_rgba(0,0,0,0.6)]'
                  : 'bg-gradient-to-b from-[#2a2723] via-[#171614] to-[#0f0e0d] shadow-[0_6px_8px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.12)]'
            }`}
          >
            {showHints && keyHint && (
              <span
                style={{ opacity: hintOpacity }}
                className="mb-1 flex h-4 min-w-4 items-center justify-center rounded border border-[#CBA66B]/45 bg-[#CBA66B]/18 px-0.5 font-mono text-[8.5px] font-bold text-[#F3ECE1]"
              >
                {keyHint}
              </span>
            )}
            {showSargam && (
              <span className="text-[8.5px] leading-tight font-medium text-[#EBC580]">
                {config.showOctaveMarkings ? sargam.display : sargam.short}
              </span>
            )}
            {showWestern && (
              <span className="font-mono text-[7px] leading-tight text-[#b7aa98]">
                {western}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
