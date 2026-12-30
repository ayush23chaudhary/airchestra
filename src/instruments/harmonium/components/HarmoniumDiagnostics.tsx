import { useEffect, useState } from 'react';
import type { HarmoniumEngine } from '@/instruments/harmonium/engine/HarmoniumEngine';
import type { HarmoniumDiagnostics } from '@/instruments/harmonium/types';

interface HarmoniumDiagnosticsProps {
  engine: HarmoniumEngine | null;
  onClose: () => void;
}

export function HarmoniumDiagnostics({ engine, onClose }: HarmoniumDiagnosticsProps) {
  const [diag, setDiag] = useState<HarmoniumDiagnostics | null>(null);

  useEffect(() => {
    if (!engine) return;
    return engine.onDiagnostics(setDiag);
  }, [engine]);

  if (!diag) return null;

  return (
    <aside
      aria-label="Harmonium diagnostics"
      className="pointer-events-none fixed top-16 left-4 z-40 w-72 rounded-xl border border-[#CBA66B]/25 bg-[#16100c]/92 p-3 font-mono text-[10px] text-[#F3ECE1] shadow-2xl backdrop-blur-md"
    >
      <div className="mb-2 flex items-center justify-between border-b border-[#CBA66B]/20 pb-1">
        <span className="tracking-widest text-[#EBC580] uppercase">Harmonium Diag</span>
        <button
          type="button"
          onClick={onClose}
          className="pointer-events-auto rounded px-1.5 py-0.5 text-[#c7b396] hover:bg-white/5"
        >
          Close
        </button>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 tabular-nums">
        <dt className="text-[#b7a182]">Active Keys</dt>
        <dd className="text-right" data-testid="diag-active-keys">
          {diag.activeKeys.length} [{diag.activeKeys.join(',')}]
        </dd>
        <dt className="text-[#b7a182]">Rollover Held</dt>
        <dd className="text-right truncate">{diag.heldPhysicalCodes.join(' ') || '—'}</dd>
        <dt className="text-[#b7a182]">Pointer Sources</dt>
        <dd className="text-right">{diag.activePointerSources}</dd>
        <dt className="text-[#b7a182]">Reed Voices</dt>
        <dd className="text-right">
          {diag.activeReedVoices} / {diag.maxReedVoices}
        </dd>
        <dt className="text-[#b7a182]">Registers</dt>
        <dd className="text-right">{diag.enabledRegisters.join(', ') || 'none'}</dd>
        <dt className="text-[#b7a182]">Drones</dt>
        <dd className="text-right">{diag.activeDrones.join(', ') || 'off'}</dd>
        <dt className="mt-1 border-t border-[#CBA66B]/15 pt-1 text-[#b7a182]">Bellows Mode</dt>
        <dd className="mt-1 border-t border-[#CBA66B]/15 pt-1 text-right text-[#EBC580]">
          {diag.bellowsMode}
        </dd>
        <dt className="text-[#b7a182]">Air Reservoir</dt>
        <dd className="text-right" data-testid="diag-air-amount">
          {(diag.airAmount * 100).toFixed(1)}%
        </dd>
        <dt className="text-[#b7a182]">Pressure</dt>
        <dd className="text-right">{(diag.pressure * 100).toFixed(1)}%</dd>
        <dt className="text-[#b7a182]">Pump / Flow</dt>
        <dd className="text-right">
          {diag.pumpInput.toFixed(2)} / {diag.consumptionRate.toFixed(2)}
        </dd>
        <dt className="mt-1 border-t border-[#CBA66B]/15 pt-1 text-[#b7a182]">Audio State</dt>
        <dd className="mt-1 border-t border-[#CBA66B]/15 pt-1 text-right">{diag.audioState}</dd>
        <dt className="text-[#b7a182]">Sample Rate</dt>
        <dd className="text-right">{diag.audioSampleRate ? `${diag.audioSampleRate} Hz` : '—'}</dd>
        <dt className="text-[#b7a182]">Out Latency*</dt>
        <dd className="text-right">
          {diag.audioOutputLatencyMs !== null ? `${diag.audioOutputLatencyMs.toFixed(1)} ms` : 'n/a'}
        </dd>
        <dt className="text-[#b7a182]">Render FPS</dt>
        <dd className="text-right">{diag.renderFps.toFixed(1)}</dd>
        <dt className="mt-1 border-t border-[#CBA66B]/15 pt-1 text-[#b7a182]">Lid Sensor</dt>
        <dd className="mt-1 border-t border-[#CBA66B]/15 pt-1 text-right">{diag.sensorStatus}</dd>
        <dt className="text-[#b7a182]">Lid Angle</dt>
        <dd className="text-right">
          {diag.lidAngleDegrees !== null
            ? `${diag.lidAngleDegrees.toFixed(1)}°${diag.lidIsSynthetic ? ' (syn)' : ''}`
            : '—'}
        </dd>
        <dt className="text-[#b7a182]">Lid Hz / Drops</dt>
        <dd className="text-right">
          {diag.lidUpdateHz.toFixed(1)} / {diag.lidInterruptions}
        </dd>
      </dl>
    </aside>
  );
}
