import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { midiToSargam, midiToWesternLabel } from '@/instruments/harmonium/tuning/sargam';
import {
  beatsToPixels,
  generateDefaultSections,
  getAllVisibleNotes,
  getArrangementDurationBeats,
  pixelsToBeats,
  type MusicArrangement,
} from '@/music/timeline/types';

export type TimelineNotationDisplay = 'sargam' | 'western' | 'both';

interface MusicalTimelineCanvasProps {
  arrangement: MusicArrangement;
  currentBeat: number;
  transposeSemitones: number;
  notationDisplay: TimelineNotationDisplay;
  loopEnabled: boolean;
  loopStartBeat: number;
  loopEndBeat: number;
  pixelsPerBeat: number;
  activeNoteIds: readonly string[];
  expectedMidis?: readonly number[];
  autoFollow?: boolean;
  onSeek: (beat: number) => void;
  onLoopChange?: (startBeat: number, endBeat: number) => void;
}

/**
 * High-performance Canvas scrolling musical timeline for Riyaz Studio.
 * Renders only the visible beat window to remain smooth on long MIDI imports.
 */
export function MusicalTimelineCanvas({
  arrangement,
  currentBeat,
  transposeSemitones,
  notationDisplay,
  loopEnabled,
  loopStartBeat,
  loopEndBeat,
  pixelsPerBeat,
  activeNoteIds,
  expectedMidis = [],
  autoFollow = true,
  onSeek,
  onLoopChange,
}: MusicalTimelineCanvasProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [viewWidth, setViewWidth] = useState(800);
  const [dragMode, setDragMode] = useState<'none' | 'seek' | 'loopA' | 'loopB'>('none');
  const viewStartBeatRef = useRef(0);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w && w > 0) setViewWidth(Math.round(w));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;

    const width = Math.max(100, Math.round(wrap.clientWidth));
    const height = Math.max(110, Math.round(wrap.clientHeight));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const visibleBeats = width / pixelsPerBeat;
    const totalBeats = Math.max(4, getArrangementDurationBeats(arrangement));
    const playheadOffsetBeats = visibleBeats * 0.25;
    if (autoFollow) {
      viewStartBeatRef.current = Math.max(
        0,
        Math.min(Math.max(0, totalBeats - visibleBeats * 0.5), currentBeat - playheadOffsetBeats),
      );
    }
    const startBeat = viewStartBeatRef.current;
    const endBeat = startBeat + visibleBeats;

    // Background
    ctx.fillStyle = '#111319';
    ctx.fillRect(0, 0, width, height);

    const rulerH = 26;
    const laneTop = rulerH + 4;
    const laneH = height - laneTop - 10;

    // Compute visible pitch range
    const notes = getAllVisibleNotes(arrangement);
    let minMidi = 54;
    let maxMidi = 78;
    if (notes.length > 0) {
      let lo = Infinity;
      let hi = -Infinity;
      for (const n of notes) {
        const m = n.midi + transposeSemitones;
        if (m < lo) lo = m;
        if (m > hi) hi = m;
      }
      minMidi = Math.max(24, lo - 2);
      maxMidi = Math.min(108, Math.max(lo + 10, hi + 2));
    }
    const pitchSpan = Math.max(10, maxMidi - minMidi);

    // Loop highlight region
    if (loopEnabled) {
      const lx = beatsToPixels(loopStartBeat, startBeat, pixelsPerBeat);
      const rx = beatsToPixels(loopEndBeat, startBeat, pixelsPerBeat);
      ctx.fillStyle = 'rgba(221, 183, 122, 0.10)';
      ctx.fillRect(lx, 0, Math.max(2, rx - lx), height);
      ctx.fillStyle = '#DDB77A';
      ctx.fillRect(lx - 1, 0, 2.5, height);
      ctx.fillRect(rx - 1, 0, 2.5, height);
      // Small drag handle flags
      ctx.fillRect(lx - 1, 0, 12, 12);
      ctx.fillRect(rx - 11, 0, 12, 12);
      ctx.fillStyle = '#0D0E12';
      ctx.font = 'bold 8px "IBM Plex Mono", monospace';
      ctx.fillText('A', lx + 2, 9);
      ctx.fillText('B', rx - 8, 9);
    }

    // Section markers
    const sections = generateDefaultSections(arrangement);
    ctx.font = '500 9.5px "IBM Plex Mono", monospace';
    for (const sec of sections) {
      if (sec.startBeat > endBeat || sec.endBeat < startBeat) continue;
      const sx = beatsToPixels(sec.startBeat, startBeat, pixelsPerBeat);
      if (sx >= -10 && sx <= width) {
        ctx.fillStyle = 'rgba(169, 149, 239, 0.72)';
        ctx.fillText(sec.name, Math.max(4, sx + 4), 11);
      }
    }

    // Beat / Bar gridlines
    const sig = arrangement.timeSignatures[0] ?? { beat: 0, numerator: 4, denominator: 4 };
    const firstGrid = Math.max(0, Math.floor(startBeat));
    const lastGrid = Math.ceil(Math.min(totalBeats + 2, endBeat));
    for (let b = firstGrid; b <= lastGrid; b++) {
      const x = beatsToPixels(b, startBeat, pixelsPerBeat);
      const isBar = b % sig.numerator === 0;
      ctx.strokeStyle = isBar ? 'rgba(243, 240, 233, 0.14)' : 'rgba(243, 240, 233, 0.05)';
      ctx.lineWidth = isBar ? 1.1 : 1;
      ctx.beginPath();
      ctx.moveTo(x, isBar ? 0 : rulerH);
      ctx.lineTo(x, height);
      ctx.stroke();

      if (isBar || pixelsPerBeat >= 64) {
        ctx.fillStyle = isBar ? 'rgba(243, 240, 233, 0.55)' : 'rgba(149, 153, 165, 0.4)';
        ctx.font = '10px "IBM Plex Mono", monospace';
        const label = isBar ? `${Math.floor(b / sig.numerator) + 1}` : `${(b % sig.numerator) + 1}`;
        ctx.fillText(label, x + 4, 22);
      }
    }

    // Subtle tonic horizontal guide
    const tonicAdjusted = arrangement.tonicMidi + transposeSemitones;
    if (tonicAdjusted >= minMidi && tonicAdjusted <= maxMidi) {
      const ty = laneTop + laneH * (1 - (tonicAdjusted - minMidi) / pitchSpan);
      ctx.strokeStyle = 'rgba(221, 183, 122, 0.16)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(0, ty);
      ctx.lineTo(width, ty);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Ruler divider
    ctx.strokeStyle = 'rgba(243, 240, 233, 0.08)';
    ctx.beginPath();
    ctx.moveTo(0, rulerH);
    ctx.lineTo(width, rulerH);
    ctx.stroke();

    // Notes in visible window
    const activeSet = new Set(activeNoteIds);
    const expectedSet = new Set(expectedMidis);
    const noteH = Math.max(14, Math.min(22, (laneH / pitchSpan) * 1.45));

    for (let i = 0; i < notes.length; i++) {
      const n = notes[i]!;
      if (n.startBeat + n.durationBeats < startBeat - 0.5 || n.startBeat > endBeat + 0.5) continue;

      const soundedMidi = n.midi + transposeSemitones;
      const x = beatsToPixels(n.startBeat, startBeat, pixelsPerBeat);
      const w = Math.max(12, n.durationBeats * pixelsPerBeat - 2);
      const yCenter = laneTop + laneH * (1 - (soundedMidi - minMidi) / pitchSpan);
      const y = Math.max(laneTop, Math.min(height - noteH - 4, yCenter - noteH / 2));

      const isActive = activeSet.has(n.id);
      const isExpected = expectedSet.has(Math.round(soundedMidi));
      const isPast = n.startBeat + n.durationBeats < currentBeat;

      ctx.fillStyle = isActive
        ? '#72D9C2'
        : isExpected
          ? '#DDB77A'
          : isPast
            ? 'rgba(149, 153, 165, 0.25)'
            : 'rgba(169, 149, 239, 0.34)';
      ctx.strokeStyle = isActive
        ? '#b8f4e6'
        : isExpected
          ? '#f0d4a2'
          : 'rgba(243, 240, 233, 0.22)';
      ctx.lineWidth = isActive || isExpected ? 1.5 : 1;

      const r = 5;
      ctx.beginPath();
      ctx.roundRect(x, y, w, noteH, r);
      ctx.fill();
      ctx.stroke();

      // Label text inside note pill
      const sargam = midiToSargam(soundedMidi, arrangement.tonicMidi + transposeSemitones).display;
      const western = midiToWesternLabel(soundedMidi);
      const text =
        w < 40
          ? notationDisplay === 'western'
            ? western
            : sargam
          : notationDisplay === 'sargam'
            ? sargam
            : notationDisplay === 'western'
              ? western
              : `${sargam}·${western}`;

      ctx.fillStyle = isActive || isExpected ? '#0D0E12' : '#F3F0E9';
      ctx.font = '600 10px "Manrope", sans-serif';
      if (w >= 20) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(x + 3, y, Math.max(0, w - 6), noteH);
        ctx.clip();
        ctx.fillText(text, x + 5, y + noteH / 2 + 3.5);
        ctx.restore();
      }
    }

    // Playhead
    const px = beatsToPixels(currentBeat, startBeat, pixelsPerBeat);
    ctx.strokeStyle = '#72D9C2';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px, height);
    ctx.stroke();

    ctx.fillStyle = '#72D9C2';
    ctx.beginPath();
    ctx.moveTo(px - 6, 0);
    ctx.lineTo(px + 6, 0);
    ctx.lineTo(px, 9);
    ctx.closePath();
    ctx.fill();
  }, [
    arrangement,
    currentBeat,
    transposeSemitones,
    notationDisplay,
    loopEnabled,
    loopStartBeat,
    loopEndBeat,
    pixelsPerBeat,
    activeNoteIds,
    expectedMidis,
    autoFollow,
    viewWidth,
  ]);

  const beatFromPointer = (clientX: number): number => {
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect) return 0;
    const x = clientX - rect.left;
    const totalBeats = Math.max(1, getArrangementDurationBeats(arrangement));
    return Math.max(0, Math.min(totalBeats, pixelsToBeats(x, viewStartBeatRef.current, pixelsPerBeat)));
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (loopEnabled && onLoopChange && y < 22) {
      const lx = beatsToPixels(loopStartBeat, viewStartBeatRef.current, pixelsPerBeat);
      const rx = beatsToPixels(loopEndBeat, viewStartBeatRef.current, pixelsPerBeat);
      if (Math.abs(x - lx) < 14) {
        setDragMode('loopA');
        return;
      }
      if (Math.abs(x - rx) < 14) {
        setDragMode('loopB');
        return;
      }
    }

    setDragMode('seek');
    onSeek(beatFromPointer(e.clientX));
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragMode === 'none') return;
    const beat = beatFromPointer(e.clientX);
    if (dragMode === 'seek') {
      onSeek(beat);
    } else if (dragMode === 'loopA' && onLoopChange) {
      onLoopChange(Math.min(beat, loopEndBeat - 0.5), loopEndBeat);
    } else if (dragMode === 'loopB' && onLoopChange) {
      onLoopChange(loopStartBeat, Math.max(beat, loopStartBeat + 0.5));
    }
  };

  const handlePointerUp = () => {
    setDragMode('none');
  };

  return (
    <div
      ref={wrapRef}
      data-testid="musical-timeline"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className="relative h-40 min-h-[130px] w-full shrink-0 cursor-pointer touch-none select-none overflow-hidden rounded-xl border border-[rgba(243,240,233,0.1)] bg-[#111319] sm:h-44"
      title="Click or drag to seek · Drag A/B handles in loop mode"
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
}
