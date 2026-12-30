import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Camera,
  Drum,
  GraduationCap,
  Hand,
  Heart,
  Keyboard,
  MousePointer2,
  Play,
  Search,
} from 'lucide-react';
import { AppShell } from '@/components/ui/AppShell';
import { InstrumentPreviewSvg } from '@/components/ui/InstrumentPreviewSvg';
import { EmptyState, WorkspaceHeader } from '@/components/ui/StudioPrimitives';
import {
  INSTRUMENT_REGISTRY,
  loadFavouriteInstrumentIds,
  loadRecentInstrumentIds,
  toggleFavouriteInstrument,
  type ExplorerCategory,
  type InputMethod,
} from '@/instruments/registry';

const CATEGORIES: Array<{ id: ExplorerCategory; label: string }> = [
  { id: 'all', label: 'All Instruments' },
  { id: 'beginner', label: 'Beginner Friendly' },
  { id: 'keyboard', label: 'Keyboard' },
  { id: 'strings', label: 'Strings' },
  { id: 'percussion', label: 'Percussion' },
  { id: 'indian-classical', label: 'Indian Classical' },
  { id: 'gesture', label: 'Gesture Controlled' },
  { id: 'favourites', label: 'Favourites' },
  { id: 'recent', label: 'Recently Played' },
];

function InputIcon({ method }: { method: InputMethod }) {
  const Icon =
    method === 'keyboard'
      ? Keyboard
      : method === 'webcam'
        ? Camera
        : method === 'touch'
          ? Hand
          : MousePointer2;
  const title =
    method === 'keyboard'
      ? 'Physical keyboard'
      : method === 'webcam'
        ? 'Optional webcam'
        : method === 'touch'
          ? 'Multi-touch'
          : 'Mouse pointer';
  return (
    <span
      title={title}
      className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-[rgba(243,240,233,0.08)] bg-[#111319] text-[#9599A5]"
    >
      <Icon className="h-3.5 w-3.5" />
    </span>
  );
}

export function PlayHubPage() {
  const [category, setCategory] = useState<ExplorerCategory>('all');
  const [query, setQuery] = useState('');
  const [favourites, setFavourites] = useState<string[]>(() => loadFavouriteInstrumentIds());
  const [recents] = useState<string[]>(() => loadRecentInstrumentIds());

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return INSTRUMENT_REGISTRY.filter((inst) => {
      if (category === 'favourites' && !favourites.includes(inst.id)) return false;
      if (category === 'recent' && !recents.includes(inst.id)) return false;
      if (
        category !== 'all' &&
        category !== 'favourites' &&
        category !== 'recent' &&
        !inst.categories.includes(category)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        inst.name.toLowerCase().includes(q) ||
        inst.description.toLowerCase().includes(q) ||
        inst.shortTag.toLowerCase().includes(q) ||
        inst.family.toLowerCase().includes(q)
      );
    }).sort((a, b) => {
      if (category === 'recent') {
        return recents.indexOf(a.id) - recents.indexOf(b.id);
      }
      return 0;
    });
  }, [category, query, favourites, recents]);

  return (
    <AppShell>
      <div className="mx-auto max-w-6xl space-y-6">
        <WorkspaceHeader
          eyebrow="Instrument Explorer"
          title="Play & Learn"
          description="10 local Web Audio instruments across keyboards, plucked strings, free-reed, and percussion. Camera tracking is strictly optional."
          actions={
            <Link
              to="/guide"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[rgba(243,240,233,0.14)] bg-[#17191F] px-3.5 py-2 text-xs font-medium text-[#F3F0E9] hover:border-[#DDB77A]/45"
            >
              <BookOpen className="h-3.5 w-3.5 text-[#DDB77A]" />
              Feature Guide
            </Link>
          }
        />

        {/* AirDrums Spotlight Strip */}
        <Link
          to="/play/drums/air"
          className="group flex flex-col gap-2 rounded-2xl border border-[#E9A36B]/30 bg-gradient-to-r from-[#201915] to-[#17191F] p-4 transition hover:border-[#E9A36B]/60 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E9A36B]/15 text-[#E9A36B]">
              <Drum className="h-4 w-4" />
            </span>
            <div>
              <p className="text-xs font-semibold text-[#F3F0E9]">
                Looking for webcam drums? Open <span className="text-[#E9A36B]">AirDrums Studio</span>
              </p>
              <p className="text-[11px] text-[#9599A5]">
                Air Mode (two index fingers) · Surface Mode (camera + mic tap fusion) · Precision Mode (coloured tape tips) · Ghost Drummer
              </p>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[#E9A36B]">
            Launch AirDrums
            <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
          </span>
        </Link>

        {/* Search & Category Filter Bar */}
        <div className="space-y-3">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[#9599A5]" />
            <input
              type="search"
              data-testid="explorer-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search instruments by name, family, or input…"
              className="w-full rounded-xl border border-[rgba(243,240,233,0.12)] bg-[#17191F] py-2 pr-3 pl-9 text-xs text-[#F3F0E9] placeholder:text-[#9599A5]/70"
            />
          </div>

          <div
            role="tablist"
            aria-label="Instrument categories"
            className="flex gap-1.5 overflow-x-auto pb-1"
          >
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                role="tab"
                data-testid={`explorer-cat-${c.id}`}
                aria-selected={category === c.id}
                onClick={() => setCategory(c.id)}
                className={`shrink-0 rounded-full border px-3 py-1 text-xs font-medium transition ${
                  category === c.id
                    ? 'border-[#DDB77A]/55 bg-[#DDB77A]/16 text-[#DDB77A]'
                    : 'border-[rgba(243,240,233,0.1)] bg-[#17191F] text-[#9599A5] hover:text-[#F3F0E9]'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        {/* Instrument Grid */}
        {filtered.length === 0 ? (
          <EmptyState
            icon={<Search className="h-5 w-5" />}
            title="No matching instruments"
            description="Try a different search or category filter."
            action={
              <button
                type="button"
                onClick={() => {
                  setCategory('all');
                  setQuery('');
                }}
                className="rounded-lg bg-[#DDB77A] px-3 py-1.5 text-xs font-semibold text-[#0D0E12]"
              >
                Show All Instruments
              </button>
            }
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((inst) => {
              const isFav = favourites.includes(inst.id);
              const learnRoute =
                inst.supportedModes.includes('guided') && inst.id !== 'custom' && inst.id !== 'single'
                  ? `${inst.route}?mode=guided`
                  : inst.route;

              return (
                <article
                  key={inst.id}
                  data-testid={`play-hub-${inst.id}`}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-[rgba(243,240,233,0.09)] bg-[#17191F] transition hover:border-[#DDB77A]/45"
                >
                  <div className="relative aspect-[2/1] w-full overflow-hidden border-b border-[rgba(243,240,233,0.07)]">
                    <InstrumentPreviewSvg
                      id={inst.id}
                      className="h-full w-full transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                    <button
                      type="button"
                      data-testid={`fav-toggle-${inst.id}`}
                      onClick={() => setFavourites(toggleFavouriteInstrument(inst.id))}
                      aria-label={isFav ? `Remove ${inst.name} from favourites` : `Add ${inst.name} to favourites`}
                      className={`absolute top-2.5 right-2.5 rounded-full border p-1.5 backdrop-blur-md transition ${
                        isFav
                          ? 'border-[#E47878]/50 bg-[#17191F]/85 text-[#E47878]'
                          : 'border-[rgba(243,240,233,0.16)] bg-[#0D0E12]/70 text-[#9599A5] hover:text-[#F3F0E9]'
                      }`}
                    >
                      <Heart className="h-3.5 w-3.5" fill={isFav ? 'currentColor' : 'none'} />
                    </button>
                  </div>

                  <div className="flex flex-1 flex-col p-4">
                    <div className="flex items-center justify-between gap-2 text-[10px] font-semibold tracking-[0.12em] uppercase">
                      <span style={{ color: inst.accentHex }}>{inst.shortTag}</span>
                      <span className="rounded bg-[#111319] px-1.5 py-0.5 text-[#9599A5]">
                        {inst.difficulty}
                      </span>
                    </div>

                    <h2 className="mt-1.5 font-display text-2xl leading-none text-[#F3F0E9]">
                      {inst.name}
                    </h2>
                    <p className="mt-1.5 flex-1 text-xs leading-relaxed text-[#9599A5]">
                      {inst.description}
                    </p>

                    <div className="mt-3 flex items-center justify-between border-t border-[rgba(243,240,233,0.07)] pt-3">
                      <div className="flex items-center gap-1">
                        {inst.supportedInputs.map((m) => (
                          <InputIcon key={m} method={m} />
                        ))}
                      </div>
                      <span className="font-mono text-[10.5px] text-[#9599A5]">
                        {inst.exerciseCount} exercise{inst.exerciseCount === 1 ? '' : 's'}
                      </span>
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <Link
                        to={inst.route}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#DDB77A] px-3 py-2 text-xs font-semibold text-[#0D0E12] transition hover:bg-[#e7c792]"
                      >
                        <Play className="h-3.5 w-3.5" />
                        Play
                      </Link>
                      {inst.id === 'drums' ? (
                        <Link
                          to="/play/drums/air"
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E9A36B]/45 bg-[#E9A36B]/12 px-3 py-2 text-xs font-semibold text-[#E9A36B] transition hover:bg-[#E9A36B]/20"
                        >
                          <Camera className="h-3.5 w-3.5" />
                          AirDrums
                        </Link>
                      ) : (
                        <Link
                          to={learnRoute}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[rgba(243,240,233,0.14)] bg-[#20232B] px-3 py-2 text-xs font-medium text-[#F3F0E9] transition hover:border-[#72D9C2]/50 hover:text-[#72D9C2]"
                        >
                          <GraduationCap className="h-3.5 w-3.5" />
                          Learn
                        </Link>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
