import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  FileAudio,
  FileMusic,
  FilePlus2,
  Play,
  Search,
  Sparkles,
} from 'lucide-react';
import { AddMusicModal } from '@/components/riyaz/AddMusicModal';
import { AppShell } from '@/components/ui/AppShell';
import { WorkspaceHeader } from '@/components/ui/StudioPrimitives';
import {
  listAllArrangements,
  searchArrangements,
} from '@/music/library/libraryStorage';
import { UNAVAILABLE_ARRANGEMENT_MESSAGE } from '@/music/library/seedLibrary';
import {
  getArrangementDurationBeats,
  type MusicArrangement,
} from '@/music/timeline/types';

export function RiyazHubPage() {
  const navigate = useNavigate();
  const [arrangements, setArrangements] = useState<MusicArrangement[]>([]);
  const [query, setQuery] = useState('');
  const [filterKind, setFilterKind] = useState<'all' | 'exercise' | 'user'>('all');
  const [addOpen, setAddOpen] = useState(false);

  useEffect(() => {
    let active = true;
    void listAllArrangements().then((list) => {
      if (active) setArrangements(list);
    });
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const byKind =
      filterKind === 'all'
        ? arrangements
        : filterKind === 'exercise'
          ? arrangements.filter((a) => a.source.kind === 'exercise')
          : arrangements.filter((a) => a.source.kind !== 'exercise');
    return searchArrangements(byKind, query);
  }, [arrangements, query, filterKind]);

  return (
    <AppShell>
      <div className="mx-auto max-w-6xl space-y-6">
        <WorkspaceHeader
          eyebrow="Practice Studio"
          title="Riyaz Studio"
          description="Practice original exercises or your own imported notations, MIDI, MusicXML, and audio recordings with real-time key illumination, A–B loops, and optional vocal pitch feedback."
          actions={
            <button
              type="button"
              data-testid="riyaz-add-music-btn"
              onClick={() => setAddOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-[#DDB77A] px-4 py-2 text-xs font-semibold text-[#0D0E12] hover:bg-[#e7c792]"
            >
              <FilePlus2 className="h-4 w-4" />
              Add Music
            </button>
          }
        />

        {/* Search & Filter Row */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[#9599A5]" />
            <input
              type="search"
              data-testid="riyaz-search-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search exercises & imported pieces…"
              className="w-full rounded-xl border border-[rgba(243,240,233,0.12)] bg-[#17191F] py-2 pr-3 pl-9 text-xs text-[#F3F0E9] placeholder:text-[#9599A5]/70"
            />
          </div>
          <div className="flex rounded-xl border border-[rgba(243,240,233,0.1)] bg-[#17191F] p-1 text-xs">
            {(
              [
                ['all', 'All'],
                ['exercise', 'Original Exercises'],
                ['user', 'My Imports'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setFilterKind(val)}
                className={`rounded-lg px-3 py-1 font-medium transition ${
                  filterKind === val
                    ? 'bg-[#DDB77A]/16 text-[#DDB77A]'
                    : 'text-[#9599A5] hover:text-[#F3F0E9]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Arrangements Grid */}
        {filtered.length === 0 ? (
          <div
            data-testid="riyaz-unavailable"
            className="rounded-2xl border border-dashed border-[rgba(243,240,233,0.14)] bg-[#17191F]/60 px-6 py-12 text-center"
          >
            <p className="text-sm font-medium text-[#F3F0E9]">
              {UNAVAILABLE_ARRANGEMENT_MESSAGE}
            </p>
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="mt-4 rounded-xl bg-[#DDB77A] px-4 py-2 text-xs font-semibold text-[#0D0E12]"
            >
              Import Notes, MIDI, or Audio
            </button>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((arr) => {
              const beats = Math.round(getArrangementDurationBeats(arr));
              const bpm = arr.tempoMap[0]?.bpm ?? 90;
              const isAudio = arr.source.kind === 'audio';
              const isExercise = arr.source.kind === 'exercise';
              return (
                <div
                  key={arr.id}
                  data-testid={`riyaz-card-${arr.id}`}
                  className="flex flex-col justify-between rounded-2xl border border-[rgba(243,240,233,0.09)] bg-[#17191F] p-5 transition hover:border-[#DDB77A]/40"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[10.5px]">
                      <span className="inline-flex items-center gap-1 rounded-md border border-[rgba(243,240,233,0.1)] bg-[#111319] px-2 py-0.5 font-medium text-[#DDB77A] uppercase">
                        {isAudio ? (
                          <FileAudio className="h-3 w-3" />
                        ) : isExercise ? (
                          <Sparkles className="h-3 w-3" />
                        ) : (
                          <FileMusic className="h-3 w-3" />
                        )}
                        {arr.source.kind}
                      </span>
                      {!isAudio && (
                        <span className="font-mono text-[#9599A5]">
                          {bpm} BPM · {beats}b
                        </span>
                      )}
                    </div>
                    <h2 className="mt-3 font-display text-2xl leading-tight text-[#F3F0E9]">
                      {arr.title}
                    </h2>
                    <p className="mt-1 text-xs text-[#9599A5]">{arr.source.originLabel}</p>
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-[rgba(243,240,233,0.07)] pt-3">
                    <span className="text-[11px] text-[#9599A5]">
                      {isAudio
                        ? 'Waveform playback'
                        : `${arr.tracks.reduce((s, t) => s + t.notes.length, 0)} notes`}
                    </span>
                    <Link
                      to={`/riyaz/${arr.id}`}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#DDB77A]/16 px-3 py-1.5 text-xs font-semibold text-[#DDB77A] hover:bg-[#DDB77A]/26"
                    >
                      <Play className="h-3.5 w-3.5" />
                      Practice
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <AddMusicModal
        open={addOpen}
        existingArrangements={arrangements}
        onClose={() => setAddOpen(false)}
        onSaved={(arr, openNow) => {
          setArrangements((prev) => [arr, ...prev.filter((a) => a.id !== arr.id)]);
          if (openNow) navigate(`/riyaz/${arr.id}`);
        }}
      />
    </AppShell>
  );
}
