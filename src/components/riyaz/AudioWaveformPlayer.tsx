import { useEffect, useRef, useState } from 'react';
import { Pause, Play, Repeat, Square } from 'lucide-react';
import { getAudioAsset } from '@/music/library/libraryStorage';

interface AudioWaveformPlayerProps {
  audioAssetId: string;
  title: string;
}

const SPEEDS = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0];

/**
 * Local playback, waveform visualization, seek, A-B loop, and pitch-preserving
 * speed adjustment for user-imported WAV / MP3 / M4A recordings stored in IndexedDB.
 * Does NOT fabricate MIDI transcription.
 */
export function AudioWaveformPlayer({ audioAssetId, title }: AudioWaveformPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [peaks, setPeaks] = useState<number[]>([]);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1.0);
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [loopA, setLoopA] = useState(0);
  const [loopB, setLoopB] = useState(10);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    void (async () => {
      try {
        const asset = await getAudioAsset(audioAssetId);
        if (!active) return;
        if (!asset) {
          setError('Audio asset could not be found in local storage.');
          return;
        }
        createdUrl = URL.createObjectURL(asset.blob);
        setObjectUrl(createdUrl);

        // Decode waveform peaks locally
        const arrBuf = await asset.blob.arrayBuffer();
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          try {
            const decoded = await ctx.decodeAudioData(arrBuf.slice(0));
            if (active) {
              setDuration(decoded.duration);
              setLoopB(Math.min(decoded.duration, Math.max(4, decoded.duration * 0.5)));
              const chan = decoded.getChannelData(0);
              const bars = 120;
              const block = Math.max(1, Math.floor(chan.length / bars));
              const nextPeaks: number[] = [];
              for (let i = 0; i < bars; i++) {
                let max = 0;
                const start = i * block;
                for (let j = 0; j < block && start + j < chan.length; j += 4) {
                  const v = Math.abs(chan[start + j] ?? 0);
                  if (v > max) max = v;
                }
                nextPeaks.push(max);
              }
              setPeaks(nextPeaks);
            }
          } finally {
            void ctx.close().catch(() => undefined);
          }
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to decode local audio file.');
        }
      }
    })();

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [audioAssetId]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.playbackRate = speed;
    const extended = el as HTMLAudioElement & { preservesPitch?: boolean };
    if ('preservesPitch' in extended) {
      extended.preservesPitch = true;
    }
  }, [speed, objectUrl]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const w = Math.max(120, canvas.clientWidth);
    const h = Math.max(64, canvas.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#111319';
    ctx.fillRect(0, 0, w, h);

    if (loopEnabled && duration > 0) {
      const ax = (loopA / duration) * w;
      const bx = (loopB / duration) * w;
      ctx.fillStyle = 'rgba(221, 183, 122, 0.14)';
      ctx.fillRect(ax, 0, Math.max(2, bx - ax), h);
    }

    const prog = duration > 0 ? currentTime / duration : 0;
    const mid = h / 2;
    const barW = w / Math.max(1, peaks.length);
    for (let i = 0; i < peaks.length; i++) {
      const p = peaks[i] ?? 0.05;
      const bh = Math.max(3, p * (h - 14));
      const x = i * barW;
      ctx.fillStyle = i / peaks.length <= prog ? '#72D9C2' : 'rgba(243, 240, 233, 0.28)';
      ctx.fillRect(x, mid - bh / 2, Math.max(1.5, barW - 1.5), bh);
    }

    const px = prog * w;
    ctx.strokeStyle = '#DDB77A';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px, h);
    ctx.stroke();
  }, [peaks, currentTime, duration, loopEnabled, loopA, loopB]);

  const fmt = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  if (error) {
    return (
      <div className="rounded-xl border border-[#E47878]/35 bg-[#E47878]/10 p-4 text-xs text-[#f3b6b6]">
        {error}
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-2xl border border-[rgba(243,240,233,0.1)] bg-[#17191F] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-[#F3F0E9]">{title}</p>
          <p className="text-[11px] text-[#9599A5]">
            User-provided local audio recording — automatic note extraction is not claimed for raw audio.
          </p>
        </div>
        <span className="font-mono text-xs text-[#DDB77A]">
          {fmt(currentTime)} / {fmt(duration)}
        </span>
      </div>

      {objectUrl && (
        <audio
          ref={audioRef}
          src={objectUrl}
          onTimeUpdate={(e) => {
            const t = e.currentTarget.currentTime;
            if (loopEnabled && t >= loopB) {
              e.currentTarget.currentTime = loopA;
              setCurrentTime(loopA);
            } else {
              setCurrentTime(t);
            }
          }}
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setDuration(d);
          }}
          onEnded={() => setPlaying(false)}
        />
      )}

      <canvas
        ref={canvasRef}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
          if (audioRef.current && duration > 0) {
            audioRef.current.currentTime = frac * duration;
            setCurrentTime(frac * duration);
          }
        }}
        className="block h-24 w-full cursor-pointer rounded-xl border border-[rgba(243,240,233,0.08)]"
      />

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            const el = audioRef.current;
            if (!el) return;
            if (playing) {
              el.pause();
              setPlaying(false);
            } else {
              void el.play().then(() => setPlaying(true)).catch(() => undefined);
            }
          }}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#DDB77A] px-3 py-1.5 text-xs font-semibold text-[#0D0E12]"
        >
          {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          {playing ? 'Pause' : 'Play'}
        </button>
        <button
          type="button"
          onClick={() => {
            const el = audioRef.current;
            if (!el) return;
            el.pause();
            el.currentTime = 0;
            setCurrentTime(0);
            setPlaying(false);
          }}
          className="inline-flex items-center gap-1 rounded-lg border border-[rgba(243,240,233,0.12)] bg-[#20232B] px-2.5 py-1.5 text-xs text-[#F3F0E9]"
        >
          <Square className="h-3 w-3" />
          Stop
        </button>
        <button
          type="button"
          onClick={() => setLoopEnabled((v) => !v)}
          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs ${
            loopEnabled
              ? 'border-[#DDB77A]/50 bg-[#DDB77A]/15 text-[#DDB77A]'
              : 'border-[rgba(243,240,233,0.12)] bg-[#20232B] text-[#9599A5]'
          }`}
        >
          <Repeat className="h-3.5 w-3.5" />
          A–B Loop
        </button>

        {loopEnabled && (
          <div className="flex items-center gap-2 font-mono text-[11px] text-[#9599A5]">
            <button
              type="button"
              onClick={() => setLoopA(Math.min(currentTime, Math.max(0, loopB - 0.5)))}
              className="rounded border border-[rgba(243,240,233,0.12)] px-1.5 py-0.5 hover:text-[#F3F0E9]"
            >
              Set A ({fmt(loopA)})
            </button>
            <button
              type="button"
              onClick={() => setLoopB(Math.max(currentTime, Math.min(duration, loopA + 0.5)))}
              className="rounded border border-[rgba(243,240,233,0.12)] px-1.5 py-0.5 hover:text-[#F3F0E9]"
            >
              Set B ({fmt(loopB)})
            </button>
          </div>
        )}

        <div className="ml-auto flex items-center gap-1">
          {SPEEDS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSpeed(s)}
              className={`rounded-md px-2 py-1 font-mono text-[11px] ${
                speed === s
                  ? 'bg-[#72D9C2]/20 text-[#72D9C2]'
                  : 'text-[#9599A5] hover:bg-[#20232B] hover:text-[#F3F0E9]'
              }`}
            >
              {s}x
            </button>
          ))}
        </div>
      </div>
      <p className="text-[10.5px] text-[#9599A5]">
        Independent pitch-shift transposition is not applied to raw audio files; playback speed preserves pitch where supported by the browser.
      </p>
    </div>
  );
}
