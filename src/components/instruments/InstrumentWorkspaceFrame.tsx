import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Heart,
  Maximize2,
  Minimize2,
  SlidersHorizontal,
  Timer,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  getInstrumentDescriptor,
  loadFavouriteInstrumentIds,
  recordRecentInstrument,
  toggleFavouriteInstrument,
} from '@/instruments/registry';
import { SharedAudioHost } from '@/music/audio/SharedAudioHost';
import { WebAudioMetronome } from '@/music/playback/metronome';

export type WorkspaceMode = 'play' | 'learn';

interface InstrumentWorkspaceFrameProps {
  instrumentId: string;
  mode: WorkspaceMode;
  onModeChange: (mode: WorkspaceMode) => void;
  showLearnToggle?: boolean;
  bottomExtra?: ReactNode;
  settingsContent?: ReactNode;
  atmosphereCss?: string;
  onSilenceAll: () => void;
  children: ReactNode;
}

/**
 * Shared contextual performance frame for Checkpoint 6 instruments.
 * Shows only relevant controls per instrument; handles fullscreen, mute,
 * master volume, metronome, favourites, recent tracking, and global panic.
 */
export function InstrumentWorkspaceFrame({
  instrumentId,
  mode,
  onModeChange,
  showLearnToggle = true,
  bottomExtra,
  settingsContent,
  atmosphereCss,
  onSilenceAll,
  children,
}: InstrumentWorkspaceFrameProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const metroRef = useRef<WebAudioMetronome | null>(null);
  const metroTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const metroBeatRef = useRef(0);

  const descriptor = getInstrumentDescriptor(instrumentId);
  const [favourites, setFavourites] = useState<string[]>(() => loadFavouriteInstrumentIds());
  const [showSettings, setShowSettings] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [volume, setVolume] = useState(0.8);
  const [muted, setMuted] = useState(false);
  const [metronomeOn, setMetronomeOn] = useState(false);
  const [bpm, setBpm] = useState(90);

  useEffect(() => {
    recordRecentInstrument(instrumentId);
  }, [instrumentId]);

  useEffect(() => {
    SharedAudioHost.setMasterVolume(volume);
  }, [volume]);

  useEffect(() => {
    SharedAudioHost.setMuted(muted);
  }, [muted]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  useEffect(() => {
    if (!metronomeOn) {
      if (metroTimerRef.current) {
        clearInterval(metroTimerRef.current);
        metroTimerRef.current = null;
      }
      return;
    }
    if (!metroRef.current) {
      metroRef.current = new WebAudioMetronome();
    }
    metroRef.current.setVolume(muted ? 0 : volume * 0.8);
    metroBeatRef.current = 0;
    const intervalMs = Math.max(250, Math.round(60000 / Math.max(40, Math.min(220, bpm))));
    metroRef.current.click(true);
    metroBeatRef.current = 1;
    metroTimerRef.current = setInterval(() => {
      metroRef.current?.click(metroBeatRef.current % 4 === 0);
      metroBeatRef.current += 1;
    }, intervalMs);

    return () => {
      if (metroTimerRef.current) {
        clearInterval(metroTimerRef.current);
        metroTimerRef.current = null;
      }
    };
  }, [metronomeOn, bpm, muted, volume]);

  useEffect(() => {
    return () => {
      if (metroTimerRef.current) clearInterval(metroTimerRef.current);
      metroRef.current?.dispose();
    };
  }, []);

  const isFav = favourites.includes(instrumentId);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement && rootRef.current?.requestFullscreen) {
      void rootRef.current.requestFullscreen().catch(() => undefined);
    } else if (document.fullscreenElement && document.exitFullscreen) {
      void document.exitFullscreen().catch(() => undefined);
    }
  };

  return (
    <div
      ref={rootRef}
      data-testid={`workspace-${instrumentId}`}
      className="relative flex h-full w-full flex-col overflow-hidden bg-[#0D0E12] text-[#F3F0E9]"
      style={atmosphereCss ? { backgroundImage: atmosphereCss } : undefined}
    >
      {/* Top Contextual Bar */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[rgba(243,240,233,0.08)] bg-[#111318]/85 px-3 py-2.5 backdrop-blur-md sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <Link
            to="/play"
            aria-label="Back to Instrument Explorer"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[rgba(243,240,233,0.1)] bg-[#17191F] text-[#9599A5] hover:text-[#F3F0E9]"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0">
            <h1 className="truncate font-display text-2xl leading-none text-[#F3F0E9]">
              {descriptor?.name ?? instrumentId}
            </h1>
            <p className="truncate text-[10.5px] text-[#9599A5]">
              {descriptor?.shortTag ?? 'Virtual Instrument'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {showLearnToggle && (
            <div className="flex rounded-xl border border-[rgba(243,240,233,0.1)] bg-[#17191F] p-0.5 text-[11px]">
              {(['play', 'learn'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  data-testid={`ws-mode-${m}`}
                  onClick={() => onModeChange(m)}
                  className={`rounded-lg px-2.5 py-1 font-medium capitalize transition ${
                    mode === m
                      ? 'bg-[#DDB77A]/20 text-[#DDB77A]'
                      : 'text-[#9599A5] hover:text-[#F3F0E9]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => setFavourites(toggleFavouriteInstrument(instrumentId))}
            aria-label={isFav ? 'Remove favourite' : 'Add favourite'}
            className={`rounded-xl border p-2 ${
              isFav
                ? 'border-[#E47878]/45 bg-[#E47878]/12 text-[#E47878]'
                : 'border-[rgba(243,240,233,0.1)] bg-[#17191F] text-[#9599A5] hover:text-[#F3F0E9]'
            }`}
          >
            <Heart className="h-3.5 w-3.5" fill={isFav ? 'currentColor' : 'none'} />
          </button>

          {settingsContent && (
            <button
              type="button"
              data-testid="ws-settings-btn"
              onClick={() => setShowSettings((v) => !v)}
              aria-label="Toggle instrument settings"
              className={`rounded-xl border p-2 ${
                showSettings
                  ? 'border-[#DDB77A]/50 bg-[#DDB77A]/16 text-[#DDB77A]'
                  : 'border-[rgba(243,240,233,0.1)] bg-[#17191F] text-[#9599A5]'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            className="hidden rounded-xl border border-[rgba(243,240,233,0.1)] bg-[#17191F] p-2 text-[#9599A5] hover:text-[#F3F0E9] sm:inline-flex"
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </header>

      {/* Main Content + Optional Settings Sidebar */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <div className="studio-scroll flex min-h-0 flex-1 flex-col overflow-y-auto p-3 sm:p-5">
          {children}
        </div>

        {showSettings && settingsContent && (
          <aside
            data-testid="ws-settings-drawer"
            className="studio-scroll w-72 shrink-0 overflow-y-auto border-l border-[rgba(243,240,233,0.08)] bg-[#13151B]/95 p-4 backdrop-blur-md"
          >
            {settingsContent}
          </aside>
        )}
      </div>

      {/* Bottom Shared Controls */}
      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-[rgba(243,240,233,0.08)] bg-[#111318]/92 px-3 py-2 text-[11px] backdrop-blur-md sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setMuted((v) => !v)}
            aria-label={muted ? 'Unmute' : 'Mute'}
            className="rounded-lg border border-[rgba(243,240,233,0.1)] bg-[#17191F] p-1.5 text-[#9599A5] hover:text-[#F3F0E9]"
          >
            {muted ? <VolumeX className="h-3.5 w-3.5 text-[#E9A36B]" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>
          <input
            type="range"
            aria-label="Master volume"
            min={0}
            max={1}
            step={0.01}
            value={muted ? 0 : volume}
            onChange={(e) => {
              const v = Number(e.target.value);
              setVolume(v);
              if (v > 0 && muted) setMuted(false);
            }}
            className="studio-slider w-20 sm:w-24"
          />
          <span className="w-8 font-mono text-[10px] text-[#9599A5]">
            {muted ? '0%' : `${Math.round(volume * 100)}%`}
          </span>

          <span className="h-4 w-px bg-[rgba(243,240,233,0.1)]" />

          <button
            type="button"
            onClick={() => setMetronomeOn((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 ${
              metronomeOn
                ? 'border-[#72D9C2]/50 bg-[#72D9C2]/16 text-[#72D9C2]'
                : 'border-[rgba(243,240,233,0.1)] bg-[#17191F] text-[#9599A5]'
            }`}
          >
            <Timer className="h-3 w-3" />
            Click
          </button>
          {metronomeOn && (
            <input
              type="number"
              aria-label="Metronome BPM"
              min={40}
              max={220}
              value={bpm}
              onChange={(e) => setBpm(Number(e.target.value))}
              className="w-14 rounded-lg border border-[rgba(243,240,233,0.1)] bg-[#0D0E12] px-1.5 py-0.5 font-mono text-[10.5px] text-[#F3F0E9]"
            />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {bottomExtra}
          <button
            type="button"
            data-testid="ws-panic-btn"
            onClick={() => {
              onSilenceAll();
              SharedAudioHost.panic();
            }}
            className="rounded-lg border border-[rgba(243,240,233,0.12)] bg-[#17191F] px-2.5 py-1 text-[#9599A5] hover:border-[#E47878]/50 hover:text-[#f3b6b6]"
          >
            Silence All
          </button>
        </div>
      </footer>
    </div>
  );
}
