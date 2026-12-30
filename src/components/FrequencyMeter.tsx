import { useEffect, useRef } from 'react';
import type { AirStringsRuntime } from '@/engines/runtime/AirStringsRuntime';
import { frequencyToMidi, midiToNoteName } from '@/music/theory';
import { clamp } from '@/utils/math';

interface FrequencyMeterProps {
  runtime: AirStringsRuntime | null;
}

/**
 * Compact live sound frequency meter mounted in the top corner.
 * Reads measured autocorrelation pitch directly from the Web Audio AnalyserNode
 * and updates DOM refs in place so React never re-renders at frame rate.
 */
export function FrequencyMeter({ runtime }: FrequencyMeterProps) {
  const hzRef = useRef<HTMLSpanElement | null>(null);
  const noteRef = useRef<HTMLSpanElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const dotRef = useRef<HTMLSpanElement | null>(null);
  const lastActiveMsRef = useRef<number>(0);

  useEffect(() => {
    if (!runtime) return;

    let rafId: number | null = null;
    let lastSampleMs = 0;

    // Also update instantly when a string is plucked (great for polyphonic chords where
    // autocorrelation may read a combined waveform briefly before locking onto fundamental).
    let lastPluckLabel = '';
    const unsubPluck = runtime.onPluck((ev) => {
      lastPluckLabel = ev.label;
      lastActiveMsRef.current = performance.now();
    });

    const tick = (nowMs: number) => {
      // Sample at ~20 Hz (50ms) — crisp and readable while very light on CPU.
      if (nowMs - lastSampleMs >= 50) {
        lastSampleMs = nowMs;
        const { frequencyHz, rms } = runtime.audio.getLiveFrequency();
        const hzEl = hzRef.current;
        const noteEl = noteRef.current;
        const barEl = barRef.current;
        const dotEl = dotRef.current;

        const level = clamp(rms * 6.5, 0, 1);
        if (frequencyHz !== null) {
          lastActiveMsRef.current = nowMs;
          const midi = frequencyToMidi(frequencyHz);
          const note = midi !== null ? midiToNoteName(midi) : '--';
          if (hzEl) hzEl.textContent = `${frequencyHz.toFixed(1)} Hz`;
          if (noteEl) noteEl.textContent = note;
          if (barEl) {
            // Map 100 Hz – 1000 Hz logarithmically onto bar width for musical feel.
            const logPos = clamp((Math.log2(frequencyHz) - Math.log2(100)) / (Math.log2(1000) - Math.log2(100)), 0.08, 1);
            barEl.style.width = `${Math.round(logPos * 100)}%`;
            barEl.style.opacity = `${0.45 + level * 0.55}`;
          }
          if (dotEl) {
            dotEl.style.opacity = `${0.4 + level * 0.6}`;
            dotEl.style.transform = `scale(${1 + level * 0.4})`;
          }
        } else if (nowMs - lastActiveMsRef.current > 900) {
          if (hzEl) hzEl.textContent = '— Hz';
          if (noteEl) noteEl.textContent = '--';
          if (barEl) {
            barEl.style.width = '0%';
            barEl.style.opacity = '0.25';
          }
          if (dotEl) {
            dotEl.style.opacity = '0.35';
            dotEl.style.transform = 'scale(1)';
          }
        } else if (lastPluckLabel && noteEl && noteEl.textContent === '--') {
          noteEl.textContent = lastPluckLabel;
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      unsubPluck();
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [runtime]);

  return (
    <div
      data-testid="frequency-meter"
      aria-label="Live sound frequency meter"
      className="pointer-events-auto flex items-center gap-2 rounded-full border border-[#8C96A8]/20 bg-[#11151D]/82 px-2.5 py-1 font-mono text-[10.5px] backdrop-blur-md"
      title="Measured dominant output frequency (Web Audio AnalyserNode autocorrelation)"
    >
      <span
        ref={dotRef}
        aria-hidden="true"
        className="h-1.5 w-1.5 rounded-full bg-[#5DE4FF] opacity-35 shadow-[0_0_8px_rgba(93,228,255,0.85)] transition-transform duration-75"
      />
      <span
        ref={noteRef}
        className="w-6 text-center font-semibold text-[#5DE4FF] tabular-nums"
      >
        --
      </span>
      <span className="h-3 w-px bg-[#8C96A8]/25" />
      <span
        ref={hzRef}
        data-testid="frequency-meter-hz"
        className="w-15 text-right text-[#F2F5FA] tabular-nums"
      >
        — Hz
      </span>
      <div
        aria-hidden="true"
        className="hidden h-1 w-10 overflow-hidden rounded-full bg-[#8C96A8]/20 md:block"
      >
        <div
          ref={barRef}
          className="h-full w-0 rounded-full bg-gradient-to-r from-[#5DE4FF] to-[#A78BFA] transition-[width] duration-75"
        />
      </div>
    </div>
  );
}
