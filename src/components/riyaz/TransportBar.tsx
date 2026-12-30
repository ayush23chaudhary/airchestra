import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Square,
  Timer,
} from 'lucide-react';
import type { TransportSnapshot } from '@/music/playback/PlaybackEngine';

const SPEED_PRESETS = [0.25, 0.5, 0.75, 1.0, 1.25, 1.5, 2.0];

interface TransportBarProps {
  snapshot: TransportSnapshot;
  onPlay: () => void;
  onPause: () => void;
  onStop: () => void;
  onRestart: () => void;
  onPrevSection: () => void;
  onNextSection: () => void;
  onSpeedChange: (speed: number) => void;
  onTransposeChange: (semitones: number) => void;
  onToggleLoop: () => void;
  onToggleMetronome: () => void;
  onCountInChange: (bars: number) => void;
}

function fmtTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

export function TransportBar({
  snapshot,
  onPlay,
  onPause,
  onStop,
  onRestart,
  onPrevSection,
  onNextSection,
  onSpeedChange,
  onTransposeChange,
  onToggleLoop,
  onToggleMetronome,
  onCountInChange,
}: TransportBarProps) {
  const isPlaying = snapshot.status === 'playing' || snapshot.status === 'count-in';

  return (
    <div
      data-testid="transport-bar"
      className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[rgba(243,240,233,0.1)] bg-[#17191F]/95 px-3 py-2 backdrop-blur-md"
    >
      {/* Transport core controls */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onPrevSection}
          aria-label="Previous section"
          className="rounded-lg p-1.5 text-[#9599A5] hover:bg-[#20232B] hover:text-[#F3F0E9]"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <button
          type="button"
          data-testid="transport-play-pause"
          onClick={isPlaying ? onPause : onPlay}
          aria-label={isPlaying ? 'Pause playback' : 'Play arrangement'}
          className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#DDB77A] text-[#0D0E12] transition hover:bg-[#e7c792]"
        >
          {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 translate-x-[1px]" />}
        </button>
        <button
          type="button"
          data-testid="transport-stop"
          onClick={onStop}
          aria-label="Stop playback"
          className="rounded-lg p-1.5 text-[#9599A5] hover:bg-[#20232B] hover:text-[#F3F0E9]"
        >
          <Square className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onRestart}
          aria-label="Restart"
          className="rounded-lg p-1.5 text-[#9599A5] hover:bg-[#20232B] hover:text-[#F3F0E9]"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onNextSection}
          aria-label="Next section"
          className="rounded-lg p-1.5 text-[#9599A5] hover:bg-[#20232B] hover:text-[#F3F0E9]"
        >
          <ChevronRight className="h-4 w-4" />
        </button>

        <div className="ml-2 font-mono text-xs text-[#F3F0E9]">
          <span>{fmtTime(snapshot.currentSeconds)}</span>
          <span className="text-[#9599A5]"> / {fmtTime(snapshot.totalSeconds)}</span>
        </div>
        {snapshot.status === 'count-in' && (
          <span className="rounded-md bg-[#E9A36B]/20 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#E9A36B]">
            Count-in {snapshot.countInRemainingBeats}
          </span>
        )}
      </div>

      {/* Speed, Transpose, Loop, Metronome */}
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        <label className="flex items-center gap-1.5 rounded-lg border border-[rgba(243,240,233,0.1)] bg-[#0D0E12] px-2 py-1">
          <span className="text-[#9599A5]">Speed</span>
          <select
            aria-label="Playback speed"
            data-testid="transport-speed-select"
            value={snapshot.speedMultiplier}
            onChange={(e) => onSpeedChange(Number(e.target.value))}
            className="bg-transparent font-mono text-[#72D9C2]"
          >
            {SPEED_PRESETS.map((sp) => (
              <option key={sp} value={sp} className="bg-[#17191F] text-[#F3F0E9]">
                {sp.toFixed(2)}x
              </option>
            ))}
          </select>
          <span className="font-mono text-[#9599A5]">{snapshot.bpm} BPM</span>
        </label>

        <div className="flex items-center gap-1 rounded-lg border border-[rgba(243,240,233,0.1)] bg-[#0D0E12] px-1.5 py-0.5">
          <button
            type="button"
            onClick={() => onTransposeChange(snapshot.transposeSemitones - 1)}
            aria-label="Transpose down one semitone"
            className="px-1 text-[#9599A5] hover:text-[#F3F0E9]"
          >
            −
          </button>
          <span className="min-w-[44px] text-center font-mono text-[#F3F0E9]">
            {snapshot.transposeSemitones > 0
              ? `+${snapshot.transposeSemitones}`
              : snapshot.transposeSemitones}{' '}
            st
          </span>
          <button
            type="button"
            onClick={() => onTransposeChange(snapshot.transposeSemitones + 1)}
            aria-label="Transpose up one semitone"
            className="px-1 text-[#9599A5] hover:text-[#F3F0E9]"
          >
            +
          </button>
        </div>

        <button
          type="button"
          data-testid="transport-loop-toggle"
          onClick={onToggleLoop}
          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 ${
            snapshot.loopEnabled
              ? 'border-[#DDB77A]/50 bg-[#DDB77A]/16 text-[#DDB77A]'
              : 'border-[rgba(243,240,233,0.1)] bg-[#0D0E12] text-[#9599A5]'
          }`}
        >
          <Repeat className="h-3 w-3" />
          Loop
        </button>

        <button
          type="button"
          data-testid="transport-metronome-toggle"
          onClick={onToggleMetronome}
          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 ${
            snapshot.metronomeEnabled
              ? 'border-[#72D9C2]/50 bg-[#72D9C2]/15 text-[#72D9C2]'
              : 'border-[rgba(243,240,233,0.1)] bg-[#0D0E12] text-[#9599A5]'
          }`}
        >
          <Timer className="h-3 w-3" />
          Click
        </button>

        <select
          aria-label="Count-in bars"
          value={snapshot.countInBars}
          onChange={(e) => onCountInChange(Number(e.target.value))}
          className="rounded-lg border border-[rgba(243,240,233,0.1)] bg-[#0D0E12] px-2 py-1 text-[#9599A5]"
        >
          <option value={0}>No count-in</option>
          <option value={1}>1-bar in</option>
          <option value={2}>2-bar in</option>
        </select>
      </div>
    </div>
  );
}
