import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Compass,
  Drum,
  FilePlus2,
  Library,
  Sparkles,
  X,
} from 'lucide-react';
import { AppShell } from '@/components/ui/AppShell';
import { InstrumentPreviewSvg, type PreviewInstrumentId } from '@/components/ui/InstrumentPreviewSvg';
import { EmptyState } from '@/components/ui/StudioPrimitives';
import { AddMusicModal } from '@/components/riyaz/AddMusicModal';
import {
  listAllArrangements,
  listPracticeSessions,
  loadLibraryPrefs,
  type PracticeSessionRecord,
} from '@/music/library/libraryStorage';
import type { MusicArrangement } from '@/music/timeline/types';
import { listSavedInstruments, type SavedInstrument } from '@/studio/instrumentStorage';

const FEATURED_INSTRUMENTS: Array<{
  id: PreviewInstrumentId;
  name: string;
  family: string;
  detail: string;
  to: string;
}> = [
  {
    id: 'piano',
    name: 'Piano',
    family: 'Keyboard · 88 Keys',
    detail: 'Play A0–C8 with multi-partial synthesis, Space sustain pedal, and a Smart Chord Assistant.',
    to: '/play/piano',
  },
  {
    id: 'harmonium',
    name: 'Harmonium',
    family: 'Free-reed · Bellows',
    detail: 'Play with your laptop keyboard, translucent Sargam hints, and expressive bellows. No camera needed.',
    to: '/play/harmonium',
  },
  {
    id: 'tabla',
    name: 'Indian Tabla',
    family: 'Percussion · Taal',
    detail: 'Dayan & Bayan regions, 8 configurable bol presets, Bayan pitch bend, and circular Taal visualizer.',
    to: '/play/tabla',
  },
  {
    id: 'harp',
    name: 'Virtual Harp',
    family: 'Plucked · 4–16 Strings',
    detail: 'Sweep across tuned Karplus-Strong strings with mouse, touch, or optional webcam hand tracking.',
    to: '/play/harp',
  },
];

function getGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good morning';
  if (hr < 17) return 'Good afternoon';
  return 'Good evening';
}

export function HomePage() {
  const navigate = useNavigate();
  const [arrangements, setArrangements] = useState<MusicArrangement[]>([]);
  const [sessions, setSessions] = useState<PracticeSessionRecord[]>([]);
  const [customInstruments, setCustomInstruments] = useState<SavedInstrument[]>([]);
  const [addOpen, setAddOpen] = useState(false);
  const [showWelcomeBanner, setShowWelcomeBanner] = useState(() => {
    try {
      return localStorage.getItem('airstrings:guide-banner-dismissed:v1') !== '1';
    } catch {
      return true;
    }
  });

  const prefs = loadLibraryPrefs();

  useEffect(() => {
    let active = true;
    void Promise.all([
      listAllArrangements(),
      listPracticeSessions(),
      listSavedInstruments(),
    ]).then(([arrs, sess, insts]) => {
      if (!active) return;
      setArrangements(arrs);
      setSessions(sess);
      setCustomInstruments(insts);
    });
    return () => {
      active = false;
    };
  }, []);

  const lastSession = sessions[0] ?? null;
  const userArrangements = arrangements.filter((a) => a.source.kind !== 'exercise');
  const activeSessions = sessions.filter((s) => s.countsTowardScore);
  const totalPracticeMin = Math.round(
    activeSessions.reduce((sum, s) => sum + s.durationSec, 0) / 60,
  );

  return (
    <AppShell>
      <div className="mx-auto max-w-6xl space-y-8">
        {/* Contextual Greeting & Primary Actions */}
        <section className="flex flex-col gap-5 border-b border-[rgba(243,240,233,0.08)] pb-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-[11px] font-semibold tracking-[0.18em] text-[#DDB77A] uppercase">
              Personal Music Studio
            </p>
            <h1 className="mt-1.5 font-display text-4xl leading-[1.02] text-[#F3F0E9] sm:text-5xl">
              {getGreeting()}, welcome to AirStrings.
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#9599A5]">
              Play locally crafted virtual instruments, create custom spatial strings, or practice notations and MIDI in Riyaz Studio.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to="/riyaz"
              data-testid="home-start-riyaz"
              className="inline-flex items-center gap-2 rounded-xl bg-[#DDB77A] px-4 py-2.5 text-xs font-semibold text-[#0D0E12] transition hover:bg-[#e7c792]"
            >
              <Compass className="h-4 w-4" />
              Open Riyaz Studio
            </Link>
            <Link
              to="/guide"
              data-testid="home-open-guide"
              className="inline-flex items-center gap-2 rounded-xl border border-[rgba(243,240,233,0.14)] bg-[#17191F] px-4 py-2.5 text-xs font-medium text-[#F3F0E9] transition hover:border-[#72D9C2]/45"
            >
              <BookOpen className="h-4 w-4 text-[#DDB77A]" />
              Feature Guide
            </Link>
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-[rgba(243,240,233,0.14)] bg-[#17191F] px-4 py-2.5 text-xs font-medium text-[#F3F0E9] transition hover:border-[#DDB77A]/45"
            >
              <FilePlus2 className="h-4 w-4 text-[#72D9C2]" />
              Import Music
            </button>
          </div>
        </section>

        {/* First-Visit Consumer Discovery Banner (dismissible, never blocks navigation) */}
        {showWelcomeBanner && (
          <section className="flex flex-col gap-3 rounded-2xl border border-[#72D9C2]/30 bg-gradient-to-r from-[#131a1c] to-[#17191F] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-[10.5px] font-semibold tracking-[0.14em] text-[#72D9C2] uppercase">
                New to AirStrings?
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-[#c6c9d2]">
                Explore all 10 local instruments, webcam <strong>AirDrums</strong> (Air / Surface / Precision modes), <strong>Custom Studio</strong> pinch-to-create strings, and <strong>Riyaz Studio</strong> in one quick guide.
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Link
                to="/guide"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#72D9C2] px-3.5 py-2 text-xs font-semibold text-[#0D0E12]"
              >
                Explore Guide
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <button
                type="button"
                aria-label="Dismiss welcome guide banner"
                onClick={() => {
                  setShowWelcomeBanner(false);
                  try {
                    localStorage.setItem('airstrings:guide-banner-dismissed:v1', '1');
                  } catch {
                    // ignore
                  }
                }}
                className="rounded-lg p-1.5 text-[#9599A5] hover:bg-[#20232B] hover:text-[#F3F0E9]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </section>
        )}

        {/* Continue Last Session (only when genuine history exists) */}
        {(lastSession || prefs.lastRoute) && (
          <section className="rounded-2xl border border-[#DDB77A]/25 bg-gradient-to-r from-[#191614] to-[#17191F] p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-[10.5px] font-semibold tracking-[0.14em] text-[#DDB77A] uppercase">
                  Continue where you left off
                </p>
                <h2 className="mt-1 text-base font-semibold text-[#F3F0E9]">
                  {lastSession ? lastSession.arrangementTitle : 'Recent studio workspace'}
                </h2>
                <p className="mt-0.5 text-xs text-[#9599A5]">
                  {lastSession
                    ? `${lastSession.mode.replace('-', ' ')} · ${lastSession.instrumentId} · ${Math.round(lastSession.durationSec)}s`
                    : `Last visited ${prefs.lastRoute}`}
                </p>
              </div>
              <Link
                to={
                  lastSession
                    ? `/riyaz/${lastSession.arrangementId}`
                    : prefs.lastRoute ?? '/play/harmonium'
                }
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#DDB77A]/40 bg-[#DDB77A]/14 px-3.5 py-2 text-xs font-semibold text-[#DDB77A] hover:bg-[#DDB77A]/22"
              >
                Resume
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </section>
        )}

        {/* Flagship Spatial Experiences Spotlight */}
        <section className="space-y-3">
          <h2 className="font-display text-2xl text-[#F3F0E9]">Featured Experiences</h2>
          <div className="grid gap-3.5 md:grid-cols-3">
            <Link
              to="/play/drums/air"
              data-testid="home-spotlight-airdrums"
              className="group flex flex-col justify-between rounded-2xl border border-[#E9A36B]/30 bg-gradient-to-br from-[#201915] to-[#17191F] p-4 transition hover:border-[#E9A36B]/60"
            >
              <div>
                <p className="inline-flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.14em] text-[#E9A36B] uppercase">
                  <Drum className="h-3.5 w-3.5" />
                  AirDrums · Webcam Optional
                </p>
                <h3 className="mt-1.5 text-base font-semibold text-[#F3F0E9]">Play Drums in the Air</h3>
                <p className="mt-1 text-xs leading-relaxed text-[#9599A5]">
                  Air Mode (2 index fingers), Surface Mode (mic tap fusion), or Precision Mode (coloured tape tips) with Ghost Drummer.
                </p>
              </div>
              <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[#E9A36B]">
                Launch AirDrums
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
              </span>
            </Link>

            <Link
              to="/create"
              className="group flex flex-col justify-between rounded-2xl border border-[#A995EF]/30 bg-gradient-to-br from-[#191724] to-[#17191F] p-4 transition hover:border-[#A995EF]/60"
            >
              <div>
                <p className="inline-flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.14em] text-[#A995EF] uppercase">
                  <Sparkles className="h-3.5 w-3.5" />
                  Custom Studio · Two-Hand Pinch
                </p>
                <h3 className="mt-1.5 text-base font-semibold text-[#F3F0E9]">Build Your Own Instrument</h3>
                <p className="mt-1 text-xs leading-relaxed text-[#9599A5]">
                  Pinch both hands in mid-air or drag with a mouse to stretch, tune, play, and save custom string layouts locally.
                </p>
              </div>
              <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[#A995EF]">
                Open Custom Studio
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
              </span>
            </Link>

            <Link
              to="/riyaz"
              className="group flex flex-col justify-between rounded-2xl border border-[#72D9C2]/30 bg-gradient-to-br from-[#141d1e] to-[#17191F] p-4 transition hover:border-[#72D9C2]/60"
            >
              <div>
                <p className="inline-flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.14em] text-[#72D9C2] uppercase">
                  <Compass className="h-3.5 w-3.5" />
                  Riyaz Studio · Learn &amp; Sing
                </p>
                <h3 className="mt-1.5 text-base font-semibold text-[#F3F0E9]">Practice Any Notation</h3>
                <p className="mt-1 text-xs leading-relaxed text-[#9599A5]">
                  Paste Sargam or Western notes, import MIDI/MusicXML, adjust tempo independently, and get real-time vocal pitch feedback.
                </p>
              </div>
              <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[#72D9C2]">
                Start Practicing
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
              </span>
            </Link>
          </div>
        </section>

        {/* Featured Instruments */}
        <section className="space-y-4">
          <div className="flex items-end justify-between">
            <div>
              <h2 className="font-display text-2xl text-[#F3F0E9]">Instruments</h2>
              <p className="text-xs text-[#9599A5]">
                All synthesis runs locally via Web Audio API — no camera or microphone required to play.
              </p>
            </div>
            <Link to="/play" className="shrink-0 whitespace-nowrap text-xs font-medium text-[#DDB77A] hover:underline">
              View all
            </Link>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURED_INSTRUMENTS.map((inst) => (
              <Link
                key={inst.id}
                to={inst.to}
                data-testid={`home-card-${inst.id}`}
                className="group flex flex-col overflow-hidden rounded-2xl border border-[rgba(243,240,233,0.08)] bg-[#17191F] transition hover:border-[#DDB77A]/45"
              >
                <div className="aspect-[2/1] w-full overflow-hidden border-b border-[rgba(243,240,233,0.07)]">
                  <InstrumentPreviewSvg
                    id={inst.id}
                    className="h-full w-full transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                </div>
                <div className="flex flex-1 flex-col p-4">
                  <p className="text-[10px] font-semibold tracking-[0.12em] text-[#DDB77A] uppercase">
                    {inst.family}
                  </p>
                  <h3 className="mt-1 text-base font-semibold text-[#F3F0E9]">{inst.name}</h3>
                  <p className="mt-1.5 flex-1 text-xs leading-relaxed text-[#9599A5]">
                    {inst.detail}
                  </p>
                  <span className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-[#72D9C2]">
                    Open
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* Bottom Split: Library & Honest Practice Summary */}
        <section className="grid gap-5 lg:grid-cols-3">
          <div className="space-y-3 lg:col-span-2">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl text-[#F3F0E9]">Library &amp; Practice</h2>
              <Link to="/library" className="text-xs font-medium text-[#DDB77A] hover:underline">
                Manage library
              </Link>
            </div>

            {userArrangements.length === 0 ? (
              <div className="space-y-3">
                <div className="divide-y divide-[rgba(243,240,233,0.07)] rounded-2xl border border-[rgba(243,240,233,0.09)] bg-[#17191F]">
                  {arrangements.slice(0, 4).map((arr) => (
                    <Link
                      key={arr.id}
                      to={`/riyaz/${arr.id}`}
                      className="flex items-center justify-between gap-3 px-4 py-3 transition hover:bg-[#20232B]/70"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[#F3F0E9]">{arr.title}</p>
                        <p className="truncate text-[11px] text-[#9599A5]">
                          {arr.source.originLabel} · {arr.tempoMap[0]?.bpm ?? 90} BPM
                        </p>
                      </div>
                      <span className="shrink-0 rounded-lg border border-[rgba(243,240,233,0.1)] px-2.5 py-1 text-[11px] font-medium text-[#DDB77A]">
                        Practice
                      </span>
                    </Link>
                  ))}
                </div>
                <p className="flex items-center gap-1.5 text-[11px] text-[#9599A5]">
                  <Library className="h-3.5 w-3.5" />
                  No custom music imported yet — use Import Music to paste Sargam/Western notes, MIDI, MusicXML, or local audio.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[rgba(243,240,233,0.07)] rounded-2xl border border-[rgba(243,240,233,0.09)] bg-[#17191F]">
                {userArrangements.slice(0, 5).map((arr) => (
                  <Link
                    key={arr.id}
                    to={`/riyaz/${arr.id}`}
                    className="flex items-center justify-between gap-3 px-4 py-3 transition hover:bg-[#20232B]/70"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[#F3F0E9]">{arr.title}</p>
                      <p className="truncate text-[11px] text-[#9599A5]">
                        {arr.source.originLabel}
                      </p>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-[#9599A5]" />
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-3">
            <h2 className="font-display text-2xl text-[#F3F0E9]">Genuine Progress</h2>
            {activeSessions.length === 0 ? (
              <EmptyState
                testId="home-empty-progress"
                icon={<Sparkles className="h-5 w-5" />}
                title="No scored sessions yet"
                description="Complete a Guided Play, Wait for Me, or Sing Along session in Riyaz Studio. Passive listening is never counted as practice."
                action={
                  <Link
                    to="/riyaz/ex-alankar-straight"
                    className="rounded-lg bg-[#DDB77A] px-3 py-1.5 text-xs font-semibold text-[#0D0E12]"
                  >
                    Start First Riyaz
                  </Link>
                }
              />
            ) : (
              <div className="space-y-3 rounded-2xl border border-[rgba(243,240,233,0.09)] bg-[#17191F] p-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-[#111319] p-3">
                    <p className="text-[10.5px] text-[#9599A5]">Scored Sessions</p>
                    <p className="mt-1 font-mono text-2xl font-semibold text-[#F3F0E9]">
                      {activeSessions.length}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#111319] p-3">
                    <p className="text-[10.5px] text-[#9599A5]">Active Time</p>
                    <p className="mt-1 font-mono text-2xl font-semibold text-[#72D9C2]">
                      {totalPracticeMin}m
                    </p>
                  </div>
                </div>
                {customInstruments.length > 0 && (
                  <p className="text-[11px] text-[#9599A5]">
                    {customInstruments.length} saved custom instrument
                    {customInstruments.length === 1 ? '' : 's'} in local storage.
                  </p>
                )}
                <Link
                  to="/progress"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#DDB77A] hover:underline"
                >
                  Open analytics
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            )}
          </div>
        </section>
      </div>

      <AddMusicModal
        open={addOpen}
        existingArrangements={arrangements}
        onClose={() => setAddOpen(false)}
        onSaved={(arr, openInRiyaz) => {
          setArrangements((prev) => [arr, ...prev.filter((a) => a.id !== arr.id)]);
          if (openInRiyaz) navigate(`/riyaz/${arr.id}`);
        }}
      />
    </AppShell>
  );
}
