import type { PersistedConfig } from '@/config/persistence';
import type { VisualPreferences } from '@/types';

interface SettingsPanelProps {
  config: PersistedConfig;
  onUpdateConfig: (patch: Partial<Omit<PersistedConfig, 'schemaVersion' | 'visual'>>) => void;
  onUpdateVisual: (patch: Partial<VisualPreferences>) => void;
  onToggleDiagnostics: () => void;
  onResetDefaults: () => void;
  onClose: () => void;
  showDiagnostics: boolean;
}

export function SettingsPanel({
  config,
  onUpdateConfig,
  onUpdateVisual,
  onToggleDiagnostics,
  onResetDefaults,
  onClose,
  showDiagnostics,
}: SettingsPanelProps) {
  return (
    <aside
      aria-label="Instrument settings"
      data-testid="settings-panel"
      onPointerDown={(e) => e.stopPropagation()}
      onPointerMove={(e) => e.stopPropagation()}
      className="pointer-events-auto fixed top-16 right-4 z-30 max-h-[calc(100dvh-8.5rem)] w-76 overflow-y-auto rounded-2xl border border-[#8C96A8]/20 bg-[#11151D]/94 p-4 text-[#F2F5FA] shadow-2xl backdrop-blur-xl"
    >
      <div className="mb-3.5 flex items-center justify-between border-b border-[#8C96A8]/15 pb-2.5">
        <h2 className="text-xs font-semibold tracking-wider text-[#F2F5FA] uppercase">
          Instrument Settings
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close settings"
          className="rounded-md px-2 py-0.5 text-xs text-[#8C96A8] transition hover:bg-white/5 hover:text-[#F2F5FA] focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#5DE4FF]"
        >
          Esc
        </button>
      </div>

      <div className="space-y-3.5 text-xs">
        {/* Starting Octave */}
        <div>
          <div className="mb-1 flex justify-between">
            <span className="text-[#8C96A8]">Starting Octave</span>
            <span className="font-mono text-[#5DE4FF] tabular-nums">{config.startOctave}</span>
          </div>
          <div className="grid grid-cols-4 gap-1">
            {[2, 3, 4, 5].map((oct) => (
              <button
                key={oct}
                type="button"
                onClick={() => onUpdateConfig({ startOctave: oct })}
                className={`rounded-md border px-2 py-1 font-mono text-[11px] transition focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#5DE4FF] ${
                  config.startOctave === oct
                    ? 'border-[#5DE4FF]/60 bg-[#5DE4FF]/15 text-[#5DE4FF]'
                    : 'border-[#8C96A8]/20 bg-white/[0.02] text-[#8C96A8] hover:text-[#F2F5FA]'
                }`}
              >
                {oct}
              </button>
            ))}
          </div>
        </div>

        {/* Interaction Sensitivity */}
        <label className="block">
          <div className="mb-1 flex justify-between">
            <span className="text-[#8C96A8]">Interaction Sensitivity</span>
            <span className="font-mono text-[#F2F5FA] tabular-nums">
              {config.sensitivity.toFixed(2)}×
            </span>
          </div>
          <input
            type="range"
            min={0.5}
            max={1.8}
            step={0.05}
            value={config.sensitivity}
            onChange={(e) => onUpdateConfig({ sensitivity: Number(e.target.value) })}
            className="air-slider w-full"
          />
        </label>

        {/* Visual Intensity */}
        <label className="block">
          <div className="mb-1 flex justify-between">
            <span className="text-[#8C96A8]">Visual Intensity</span>
            <span className="font-mono text-[#F2F5FA] tabular-nums">
              {config.visualAmplitude.toFixed(2)}×
            </span>
          </div>
          <input
            type="range"
            min={0.3}
            max={2.0}
            step={0.05}
            value={config.visualAmplitude}
            onChange={(e) => onUpdateConfig({ visualAmplitude: Number(e.target.value) })}
            className="air-slider w-full"
          />
        </label>

        {/* String Damping */}
        <label className="block">
          <div className="mb-1 flex justify-between">
            <span className="text-[#8C96A8]">String Damping</span>
            <span className="font-mono text-[#F2F5FA] tabular-nums">
              {config.damping.toFixed(1)}
            </span>
          </div>
          <input
            type="range"
            min={0.8}
            max={5.0}
            step={0.1}
            value={config.damping}
            onChange={(e) => onUpdateConfig({ damping: Number(e.target.value) })}
            className="air-slider w-full"
          />
        </label>

        {/* Audio Sustain */}
        <label className="block">
          <div className="mb-1 flex justify-between">
            <span className="text-[#8C96A8]">Audio Sustain</span>
            <span className="font-mono text-[#F2F5FA] tabular-nums">
              {config.sustain.toFixed(4)}
            </span>
          </div>
          <input
            type="range"
            min={0.985}
            max={0.999}
            step={0.0002}
            value={config.sustain}
            onChange={(e) => onUpdateConfig({ sustain: Number(e.target.value) })}
            className="air-slider w-full"
          />
        </label>

        {/* Camera Opacity */}
        <label className="block">
          <div className="mb-1 flex justify-between">
            <span className="text-[#8C96A8]">Camera Opacity</span>
            <span className="font-mono text-[#F2F5FA] tabular-nums">
              {Math.round(config.visual.cameraOpacity * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0.15}
            max={1.0}
            step={0.05}
            value={config.visual.cameraOpacity}
            onChange={(e) => onUpdateVisual({ cameraOpacity: Number(e.target.value) })}
            className="air-slider w-full"
          />
        </label>

        {/* Smoothing */}
        <label className="block">
          <div className="mb-1 flex justify-between">
            <span className="text-[#8C96A8]">Smoothing (Min Cutoff)</span>
            <span className="font-mono text-[#F2F5FA] tabular-nums">
              {config.smoothingMinCutoff.toFixed(1)} Hz
            </span>
          </div>
          <input
            type="range"
            min={0.4}
            max={5.0}
            step={0.1}
            value={config.smoothingMinCutoff}
            onChange={(e) => onUpdateConfig({ smoothingMinCutoff: Number(e.target.value) })}
            className="air-slider w-full"
          />
        </label>

        {/* Toggles */}
        <div className="space-y-2 border-t border-[#8C96A8]/15 pt-3">
          <label className="flex cursor-pointer items-center justify-between">
            <span className="text-[#8C96A8]">Note Labels</span>
            <input
              type="checkbox"
              checked={config.visual.showNoteLabels}
              onChange={(e) => onUpdateVisual({ showNoteLabels: e.target.checked })}
              className="accent-[#5DE4FF]"
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between">
            <span className="text-[#8C96A8]">Graduated Harp Lengths</span>
            <input
              type="checkbox"
              checked={config.visual.graduatedLengths}
              onChange={(e) => onUpdateVisual({ graduatedLengths: e.target.checked })}
              className="accent-[#5DE4FF]"
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between">
            <span className="text-[#8C96A8]">Reverse Pitch Order</span>
            <input
              type="checkbox"
              checked={config.pitchOrder === 'descending'}
              onChange={(e) =>
                onUpdateConfig({ pitchOrder: e.target.checked ? 'descending' : 'ascending' })
              }
              className="accent-[#5DE4FF]"
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between">
            <span className="text-[#8C96A8]">Motion Trail</span>
            <input
              type="checkbox"
              checked={config.visual.showTrail}
              onChange={(e) => onUpdateVisual({ showTrail: e.target.checked })}
              className="accent-[#5DE4FF]"
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between">
            <span className="text-[#8C96A8]">Mirror Camera</span>
            <input
              type="checkbox"
              checked={config.visual.mirrorCamera}
              onChange={(e) => onUpdateVisual({ mirrorCamera: e.target.checked })}
              className="accent-[#5DE4FF]"
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between">
            <span className="text-[#8C96A8]">Reduced Motion</span>
            <input
              type="checkbox"
              checked={config.visual.reducedMotion}
              onChange={(e) => onUpdateVisual({ reducedMotion: e.target.checked })}
              className="accent-[#5DE4FF]"
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between">
            <span className="text-[#8C96A8]">Diagnostics Overlay (D)</span>
            <input
              type="checkbox"
              checked={showDiagnostics}
              onChange={onToggleDiagnostics}
              className="accent-[#5DE4FF]"
            />
          </label>
        </div>

        <button
          type="button"
          onClick={onResetDefaults}
          data-testid="reset-defaults-button"
          className="w-full rounded-lg border border-[#8C96A8]/25 bg-white/[0.03] px-3 py-1.5 text-[11px] text-[#8C96A8] transition hover:border-[#8C96A8]/50 hover:text-[#F2F5FA] focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#5DE4FF]"
        >
          Reset to Defaults
        </button>
      </div>
    </aside>
  );
}
