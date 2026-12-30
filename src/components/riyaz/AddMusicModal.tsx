import { useMemo, useState } from 'react';
import {
  FileAudio,
  FileMusic,
  Plus,
  Search,
  Sparkles,
  TextQuote,
  X,
} from 'lucide-react';
import { importMidiBuffer } from '@/music/import/midiImport';
import { importMusicXmlText } from '@/music/import/musicXmlImport';
import {
  saveArrangement,
  saveAudioAsset,
  searchArrangements,
} from '@/music/library/libraryStorage';
import {
  EXAMPLE_SARGAM_SNIPPET,
  EXAMPLE_WESTERN_SNIPPET,
  UNAVAILABLE_ARRANGEMENT_MESSAGE,
} from '@/music/library/seedLibrary';
import {
  notationResultToArrangement,
  parseNotation,
  type NotationSystem,
} from '@/music/notation/parser';
import { NOTE_NAMES } from '@/music/theory';
import { TIMELINE_SCHEMA_VERSION, type MusicArrangement, type MusicNote } from '@/music/timeline/types';
import { midiToWesternLabel } from '@/instruments/harmonium/tuning/sargam';

type AddTab = 'search' | 'notation' | 'midi' | 'audio' | 'manual';

interface AddMusicModalProps {
  open: boolean;
  existingArrangements: readonly MusicArrangement[];
  onClose: () => void;
  onSaved: (arrangement: MusicArrangement, openInRiyaz?: boolean) => void;
}

const MAX_AUDIO_BYTES = 40 * 1024 * 1024; // 40 MB safety cap

export function AddMusicModal({
  open,
  existingArrangements,
  onClose,
  onSaved,
}: AddMusicModalProps) {
  const [tab, setTab] = useState<AddTab>('notation');
  const [searchQuery, setSearchQuery] = useState('');

  // Notation paste state
  const [notationSystem, setNotationSystem] = useState<NotationSystem>('sargam');
  const [notationText, setNotationText] = useState(EXAMPLE_SARGAM_SNIPPET);
  const [targetInstrument, setTargetInstrument] = useState<'harmonium' | 'harp' | 'single' | 'custom'>('harmonium');
  const [titleOverride, setTitleOverride] = useState('');
  const [tonicOverride, setTonicOverride] = useState(60);
  const [tempoOverride, setTempoOverride] = useState(84);

  // File import state
  const [importError, setImportError] = useState<string | null>(null);
  const [importBusy, setImportBusy] = useState(false);

  // Manual quick note entry state
  const [manualTitle, setManualTitle] = useState('My Practice Pattern');
  const [manualBpm, setManualBpm] = useState(88);
  const [manualNotes, setManualNotes] = useState<Array<{ midi: number; dur: number }>>([
    { midi: 60, dur: 1 },
    { midi: 64, dur: 1 },
    { midi: 67, dur: 1 },
    { midi: 72, dur: 2 },
  ]);

  const parsed = useMemo(
    () =>
      parseNotation(notationText, notationSystem, {
        title: titleOverride || undefined,
        tonicMidi: tonicOverride,
        tempoBpm: tempoOverride,
      }),
    [notationText, notationSystem, titleOverride, tonicOverride, tempoOverride],
  );

  const searchResults = useMemo(
    () => searchArrangements(existingArrangements, searchQuery),
    [existingArrangements, searchQuery],
  );

  if (!open) return null;

  const handleSaveNotation = async (openInRiyaz: boolean) => {
    if (!parsed.ok) return;
    const arr = notationResultToArrangement(parsed, { instrumentId: targetInstrument });
    await saveArrangement(arr);
    onSaved(arr, openInRiyaz);
    onClose();
  };

  const handleMidiOrXmlUpload = async (file: File | undefined) => {
    if (!file) return;
    setImportError(null);
    setImportBusy(true);
    try {
      const lower = file.name.toLowerCase();
      let arr: MusicArrangement;
      if (lower.endsWith('.mid') || lower.endsWith('.midi')) {
        const buf = await file.arrayBuffer();
        const res = importMidiBuffer(buf, file.name);
        arr = res.arrangement;
      } else if (lower.endsWith('.musicxml') || lower.endsWith('.xml')) {
        const text = await file.text();
        arr = importMusicXmlText(text, file.name);
      } else {
        throw new Error('Unsupported file type. Select a .mid, .midi, .musicxml, or .xml file.');
      }
      await saveArrangement(arr);
      onSaved(arr, true);
      onClose();
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to import file.');
    } finally {
      setImportBusy(false);
    }
  };

  const handleAudioUpload = async (file: File | undefined) => {
    if (!file) return;
    setImportError(null);
    if (file.size === 0) {
      setImportError('The selected audio file is empty.');
      return;
    }
    if (file.size > MAX_AUDIO_BYTES) {
      setImportError('Audio file exceeds the 40 MB local storage limit.');
      return;
    }
    setImportBusy(true);
    try {
      const assetId = `aud-${Date.now().toString(36)}`;
      await saveAudioAsset({
        id: assetId,
        name: file.name,
        mimeType: file.type || 'audio/mpeg',
        sizeBytes: file.size,
        durationSec: 0,
        createdAt: new Date().toISOString(),
        blob: file,
      });
      const now = new Date().toISOString();
      const arr: MusicArrangement = {
        id: `arr-aud-${Date.now().toString(36)}`,
        title: file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '),
        tonicMidi: 60,
        tempoMap: [{ beat: 0, bpm: 90 }],
        timeSignatures: [{ beat: 0, numerator: 4, denominator: 4 }],
        tracks: [],
        source: {
          kind: 'audio',
          originLabel: `Local audio recording (${file.name})`,
          audioAssetId: assetId,
          audioMimeType: file.type || 'audio/mpeg',
        },
        schemaVersion: TIMELINE_SCHEMA_VERSION,
        createdAt: now,
        updatedAt: now,
        favourite: false,
        collections: [],
        tags: ['audio'],
      };
      await saveArrangement(arr);
      onSaved(arr, true);
      onClose();
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Unable to save audio file locally.');
    } finally {
      setImportBusy(false);
    }
  };

  const handleSaveManual = async () => {
    if (manualNotes.length === 0) return;
    let cursor = 0;
    const notes: MusicNote[] = manualNotes.map((mn, idx) => {
      const note: MusicNote = {
        id: `man-${idx + 1}`,
        midi: mn.midi,
        startBeat: cursor,
        durationBeats: mn.dur,
        velocity: 0.82,
        trackId: 'track-main',
        label: midiToWesternLabel(mn.midi),
      };
      cursor += mn.dur;
      return note;
    });
    const now = new Date().toISOString();
    const arr: MusicArrangement = {
      id: `man-${Date.now().toString(36)}`,
      title: manualTitle.trim() || 'My Practice Pattern',
      tonicMidi: 60,
      tempoMap: [{ beat: 0, bpm: Math.max(30, Math.min(240, manualBpm)) }],
      timeSignatures: [{ beat: 0, numerator: 4, denominator: 4 }],
      tracks: [
        {
          id: 'track-main',
          name: 'Melody',
          notes,
          instrumentId: targetInstrument,
          muted: false,
          volume: 0.9,
        },
      ],
      source: {
        kind: 'manual',
        originLabel: 'Manual note entry',
      },
      schemaVersion: TIMELINE_SCHEMA_VERSION,
      createdAt: now,
      updatedAt: now,
      favourite: false,
      collections: [],
      tags: ['manual'],
    };
    await saveArrangement(arr);
    onSaved(arr, true);
    onClose();
  };

  const tabs: Array<{ id: AddTab; label: string; icon: typeof Search }> = [
    { id: 'search', label: 'Search Library', icon: Search },
    { id: 'notation', label: 'Paste Notation', icon: TextQuote },
    { id: 'midi', label: 'MIDI / MusicXML', icon: FileMusic },
    { id: 'audio', label: 'Audio File', icon: FileAudio },
    { id: 'manual', label: 'Manual Entry', icon: Sparkles },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Add Music"
      data-testid="add-music-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[rgba(243,240,233,0.14)] bg-[#17191F] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-center justify-between border-b border-[rgba(243,240,233,0.08)] px-5 py-3.5">
          <div>
            <h2 className="font-display text-2xl leading-none text-[#F3F0E9]">Add Music</h2>
            <p className="mt-1 text-[11px] text-[#9599A5]">
              All imports stay strictly local in your browser IndexedDB.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Add Music"
            className="rounded-lg p-1.5 text-[#9599A5] hover:bg-[#20232B] hover:text-[#F3F0E9]"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {/* Tab bar */}
        <div className="flex gap-1 overflow-x-auto border-b border-[rgba(243,240,233,0.08)] px-4 py-2">
          {tabs.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                data-testid={`add-tab-${t.id}`}
                onClick={() => {
                  setTab(t.id);
                  setImportError(null);
                }}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  tab === t.id
                    ? 'bg-[#DDB77A]/16 text-[#DDB77A]'
                    : 'text-[#9599A5] hover:bg-[#20232B] hover:text-[#F3F0E9]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="studio-scroll flex-1 overflow-y-auto p-5">
          {tab === 'search' && (
            <div className="space-y-3">
              <div className="relative">
                <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[#9599A5]" />
                <input
                  type="search"
                  data-testid="add-music-search-input"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search saved arrangements & original exercises..."
                  className="w-full rounded-xl border border-[rgba(243,240,233,0.12)] bg-[#0D0E12] py-2 pr-3 pl-9 text-xs text-[#F3F0E9] placeholder:text-[#9599A5]/70"
                />
              </div>

              {searchResults.length === 0 ? (
                <div
                  data-testid="search-unavailable-notice"
                  className="rounded-xl border border-[rgba(243,240,233,0.1)] bg-[#111319] p-5 text-center"
                >
                  <p className="text-xs font-medium text-[#F3F0E9]">
                    {UNAVAILABLE_ARRANGEMENT_MESSAGE}
                  </p>
                  <div className="mt-3 flex justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setTab('notation')}
                      className="rounded-lg bg-[#DDB77A] px-3 py-1.5 text-xs font-semibold text-[#0D0E12]"
                    >
                      Paste Notation
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('midi')}
                      className="rounded-lg border border-[rgba(243,240,233,0.14)] bg-[#20232B] px-3 py-1.5 text-xs text-[#F3F0E9]"
                    >
                      Import MIDI
                    </button>
                  </div>
                </div>
              ) : (
                <div className="divide-y divide-[rgba(243,240,233,0.07)] rounded-xl border border-[rgba(243,240,233,0.09)] bg-[#111319]">
                  {searchResults.map((arr) => (
                    <div key={arr.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[#F3F0E9]">{arr.title}</p>
                        <p className="truncate text-[10.5px] text-[#9599A5]">
                          {arr.source.originLabel}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onSaved(arr, true);
                          onClose();
                        }}
                        className="shrink-0 rounded-lg bg-[#DDB77A]/16 px-2.5 py-1 text-[11px] font-semibold text-[#DDB77A] hover:bg-[#DDB77A]/25"
                      >
                        Practice
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'notation' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex rounded-lg border border-[rgba(243,240,233,0.12)] bg-[#0D0E12] p-0.5 text-xs">
                  {(['sargam', 'western'] as const).map((sys) => (
                    <button
                      key={sys}
                      type="button"
                      data-testid={`notation-sys-${sys}`}
                      onClick={() => {
                        setNotationSystem(sys);
                        setNotationText(
                          sys === 'sargam' ? EXAMPLE_SARGAM_SNIPPET : EXAMPLE_WESTERN_SNIPPET,
                        );
                      }}
                      className={`rounded-md px-3 py-1 capitalize ${
                        notationSystem === sys
                          ? 'bg-[#DDB77A]/20 text-[#DDB77A]'
                          : 'text-[#9599A5]'
                      }`}
                    >
                      {sys}
                    </button>
                  ))}
                </div>
                <select
                  aria-label="Target instrument"
                  value={targetInstrument}
                  onChange={(e) =>
                    setTargetInstrument(
                      e.target.value as 'harmonium' | 'harp' | 'single' | 'custom',
                    )
                  }
                  className="rounded-lg border border-[rgba(243,240,233,0.12)] bg-[#0D0E12] px-2.5 py-1 text-xs text-[#F3F0E9]"
                >
                  <option value="harmonium">Harmonium</option>
                  <option value="harp">Virtual Harp</option>
                  <option value="single">Single String</option>
                  <option value="custom">Custom Studio</option>
                </select>
              </div>

              <div className="grid gap-2 sm:grid-cols-3">
                <input
                  type="text"
                  value={titleOverride}
                  onChange={(e) => setTitleOverride(e.target.value)}
                  placeholder="Title (optional override)"
                  className="rounded-lg border border-[rgba(243,240,233,0.12)] bg-[#0D0E12] px-2.5 py-1.5 text-xs text-[#F3F0E9]"
                />
                <label className="flex items-center justify-between gap-2 rounded-lg border border-[rgba(243,240,233,0.12)] bg-[#0D0E12] px-2.5 py-1 text-xs text-[#9599A5]">
                  <span>Tempo</span>
                  <input
                    type="number"
                    min={30}
                    max={240}
                    value={tempoOverride}
                    onChange={(e) => setTempoOverride(Number(e.target.value))}
                    className="w-16 bg-transparent text-right font-mono text-[#F3F0E9]"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 rounded-lg border border-[rgba(243,240,233,0.12)] bg-[#0D0E12] px-2.5 py-1 text-xs text-[#9599A5]">
                  <span>Tonic (Sa)</span>
                  <select
                    value={tonicOverride}
                    onChange={(e) => setTonicOverride(Number(e.target.value))}
                    className="bg-transparent font-mono text-[#F3F0E9]"
                  >
                    {NOTE_NAMES.map((n, idx) => (
                      <option key={n} value={60 + idx}>
                        {n}4
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <textarea
                data-testid="notation-textarea"
                rows={5}
                value={notationText}
                onChange={(e) => setNotationText(e.target.value)}
                spellCheck={false}
                className="w-full rounded-xl border border-[rgba(243,240,233,0.12)] bg-[#0D0E12] p-3 font-mono text-xs leading-relaxed text-[#F3F0E9]"
              />

              {/* Validation & preview */}
              {parsed.errors.length > 0 ? (
                <div
                  data-testid="notation-errors"
                  className="space-y-1 rounded-xl border border-[#E47878]/35 bg-[#E47878]/10 p-3 text-[11px] text-[#f3b6b6]"
                >
                  {parsed.errors.slice(0, 5).map((err, i) => (
                    <p key={i}>
                      <span className="font-mono font-semibold">
                        Line {err.line}:{err.column}
                      </span>{' '}
                      — {err.message}
                    </p>
                  ))}
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#72D9C2]/25 bg-[#72D9C2]/8 px-3.5 py-2 text-[11px] text-[#b7efe2]">
                  <span>
                    Valid {parsed.system}: <strong>{parsed.title}</strong>
                  </span>
                  <span className="font-mono">
                    {parsed.notes.length} notes · {parsed.totalBeats} beats · {parsed.tempoBpm} BPM
                  </span>
                </div>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={!parsed.ok}
                  onClick={() => void handleSaveNotation(false)}
                  className="rounded-lg border border-[rgba(243,240,233,0.14)] bg-[#20232B] px-3.5 py-2 text-xs font-medium text-[#F3F0E9] disabled:opacity-40"
                >
                  Save to Library
                </button>
                <button
                  type="button"
                  data-testid="save-open-riyaz-btn"
                  disabled={!parsed.ok}
                  onClick={() => void handleSaveNotation(true)}
                  className="rounded-lg bg-[#DDB77A] px-4 py-2 text-xs font-semibold text-[#0D0E12] disabled:opacity-40"
                >
                  Save &amp; Practice
                </button>
              </div>
            </div>
          )}

          {tab === 'midi' && (
            <div className="space-y-3">
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-[rgba(243,240,233,0.18)] bg-[#111319] px-6 py-10 text-center transition hover:border-[#DDB77A]/50">
                <FileMusic className="mb-2 h-8 w-8 text-[#DDB77A]" />
                <span className="text-sm font-medium text-[#F3F0E9]">
                  {importBusy ? 'Parsing file…' : 'Choose a .mid, .midi, or .musicxml file'}
                </span>
                <span className="mt-1 text-xs text-[#9599A5]">
                  Parsed locally in your browser · Max 5 MB MIDI / 4 MB MusicXML
                </span>
                <input
                  type="file"
                  accept=".mid,.midi,.musicxml,.xml"
                  className="sr-only"
                  onChange={(e) => void handleMidiOrXmlUpload(e.target.files?.[0])}
                />
              </label>
              {importError && (
                <p className="rounded-xl border border-[#E47878]/35 bg-[#E47878]/10 p-3 text-xs text-[#f3b6b6]">
                  {importError}
                </p>
              )}
            </div>
          )}

          {tab === 'audio' && (
            <div className="space-y-3">
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-[rgba(243,240,233,0.18)] bg-[#111319] px-6 py-10 text-center transition hover:border-[#DDB77A]/50">
                <FileAudio className="mb-2 h-8 w-8 text-[#72D9C2]" />
                <span className="text-sm font-medium text-[#F3F0E9]">
                  {importBusy ? 'Saving locally…' : 'Select WAV, MP3, or M4A recording'}
                </span>
                <span className="mt-1 text-xs text-[#9599A5]">
                  Stored as a Blob in IndexedDB (never uploaded or placed in localStorage) · Max 40 MB
                </span>
                <input
                  type="file"
                  accept="audio/*"
                  className="sr-only"
                  onChange={(e) => void handleAudioUpload(e.target.files?.[0])}
                />
              </label>
              <p className="text-[11px] leading-relaxed text-[#9599A5]">
                Audio recordings support waveform preview, seeking, A–B looping, and pitch-preserving playback speed where your browser supports it. Raw audio is not automatically converted into MIDI notation.
              </p>
              {importError && (
                <p className="rounded-xl border border-[#E47878]/35 bg-[#E47878]/10 p-3 text-xs text-[#f3b6b6]">
                  {importError}
                </p>
              )}
            </div>
          )}

          {tab === 'manual' && (
            <div className="space-y-3">
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  value={manualTitle}
                  onChange={(e) => setManualTitle(e.target.value)}
                  className="rounded-lg border border-[rgba(243,240,233,0.12)] bg-[#0D0E12] px-3 py-1.5 text-xs text-[#F3F0E9]"
                  placeholder="Pattern title"
                />
                <label className="flex items-center justify-between rounded-lg border border-[rgba(243,240,233,0.12)] bg-[#0D0E12] px-3 py-1 text-xs text-[#9599A5]">
                  <span>BPM</span>
                  <input
                    type="number"
                    min={30}
                    max={240}
                    value={manualBpm}
                    onChange={(e) => setManualBpm(Number(e.target.value))}
                    className="w-16 bg-transparent text-right font-mono text-[#F3F0E9]"
                  />
                </label>
              </div>
              <div className="flex flex-wrap gap-1.5 rounded-xl border border-[rgba(243,240,233,0.08)] bg-[#111319] p-3">
                {manualNotes.map((mn, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setManualNotes((list) => list.filter((_, idx) => idx !== i))}
                    title="Click to remove note"
                    className="rounded-lg border border-[#A995EF]/35 bg-[#A995EF]/15 px-2.5 py-1 font-mono text-xs text-[#F3F0E9] hover:border-[#E47878]/60"
                  >
                    {midiToWesternLabel(mn.midi)}:{mn.dur}
                  </button>
                ))}
                {manualNotes.length === 0 && (
                  <span className="text-xs text-[#9599A5]">Click notes below to build a pattern.</span>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[60, 62, 64, 65, 67, 69, 71, 72, 74, 76].map((midi) => (
                  <button
                    key={midi}
                    type="button"
                    onClick={() => setManualNotes((list) => [...list, { midi, dur: 1 }])}
                    className="inline-flex items-center gap-1 rounded-lg border border-[rgba(243,240,233,0.12)] bg-[#20232B] px-2.5 py-1.5 font-mono text-xs text-[#F3F0E9] hover:border-[#DDB77A]/50"
                  >
                    <Plus className="h-3 w-3 text-[#DDB77A]" />
                    {midiToWesternLabel(midi)}
                  </button>
                ))}
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={manualNotes.length === 0}
                  onClick={() => void handleSaveManual()}
                  className="rounded-lg bg-[#DDB77A] px-4 py-2 text-xs font-semibold text-[#0D0E12] disabled:opacity-40"
                >
                  Save &amp; Practice
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
