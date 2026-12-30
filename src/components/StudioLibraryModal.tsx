import { useState, type ChangeEvent } from 'react';
import {
  deleteInstrumentRecord,
  parseImportedInstrumentJson,
  saveInstrumentRecord,
  serializeInstrument,
  type SavedInstrument,
} from '@/studio/instrumentStorage';

interface StudioLibraryModalProps {
  instruments: SavedInstrument[];
  activeId: string | null;
  onRefresh: () => Promise<void>;
  onLoad: (inst: SavedInstrument) => void;
  onNewBlank: () => void;
  onSaveCurrentAs: (name: string) => Promise<void>;
  onClose: () => void;
}

export function StudioLibraryModal({
  instruments,
  activeId,
  onRefresh,
  onLoad,
  onNewBlank,
  onSaveCurrentAs,
  onClose,
}: StudioLibraryModalProps) {
  const [newName, setNewName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSaveAs = async () => {
    const trimmed = newName.trim();
    if (!trimmed) {
      setError('Enter an instrument name.');
      return;
    }
    setError(null);
    await onSaveCurrentAs(trimmed);
    setNewName('');
  };

  const handleRename = async (inst: SavedInstrument) => {
    const trimmed = renameText.trim();
    if (!trimmed) return;
    await saveInstrumentRecord({
      ...inst,
      name: trimmed,
      updatedAt: new Date().toISOString(),
    });
    setRenamingId(null);
    await onRefresh();
  };

  const handleDuplicate = async (inst: SavedInstrument) => {
    const now = new Date().toISOString();
    await saveInstrumentRecord({
      ...inst,
      id: `inst-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)}`,
      name: `${inst.name} Copy`.slice(0, 32),
      createdAt: now,
      updatedAt: now,
    });
    await onRefresh();
  };

  const handleDelete = async (id: string) => {
    await deleteInstrumentRecord(id);
    setConfirmDeleteId(null);
    await onRefresh();
  };

  const handleExport = (inst: SavedInstrument) => {
    const json = serializeInstrument(inst);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${inst.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'airstrings'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const result = parseImportedInstrumentJson(text);
      if (!result.instrument) {
        setError(result.error ?? 'Invalid instrument file.');
        return;
      }
      setError(null);
      // Generate a fresh ID so importing never silently overwrites an existing instrument.
      const now = new Date().toISOString();
      const imported: SavedInstrument = {
        ...result.instrument,
        id: `inst-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)}`,
        createdAt: now,
        updatedAt: now,
      };
      await saveInstrumentRecord(imported);
      await onRefresh();
      onLoad(imported);
    } catch {
      setError('Could not read imported file.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Instrument library"
      data-testid="studio-library-modal"
      onPointerDown={(e) => e.stopPropagation()}
      onPointerMove={(e) => e.stopPropagation()}
      className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#080A0F]/72 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[84dvh] w-[min(94vw,32rem)] flex-col rounded-2xl border border-[#8C96A8]/25 bg-[#11151D] p-5 text-[#F2F5FA] shadow-2xl">
        <div className="mb-4 flex items-center justify-between border-b border-[#8C96A8]/15 pb-3">
          <div>
            <h2 className="text-sm font-semibold tracking-wide">Instrument Library</h2>
            <p className="text-[11px] text-[#8C96A8]">Stored locally in your browser</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-2 py-1 text-xs text-[#8C96A8] hover:bg-white/5 hover:text-[#F2F5FA]"
          >
            Close
          </button>
        </div>

        {/* Save current / New / Import */}
        <div className="mb-3 flex flex-wrap gap-2">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Save current as…"
            aria-label="New instrument name"
            className="min-w-0 flex-1 rounded-lg border border-[#8C96A8]/25 bg-[#080A0F] px-3 py-1.5 text-xs text-[#F2F5FA] focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#5DE4FF]"
          />
          <button
            type="button"
            onClick={() => void handleSaveAs()}
            className="rounded-lg bg-[#5DE4FF] px-3 py-1.5 text-xs font-semibold text-[#080A0F] hover:bg-[#82ECFF]"
          >
            Save Copy
          </button>
        </div>

        <div className="mb-3 flex items-center gap-2 text-[11px]">
          <button
            type="button"
            onClick={() => {
              onNewBlank();
              onClose();
            }}
            className="rounded-md border border-[#8C96A8]/25 bg-white/[0.03] px-2.5 py-1 text-[#F2F5FA] hover:border-[#5DE4FF]/50"
          >
            New Blank
          </button>
          <label className="cursor-pointer rounded-md border border-[#8C96A8]/25 bg-white/[0.03] px-2.5 py-1 text-[#F2F5FA] hover:border-[#5DE4FF]/50">
            Import JSON
            <input
              type="file"
              accept="application/json,.json"
              onChange={(e) => void handleImport(e)}
              data-testid="import-json-input"
              className="hidden"
            />
          </label>
        </div>

        {error && (
          <div
            role="alert"
            data-testid="library-error"
            className="mb-3 rounded-lg border border-rose-400/35 bg-rose-400/10 px-3 py-1.5 text-xs text-rose-200"
          >
            {error}
          </div>
        )}

        <div className="flex-1 space-y-2 overflow-y-auto pr-1">
          {instruments.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#8C96A8]">
              No saved custom instruments yet. Create strings and click Save.
            </p>
          ) : (
            instruments.map((inst) => (
              <div
                key={inst.id}
                className={`rounded-xl border p-3 transition ${
                  inst.id === activeId
                    ? 'border-[#5DE4FF]/50 bg-[#5DE4FF]/[0.06]'
                    : 'border-[#8C96A8]/15 bg-[#080A0F]/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  {renamingId === inst.id ? (
                    <div className="flex flex-1 gap-1.5">
                      <input
                        type="text"
                        value={renameText}
                        onChange={(e) => setRenameText(e.target.value)}
                        className="flex-1 rounded border border-[#5DE4FF]/50 bg-[#080A0F] px-2 py-0.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => void handleRename(inst)}
                        className="rounded bg-[#5DE4FF] px-2 py-0.5 text-[10px] font-semibold text-[#080A0F]"
                      >
                        OK
                      </button>
                    </div>
                  ) : (
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-[#F2F5FA]">{inst.name}</p>
                      <p className="font-mono text-[10px] text-[#8C96A8]">
                        {inst.strings.length} strings · {inst.tuning.mode}
                      </p>
                    </div>
                  )}

                  <div className="flex shrink-0 items-center gap-1 text-[10px]">
                    <button
                      type="button"
                      onClick={() => {
                        onLoad(inst);
                        onClose();
                      }}
                      className="rounded border border-[#5DE4FF]/40 bg-[#5DE4FF]/10 px-2 py-1 text-[#5DE4FF] hover:bg-[#5DE4FF]/20"
                    >
                      Load
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRenamingId(inst.id);
                        setRenameText(inst.name);
                      }}
                      className="rounded border border-[#8C96A8]/20 px-1.5 py-1 text-[#8C96A8] hover:text-[#F2F5FA]"
                    >
                      Rename
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDuplicate(inst)}
                      className="rounded border border-[#8C96A8]/20 px-1.5 py-1 text-[#8C96A8] hover:text-[#F2F5FA]"
                    >
                      Dup
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExport(inst)}
                      className="rounded border border-[#8C96A8]/20 px-1.5 py-1 text-[#8C96A8] hover:text-[#F2F5FA]"
                    >
                      JSON
                    </button>
                    {confirmDeleteId === inst.id ? (
                      <button
                        type="button"
                        onClick={() => void handleDelete(inst.id)}
                        className="rounded bg-rose-500 px-2 py-1 font-semibold text-white"
                      >
                        Confirm
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(inst.id)}
                        className="rounded border border-rose-400/25 px-1.5 py-1 text-rose-300 hover:bg-rose-400/15"
                      >
                        Del
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
