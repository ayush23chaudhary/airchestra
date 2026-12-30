import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Copy,
  Download,
  FilePlus2,
  Heart,
  Library,
  Play,
  Search,
  Trash2,
} from 'lucide-react';
import { AddMusicModal } from '@/components/riyaz/AddMusicModal';
import { AppShell } from '@/components/ui/AppShell';
import { ConfirmDialog, WorkspaceHeader } from '@/components/ui/StudioPrimitives';
import {
  deleteArrangement,
  deleteAudioAsset,
  listAllArrangements,
  saveArrangement,
  searchArrangements,
} from '@/music/library/libraryStorage';
import { UNAVAILABLE_ARRANGEMENT_MESSAGE } from '@/music/library/seedLibrary';
import type { MusicArrangement } from '@/music/timeline/types';
import { deleteInstrumentRecord, listSavedInstruments, type SavedInstrument } from '@/studio/instrumentStorage';

export function LibraryPage() {
  const navigate = useNavigate();
  const [arrangements, setArrangements] = useState<MusicArrangement[]>([]);
  const [instruments, setInstruments] = useState<SavedInstrument[]>([]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'favourites' | 'midi' | 'notation' | 'audio' | 'exercise'>('all');
  const [sortBy, setSortBy] = useState<'updated' | 'title'>('updated');
  const [addOpen, setAddOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ kind: 'arr' | 'inst'; id: string; title: string; audioAssetId?: string } | null>(null);

  const refresh = async () => {
    const [arrs, insts] = await Promise.all([listAllArrangements(), listSavedInstruments()]);
    setArrangements(arrs);
    setInstruments(insts);
  };

  useEffect(() => {
    let active = true;
    void Promise.all([listAllArrangements(), listSavedInstruments()]).then(([arrs, insts]) => {
      if (!active) return;
      setArrangements(arrs);
      setInstruments(insts);
    });
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const searched = searchArrangements(arrangements, query);
    const byFilter = searched.filter((a) => {
      if (filter === 'favourites') return Boolean(a.favourite);
      if (filter === 'midi') return a.source.kind === 'midi' || a.source.kind === 'musicxml';
      if (filter === 'notation') return a.source.kind === 'notation-sargam' || a.source.kind === 'notation-western' || a.source.kind === 'manual';
      if (filter === 'audio') return a.source.kind === 'audio';
      if (filter === 'exercise') return a.source.kind === 'exercise';
      return true;
    });
    return [...byFilter].sort((a, b) =>
      sortBy === 'title' ? a.title.localeCompare(b.title) : b.updatedAt.localeCompare(a.updatedAt),
    );
  }, [arrangements, query, filter, sortBy]);

  const handleToggleFav = async (arr: MusicArrangement) => {
    const next = { ...arr, favourite: !arr.favourite };
    await saveArrangement(next);
    await refresh();
  };

  const handleDuplicate = async (arr: MusicArrangement) => {
    const copy: MusicArrangement = {
      ...arr,
      id: `copy-${Date.now().toString(36)}`,
      title: `${arr.title} (Copy)`,
      source: {
        ...arr.source,
        kind: arr.source.kind === 'exercise' ? 'manual' : arr.source.kind,
        originLabel: `Duplicated from ${arr.title}`,
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await saveArrangement(copy);
    await refresh();
  };

  const handleExportJson = (arr: MusicArrangement) => {
    const blob = new Blob([JSON.stringify(arr, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${arr.title.replace(/[^a-z0-9-_]+/gi, '-').toLowerCase()}.airstrings.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    if (deleteTarget.kind === 'arr') {
      await deleteArrangement(deleteTarget.id);
      if (deleteTarget.audioAssetId) {
        await deleteAudioAsset(deleteTarget.audioAssetId);
      }
    } else {
      await deleteInstrumentRecord(deleteTarget.id);
    }
    setDeleteTarget(null);
    await refresh();
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-6xl space-y-6">
        <WorkspaceHeader
          eyebrow="Local Storage"
          title="Music & Instrument Library"
          description="Your imported notations, MIDI scores, local audio recordings, original practice exercises, and saved custom instruments."
          actions={
            <button
              type="button"
              data-testid="library-add-btn"
              onClick={() => setAddOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-[#DDB77A] px-4 py-2 text-xs font-semibold text-[#0D0E12] hover:bg-[#e7c792]"
            >
              <FilePlus2 className="h-4 w-4" />
              Add Music
            </button>
          }
        />

        {/* Controls */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[#9599A5]" />
            <input
              type="search"
              data-testid="library-search-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search titles, tags, or source…"
              className="w-full rounded-xl border border-[rgba(243,240,233,0.12)] bg-[#17191F] py-2 pr-3 pl-9 text-xs text-[#F3F0E9]"
            />
          </div>
          <select
            aria-label="Filter library"
            value={filter}
            onChange={(e) => setFilter(e.target.value as typeof filter)}
            className="rounded-xl border border-[rgba(243,240,233,0.12)] bg-[#17191F] px-3 py-2 text-xs text-[#F3F0E9]"
          >
            <option value="all">All items</option>
            <option value="favourites">Favourites</option>
            <option value="notation">Notations &amp; Manual</option>
            <option value="midi">MIDI &amp; MusicXML</option>
            <option value="audio">Audio Recordings</option>
            <option value="exercise">Original Exercises</option>
          </select>
          <select
            aria-label="Sort library"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'updated' | 'title')}
            className="rounded-xl border border-[rgba(243,240,233,0.12)] bg-[#17191F] px-3 py-2 text-xs text-[#F3F0E9]"
          >
            <option value="updated">Recently updated</option>
            <option value="title">Title A–Z</option>
          </select>
        </div>

        {/* Arrangements List */}
        {filtered.length === 0 ? (
          <div
            data-testid="library-empty-search"
            className="rounded-2xl border border-dashed border-[rgba(243,240,233,0.14)] bg-[#17191F]/60 px-6 py-12 text-center"
          >
            <Library className="mx-auto mb-2 h-6 w-6 text-[#9599A5]" />
            <p className="text-sm font-medium text-[#F3F0E9]">
              {UNAVAILABLE_ARRANGEMENT_MESSAGE}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[rgba(243,240,233,0.07)] overflow-hidden rounded-2xl border border-[rgba(243,240,233,0.09)] bg-[#17191F]">
            {filtered.map((arr) => {
              const isSeed = arr.source.kind === 'exercise';
              return (
                <div
                  key={arr.id}
                  data-testid={`library-row-${arr.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 hover:bg-[#20232B]/55"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-semibold text-[#F3F0E9]">{arr.title}</p>
                      <span className="shrink-0 rounded bg-[#111319] px-1.5 py-0.5 font-mono text-[9.5px] text-[#DDB77A] uppercase">
                        {arr.source.kind}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-[#9599A5]">
                      {arr.source.originLabel}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleToggleFav(arr)}
                      aria-label={arr.favourite ? 'Remove favourite' : 'Add favourite'}
                      className={`rounded-lg p-1.5 ${
                        arr.favourite ? 'text-[#E47878]' : 'text-[#9599A5] hover:text-[#F3F0E9]'
                      }`}
                    >
                      <Heart className="h-4 w-4" fill={arr.favourite ? 'currentColor' : 'none'} />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDuplicate(arr)}
                      aria-label="Duplicate"
                      className="rounded-lg p-1.5 text-[#9599A5] hover:text-[#F3F0E9]"
                    >
                      <Copy className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportJson(arr)}
                      aria-label="Export JSON"
                      className="rounded-lg p-1.5 text-[#9599A5] hover:text-[#F3F0E9]"
                    >
                      <Download className="h-4 w-4" />
                    </button>
                    {!isSeed && (
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteTarget({
                            kind: 'arr',
                            id: arr.id,
                            title: arr.title,
                            audioAssetId: arr.source.audioAssetId,
                          })
                        }
                        aria-label="Delete arrangement"
                        className="rounded-lg p-1.5 text-[#9599A5] hover:text-[#E47878]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                    <Link
                      to={`/riyaz/${arr.id}`}
                      className="ml-1 inline-flex items-center gap-1 rounded-lg bg-[#DDB77A]/16 px-3 py-1.5 text-xs font-semibold text-[#DDB77A] hover:bg-[#DDB77A]/26"
                    >
                      <Play className="h-3 w-3" />
                      Open
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Saved Custom Instruments */}
        <section className="space-y-3 pt-2">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-2xl text-[#F3F0E9]">Saved Custom Instruments</h2>
            <Link to="/create" className="text-xs font-medium text-[#DDB77A] hover:underline">
              Open Custom Studio
            </Link>
          </div>
          {instruments.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-[rgba(243,240,233,0.1)] bg-[#17191F]/50 px-5 py-6 text-xs text-[#9599A5]">
              No saved custom string layouts yet. Create and save one in Custom Studio.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {instruments.map((inst) => (
                <div
                  key={inst.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[rgba(243,240,233,0.09)] bg-[#17191F] p-4"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#F3F0E9]">{inst.name}</p>
                    <p className="font-mono text-[11px] text-[#9599A5]">
                      {inst.strings.length} strings
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setDeleteTarget({ kind: 'inst', id: inst.id, title: inst.name })
                      }
                      aria-label="Delete custom instrument"
                      className="rounded-lg p-1.5 text-[#9599A5] hover:text-[#E47878]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                    <Link
                      to="/create"
                      className="rounded-lg border border-[rgba(243,240,233,0.12)] px-2.5 py-1 text-xs text-[#72D9C2]"
                    >
                      Open
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <AddMusicModal
        open={addOpen}
        existingArrangements={arrangements}
        onClose={() => setAddOpen(false)}
        onSaved={(arr, openNow) => {
          void refresh();
          if (openNow) navigate(`/riyaz/${arr.id}`);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete item permanently?"
        description={`"${deleteTarget?.title ?? ''}" will be removed from local IndexedDB storage. This cannot be undone.`}
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </AppShell>
  );
}
