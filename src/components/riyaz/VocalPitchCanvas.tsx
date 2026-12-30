import { useEffect, useRef } from 'react';
import type { VocalPitchSample } from '@/engines/vocal/VocalPitchEngine';
import { midiToFrequency } from '@/music/theory';
import { midiToSargam, midiToWesternLabel } from '@/instruments/harmonium/tuning/sargam';

interface VocalPitchCanvasProps {
  expectedMidi: number | null;
  tonicMidi: number;
  latestSample: VocalPitchSample | null;
  history: readonly { t: number; hz: number; expectedHz: number | null }[];
  active: boolean;
}

/**
 * Real-time Canvas pitch feedback curve comparing local microphone YIN pitch
 * against the active reference melody note (monophonic target).
 */
export function VocalPitchCanvas({
  expectedMidi,
  tonicMidi,
  latestSample,
  history,
  active,
}: VocalPitchCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const expectedHz = expectedMidi !== null ? midiToFrequency(expectedMidi) : null;
  const detectedHz = latestSample?.voiced ? latestSample.smoothedFrequencyHz : null;
  const cents =
    detectedHz !== null && expectedHz !== null
      ? Math.round(1200 * Math.log2(detectedHz / expectedHz))
      : null;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const width = Math.max(120, canvas.clientWidth);
    const height = Math.max(64, canvas.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#0F1116';
    ctx.fillRect(0, 0, width, height);

    const midY = height / 2;
    // In-tune band (±25 cents)
    ctx.fillStyle = 'rgba(114, 217, 194, 0.08)';
    ctx.fillRect(0, midY - height * 0.14, width, height * 0.28);

    // Target reference line
    ctx.strokeStyle = 'rgba(221, 183, 122, 0.55)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(width, midY);
    ctx.stroke();
    ctx.setLineDash([]);

    if (history.length > 1) {
      const span = 60; // show last ~60 frames
      const slice = history.slice(-span);
      ctx.strokeStyle = '#72D9C2';
      ctx.lineWidth = 2;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < slice.length; i++) {
        const pt = slice[i]!;
        const ref = pt.expectedHz ?? expectedHz;
        if (!ref || pt.hz <= 0) {
          started = false;
          continue;
        }
        const c = 1200 * Math.log2(pt.hz / ref);
        const clamped = Math.max(-150, Math.min(150, c));
        const x = (i / Math.max(1, span - 1)) * width;
        const y = midY - (clamped / 150) * (height * 0.44);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
    }

    if (!active) {
      ctx.fillStyle = 'rgba(149, 153, 165, 0.65)';
      ctx.font = '11px "Manrope", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Enable microphone for live vocal pitch contour', width / 2, midY + 4);
      ctx.textAlign = 'left';
    }
  }, [history, expectedHz, active]);

  const inTune = cents !== null && Math.abs(cents) <= 25;

  return (
    <div className="space-y-2 rounded-xl border border-[rgba(243,240,233,0.09)] bg-[#14161C] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-[#F3F0E9]">Vocal Pitch Contour</span>
          {expectedMidi !== null && (
            <span className="rounded-md border border-[#DDB77A]/30 bg-[#DDB77A]/10 px-1.5 py-0.5 font-mono text-[10px] text-[#DDB77A]">
              Target: {midiToSargam(expectedMidi, tonicMidi).display} ({midiToWesternLabel(expectedMidi)})
            </span>
          )}
        </div>
        <div className="flex items-center gap-3 font-mono text-[11px]">
          <span className="text-[#9599A5]">
            {detectedHz !== null ? `${detectedHz.toFixed(1)} Hz` : '— Hz'}
          </span>
          <span
            className={
              cents === null
                ? 'text-[#9599A5]'
                : inTune
                  ? 'text-[#72D9C2]'
                  : Math.abs(cents) <= 50
                    ? 'text-[#E9A36B]'
                    : 'text-[#E47878]'
            }
          >
            {cents === null ? '— ¢' : `${cents > 0 ? '+' : ''}${cents} ¢`}
          </span>
          <span className="text-[#9599A5]">
            {latestSample ? `${Math.round(latestSample.confidence * 100)}% conf` : '0%'}
          </span>
        </div>
      </div>
      <canvas ref={canvasRef} className="block h-20 w-full rounded-lg border border-[rgba(243,240,233,0.06)]" />
    </div>
  );
}
