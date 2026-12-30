import { useState } from 'react';
import { findDuplicateKeyAssignments } from '@/instruments/harmonium/keyboard/keyOwnership';
import {
  codeToShortLabel,
  DEFAULT_HARMONIUM_KEY_MAP,
} from '@/instruments/harmonium/presets/presets';
import type {
  AssistancePreset,
  DroneName,
  HarmoniumConfiguration,
  HarmoniumPreset,
  LidAvailability,
  RegisterType,
} from '@/instruments/harmonium/types';

interface HarmoniumSettingsDrawerProps {
  config: HarmoniumConfiguration;
  presets: readonly HarmoniumPreset[];
  lidAvailability: LidAvailability;
  onUpdate: (patch: Partial<HarmoniumConfiguration>) => void;
  onApplyPreset: (preset: HarmoniumPreset) => void;
  onSaveUserPreset: (name: string) => void;
  onReset: () => void;
  onClose: () => void;
  showDiagnostics: boolean;
  onToggleDiagnostics: () => void;
}

export function HarmoniumSettingsDrawer({
  config,
  presets,
  lidAvailability,
  onUpdate,
  onApplyPreset,
  onSaveUserPreset,
  onReset,
  onClose,
  showDiagnostics,
  onToggleDiagnostics,
}: HarmoniumSettingsDrawerProps) {
  const [presetName, setPresetName] = useState('');
  const [remapTarget, setRemapTarget] = useState<number | null>(null);
  const duplicates = findDuplicateKeyAssignments(config.keyMap);

  const handleRemapCapture = (code: string) => {
    if (remapTarget === null) return;
    const next = { ...config.keyMap };
    // Remove previous code bound to this target semitone if desired? Keep explicit so duplicate check alerts user cleanly.
    next[code] = remapTarget;
    onUpdate({ keyMap: next });
    setRemapTarget(null);
  };

  return (
    <aside
      aria-label="Harmonium settings"
      data-testid="harmonium-settings"
      onKeyDown={(e) => {
        if (remapTarget !== null) {
          e.preventDefault();
          e.stopPropagation();
          handleRemapCapture(e.code);
        }
      }}
      className="fixed top-16 right-4 z-40 max-h-[calc(100dvh-8.5rem)] w-80 overflow-y-auto rounded-2xl border border-[#CBA66B]/30 bg-[#1a120e]/95 p-4 text-xs text-[#F3ECE1] shadow-2xl backdrop-blur-xl"
    >
      <div className="mb-3 flex items-center justify-between border-b border-[#CBA66B]/20 pb-2">
        <h2 className="font-semibold tracking-wider text-[#EBC580] uppercase">
          Harmonium Settings
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="rounded px-2 py-0.5 text-[#c7b396] hover:bg-white/5 hover:text-[#F3ECE1]"
        >
          Close
        </button>
      </div>

      <div className="space-y-4">
        {/* Tonal Presets */}
        <div>
          <span className="mb-1.5 block text-[10px] tracking-wider text-[#CBA66B] uppercase">
            Tonal Presets
          </span>
          <div className="grid grid-cols-2 gap-1.5">
            {presets.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onApplyPreset(p)}
                className={`rounded-lg border px-2 py-1.5 text-left text-[10.5px] transition ${
                  config.presetId === p.id
                    ? 'border-[#EBC580] bg-[#CBA66B]/20 text-[#F3ECE1]'
                    : 'border-[#CBA66B]/20 bg-black/25 text-[#c7b396] hover:border-[#CBA66B]/45'
                }`}
              >
                {p.name}
              </button>
            ))}
          </div>
          <div className="mt-2 flex gap-1.5">
            <input
              type="text"
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              placeholder="Save preset name…"
              className="min-w-0 flex-1 rounded-md border border-[#CBA66B]/25 bg-black/35 px-2 py-1 text-[11px] text-[#F3ECE1]"
            />
            <button
              type="button"
              onClick={() => {
                if (presetName.trim()) {
                  onSaveUserPreset(presetName.trim());
                  setPresetName('');
                }
              }}
              className="rounded-md bg-[#CBA66B] px-2.5 py-1 text-[10.5px] font-semibold text-[#1a120e]"
            >
              Save
            </button>
          </div>
        </div>

        {/* Register Mixing */}
        <div className="space-y-2 border-t border-[#CBA66B]/15 pt-3">
          <span className="block text-[10px] tracking-wider text-[#CBA66B] uppercase">
            Register Mixing
          </span>
          {(['bass', 'male', 'female'] as RegisterType[]).map((reg) => (
            <label key={reg} className="block">
              <div className="mb-0.5 flex justify-between text-[10.5px]">
                <span className="capitalize text-[#d7c6b0]">{reg}</span>
                <span className="font-mono tabular-nums">
                  {Math.round(config.registers[reg].volume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1.2}
                step={0.02}
                value={config.registers[reg].volume}
                onChange={(e) =>
                  onUpdate({
                    registers: {
                      ...config.registers,
                      [reg]: { ...config.registers[reg], volume: Number(e.target.value) },
                    },
                  })
                }
                className="air-slider w-full"
              />
            </label>
          ))}
        </div>

        {/* Drone Mixing */}
        <div className="space-y-1.5 border-t border-[#CBA66B]/15 pt-3">
          <span className="block text-[10px] tracking-wider text-[#CBA66B] uppercase">
            Drone Volumes
          </span>
          <div className="grid grid-cols-2 gap-x-3 gap-y-2">
            {(['Sa', 'Pa', 'Ma', 'Ni'] as DroneName[]).map((d) => (
              <label key={d} className="block">
                <div className="flex justify-between text-[10px]">
                  <span>{d}</span>
                  <span className="font-mono tabular-nums">
                    {Math.round(config.drones[d].volume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={1}
                  step={0.02}
                  value={config.drones[d].volume}
                  onChange={(e) =>
                    onUpdate({
                      drones: {
                        ...config.drones,
                        [d]: { ...config.drones[d], volume: Number(e.target.value) },
                      },
                    })
                  }
                  className="air-slider w-full"
                />
              </label>
            ))}
          </div>
        </div>

        {/* Air & Envelope */}
        <div className="space-y-2 border-t border-[#CBA66B]/15 pt-3">
          <label className="block">
            <div className="mb-0.5 flex justify-between text-[10.5px]">
              <span className="text-[#d7c6b0]">Auto Pressure Target</span>
              <span className="font-mono tabular-nums">
                {Math.round(config.automaticPressure * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.2}
              max={1}
              step={0.02}
              value={config.automaticPressure}
              onChange={(e) => onUpdate({ automaticPressure: Number(e.target.value) })}
              className="air-slider w-full"
            />
          </label>
          <div className="flex gap-1 text-[10px]">
            {[
              ['Soft', 0.5],
              ['Normal', 0.76],
              ['Strong', 0.94],
            ].map(([label, val]) => (
              <button
                key={label as string}
                type="button"
                onClick={() => onUpdate({ automaticPressure: val as number })}
                className="flex-1 rounded border border-[#CBA66B]/25 bg-black/25 py-1 hover:border-[#EBC580]"
              >
                {label}
              </button>
            ))}
          </div>
          <label className="block">
            <div className="mb-0.5 flex justify-between text-[10.5px]">
              <span className="text-[#d7c6b0]">Pump Sensitivity</span>
              <span className="font-mono tabular-nums">
                {config.bellowsSensitivity.toFixed(2)}×
              </span>
            </div>
            <input
              type="range"
              min={0.4}
              max={2.2}
              step={0.05}
              value={config.bellowsSensitivity}
              onChange={(e) => onUpdate({ bellowsSensitivity: Number(e.target.value) })}
              className="air-slider w-full"
            />
          </label>
          <label className="flex items-center justify-between text-[10.5px]">
            <span className="text-[#d7c6b0]">Spacebar Behavior</span>
            <select
              value={config.spaceBellowsBehavior}
              onChange={(e) =>
                onUpdate({ spaceBellowsBehavior: e.target.value as 'stroke' | 'continuous' })
              }
              className="rounded border border-[#CBA66B]/25 bg-black/40 px-2 py-0.5 text-[10.5px]"
            >
              <option value="stroke">Single Stroke</option>
              <option value="continuous">Hold Continuous</option>
            </select>
          </label>
        </div>

        {/* Assistance & Notation */}
        <div className="space-y-2 border-t border-[#CBA66B]/15 pt-3">
          <div className="grid grid-cols-3 gap-1">
            {(['beginner', 'intermediate', 'professional'] as AssistancePreset[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() =>
                  onUpdate({
                    assistancePreset: p,
                    showKeyboardHints: p !== 'professional',
                    keyboardHintOpacity: p === 'beginner' ? 0.72 : p === 'intermediate' ? 0.45 : 0,
                  })
                }
                className={`rounded border px-1 py-1 text-[10px] capitalize ${
                  config.assistancePreset === p
                    ? 'border-[#EBC580] bg-[#CBA66B]/20'
                    : 'border-[#CBA66B]/20 text-[#c7b396]'
                }`}
              >
                {p}
              </button>
            ))}
          </div>

          <label className="block">
            <div className="mb-0.5 flex justify-between text-[10.5px]">
              <span className="text-[#d7c6b0]">Hint Opacity</span>
              <span className="font-mono tabular-nums" data-testid="hint-opacity-value">
                {Math.round(config.keyboardHintOpacity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              data-testid="hint-opacity-slider"
              value={config.keyboardHintOpacity}
              onChange={(e) => onUpdate({ keyboardHintOpacity: Number(e.target.value) })}
              className="air-slider w-full"
            />
          </label>

          <label className="flex items-center justify-between text-[10.5px]">
            <span>3-Octave Full Keyboard</span>
            <input
              type="checkbox"
              checked={config.fullKeyboardRange}
              onChange={(e) => onUpdate({ fullKeyboardRange: e.target.checked })}
              className="accent-[#CBA66B]"
            />
          </label>
          <label className="flex items-center justify-between text-[10.5px]">
            <span>Transpose (semitones)</span>
            <input
              type="number"
              min={-12}
              max={12}
              value={config.transposeSemitones}
              onChange={(e) => onUpdate({ transposeSemitones: Number(e.target.value) })}
              className="w-14 rounded border border-[#CBA66B]/25 bg-black/40 px-1.5 py-0.5 text-center font-mono"
            />
          </label>
          <label className="flex items-center justify-between text-[10.5px]">
            <span>A4 Reference (Hz)</span>
            <input
              type="number"
              min={415}
              max={466}
              value={config.referenceFrequency}
              onChange={(e) => onUpdate({ referenceFrequency: Number(e.target.value) })}
              className="w-16 rounded border border-[#CBA66B]/25 bg-black/40 px-1.5 py-0.5 text-center font-mono"
            />
          </label>
        </div>

        {/* Physical Lid Info */}
        <div className="space-y-1.5 border-t border-[#CBA66B]/15 pt-3 text-[10px]">
          <span className="block tracking-wider text-[#CBA66B] uppercase">
            MacBook Lid Sensor (Optional)
          </span>
          <p className="text-[#c7b396]">
            Status: <strong className="text-[#EBC580]">{lidAvailability.status}</strong> —{' '}
            {lidAvailability.message}
          </p>
          <p className="italic text-[#a8957c]">
            Use gentle display adjustments only. Automatic bellows are recommended for extended playing.
          </p>
          <label className="flex items-center justify-between">
            <span>Reverse Lid Direction</span>
            <input
              type="checkbox"
              checked={config.lidReverseDirection}
              onChange={(e) => onUpdate({ lidReverseDirection: e.target.checked })}
              className="accent-[#CBA66B]"
            />
          </label>
        </div>

        {/* Key Mapping Quick Reset */}
        <div className="space-y-1.5 border-t border-[#CBA66B]/15 pt-3 text-[10px]">
          <div className="flex items-center justify-between">
            <span className="tracking-wider text-[#CBA66B] uppercase">Key Mapping</span>
            <button
              type="button"
              onClick={() => onUpdate({ keyMap: { ...DEFAULT_HARMONIUM_KEY_MAP } })}
              className="text-[#EBC580] underline"
            >
              Reset Keys
            </button>
          </div>
          {remapTarget !== null ? (
            <p className="rounded bg-[#CBA66B]/20 px-2 py-1 text-center text-[#F3ECE1]">
              Press any physical key to bind semitone {remapTarget}…
            </p>
          ) : (
            <div className="flex flex-wrap gap-1">
              {Object.entries(config.keyMap)
                .slice(0, 7)
                .map(([code, semi]) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setRemapTarget(semi)}
                    className="rounded border border-[#CBA66B]/25 bg-black/30 px-1.5 py-0.5 font-mono text-[9.5px]"
                  >
                    {codeToShortLabel(code)}→{semi}
                  </button>
                ))}
            </div>
          )}
          {duplicates.length > 0 && (
            <p className="text-rose-300">
              Duplicate mapping detected on semitone {duplicates[0]!.semitone}.
            </p>
          )}
        </div>

        {/* Diagnostics & Reset */}
        <div className="space-y-2 border-t border-[#CBA66B]/15 pt-3">
          <label className="flex items-center justify-between text-[10.5px]">
            <span>Reduced Motion</span>
            <input
              type="checkbox"
              checked={config.reducedMotion}
              onChange={(e) => onUpdate({ reducedMotion: e.target.checked })}
              className="accent-[#CBA66B]"
            />
          </label>
          <label className="flex items-center justify-between text-[10.5px]">
            <span>Diagnostics (D)</span>
            <input
              type="checkbox"
              checked={showDiagnostics}
              onChange={onToggleDiagnostics}
              className="accent-[#CBA66B]"
            />
          </label>
          <button
            type="button"
            onClick={onReset}
            className="w-full rounded-lg border border-[#CBA66B]/30 bg-black/30 py-1.5 text-[11px] text-[#EBC580] hover:bg-[#CBA66B]/15"
          >
            Reset Harmonium Defaults
          </button>
        </div>
      </div>
    </aside>
  );
}
