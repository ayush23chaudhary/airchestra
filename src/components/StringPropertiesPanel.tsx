import { midiToFrequency, midiToNoteName } from '@/music/theory';
import type { StringDefinition } from '@/types';

const COLOR_SWATCHES = ['#5DE4FF', '#B9F4FF', '#A78BFA', '#34D399', '#FBBF24', '#FB7185'] as const;

interface StringPropertiesPanelProps {
  str: StringDefinition;
  referenceFrequencyHz: number;
  onChange: (patch: Partial<Omit<StringDefinition, 'id'>>) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

export function StringPropertiesPanel({
  str,
  referenceFrequencyHz,
  onChange,
  onDuplicate,
  onDelete,
}: StringPropertiesPanelProps) {
  const freq = midiToFrequency(str.midiNote, referenceFrequencyHz);

  return (
    <aside
      aria-label="String properties"
      data-testid="string-properties-panel"
      onPointerDown={(e) => e.stopPropagation()}
      onPointerMove={(e) => e.stopPropagation()}
      className="pointer-events-auto fixed top-16 right-4 z-30 w-68 rounded-2xl border border-[#A78BFA]/35 bg-[#11151D]/92 p-3.5 text-xs text-[#F2F5FA] shadow-2xl backdrop-blur-xl"
    >
      <div className="mb-3 flex items-center justify-between border-b border-[#8C96A8]/15 pb-2">
        <span className="text-[10px] font-semibold tracking-wider text-[#A78BFA] uppercase">
          Selected String
        </span>
        <span className="font-mono text-[10px] text-[#5DE4FF] tabular-nums">
          {freq.toFixed(1)} Hz
        </span>
      </div>

      <div className="space-y-3">
        <label className="block">
          <span className="mb-1 block text-[10.5px] text-[#8C96A8]">Label</span>
          <input
            type="text"
            value={str.label}
            maxLength={16}
            onChange={(e) => onChange({ label: e.target.value })}
            className="w-full rounded-md border border-[#8C96A8]/25 bg-[#080A0F] px-2.5 py-1 font-mono text-xs text-[#F2F5FA] focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#5DE4FF]"
          />
        </label>

        <label className="block">
          <div className="mb-1 flex justify-between text-[10.5px]">
            <span className="text-[#8C96A8]">Pitch (MIDI {str.midiNote})</span>
            <span className="font-mono text-[#5DE4FF]">{midiToNoteName(str.midiNote)}</span>
          </div>
          <input
            type="range"
            min={36}
            max={96}
            step={1}
            value={str.midiNote}
            onChange={(e) => {
              const midi = Number(e.target.value);
              onChange({ midiNote: midi, label: midiToNoteName(midi) });
            }}
            data-testid="prop-midi-slider"
            className="air-slider w-full"
          />
        </label>

        <label className="block">
          <div className="mb-1 flex justify-between text-[10.5px]">
            <span className="text-[#8C96A8]">Gain</span>
            <span className="font-mono tabular-nums">{str.gain.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0.1}
            max={1.4}
            step={0.05}
            value={str.gain}
            onChange={(e) => onChange({ gain: Number(e.target.value) })}
            className="air-slider w-full"
          />
        </label>

        <label className="block">
          <div className="mb-1 flex justify-between text-[10.5px]">
            <span className="text-[#8C96A8]">Damping</span>
            <span className="font-mono tabular-nums">{str.damping.toFixed(1)}</span>
          </div>
          <input
            type="range"
            min={0.8}
            max={5.0}
            step={0.1}
            value={str.damping}
            onChange={(e) => onChange({ damping: Number(e.target.value) })}
            className="air-slider w-full"
          />
        </label>

        <label className="block">
          <div className="mb-1 flex justify-between text-[10.5px]">
            <span className="text-[#8C96A8]">Thickness</span>
            <span className="font-mono tabular-nums">{str.thickness.toFixed(1)} px</span>
          </div>
          <input
            type="range"
            min={1.0}
            max={4.5}
            step={0.1}
            value={str.thickness}
            onChange={(e) => onChange({ thickness: Number(e.target.value) })}
            className="air-slider w-full"
          />
        </label>

        <div>
          <span className="mb-1 block text-[10.5px] text-[#8C96A8]">Color</span>
          <div className="flex gap-1.5">
            {COLOR_SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                aria-label={`Color ${hex}`}
                onClick={() => onChange({ color: hex })}
                className={`h-5 w-5 rounded-full border transition ${
                  str.color.toUpperCase() === hex
                    ? 'scale-110 border-white'
                    : 'border-white/20 opacity-75 hover:opacity-100'
                }`}
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>
        </div>

        <label className="flex cursor-pointer items-center justify-between pt-1">
          <span className="text-[#8C96A8]">Muted</span>
          <input
            type="checkbox"
            checked={str.muted}
            onChange={(e) => onChange({ muted: e.target.checked })}
            className="accent-[#5DE4FF]"
          />
        </label>

        <div className="flex gap-1.5 border-t border-[#8C96A8]/15 pt-2.5 text-[11px]">
          <button
            type="button"
            onClick={onDuplicate}
            className="flex-1 rounded-lg border border-[#8C96A8]/25 bg-white/[0.03] py-1.5 text-[#F2F5FA] hover:border-[#5DE4FF]/50"
          >
            Duplicate
          </button>
          <button
            type="button"
            onClick={onDelete}
            data-testid="prop-delete-button"
            className="flex-1 rounded-lg border border-rose-400/35 bg-rose-400/10 py-1.5 text-rose-200 hover:bg-rose-400/20"
          >
            Delete
          </button>
        </div>
      </div>
    </aside>
  );
}
