import { useState } from 'react';
import { Download, RotateCcw, X } from 'lucide-react';
import type { LatencySnapshot, StrikeInspectorEntry } from '@/instruments/drums/air/telemetry';

interface StrikeInspectorPanelProps {
  open: boolean;
  latency: LatencySnapshot;
  recentEntries: readonly StrikeInspectorEntry[];
  rejectionCounts: Record<string, number>;
  lastRejection: string | null;
  lastAcceptedDrum: string | null;
  onExportJson: () => void;
  onClear: () => void;
  onClose: () => void;
}

const BENCHMARK_TASKS = [
  { id: 'snare-100', label: '100 single snare strikes', target: 100 },
  { id: 'alt-50', label: '50 alternating strokes', target: 50 },
  { id: 'sim-20', label: '20 simultaneous strike pairs', target: 20 },
  { id: 'stat-30s', label: '30 s stationary holding (0 hits)', target: 1 },
  { id: 'horiz-30s', label: '30 s horizontal sweep (0 hits)', target: 1 },
  { id: 'rapid-10', label: '10 rapid stroke sequences', target: 10 },
  { id: 'cont-5m', label: '5 min continuous playing', target: 1 },
] as const;

export function StrikeInspectorPanel({
  open,
  latency,
  recentEntries,
  rejectionCounts,
  lastRejection,
  lastAcceptedDrum,
  onExportJson,
  onClear,
  onClose,
}: StrikeInspectorPanelProps) {
  const [checkedTasks, setCheckedTasks] = useState<Record<string, boolean>>({});

  if (!open) return null;

  const rejEntries = Object.entries(rejectionCounts).sort((a, b) => b[1] - a[1]);

  return (
    <aside
      data-testid="strike-inspector-panel"
      className="studio-scroll absolute inset-y-0 left-0 z-30 flex w-[min(94vw,24rem)] flex-col overflow-y-auto border-r border-[#72D9C2]/25 bg-[#101217]/96 p-4 text-[11px] text-[#F3F0E9] shadow-2xl backdrop-blur-xl"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[9.5px] font-semibold tracking-[0.16em] text-[#72D9C2] uppercase">
            Developer Diagnostics
          </p>
          <h2 className="font-display text-2xl leading-none">Strike Inspector</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close strike inspector"
          className="rounded-lg p-1 text-[#9599A5] hover:bg-[#20232B] hover:text-[#F3F0E9]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Latency Percentiles */}
      <div className="mt-3 space-y-1 rounded-xl border border-[rgba(243,240,233,0.08)] bg-[#17191F] p-2.5 font-mono text-[10px]">
        <p className="font-semibold text-[#DDB77A]">JS PIPELINE LATENCY (ms)</p>
        <p>Proc p50/p90/p95/p99: {latency.processingMs.p50.toFixed(1)} / {latency.processingMs.p90.toFixed(1)} / {latency.processingMs.p95.toFixed(1)} / {latency.processingMs.p99.toFixed(1)}</p>
        <p>Age p50/p95: {latency.frameAgeMs.p50.toFixed(1)} / {latency.frameAgeMs.p95.toFixed(1)} ms · Drop: {latency.droppedFrames}</p>
        <p>Filter p50/p95: {latency.filterMs.p50.toFixed(2)} / {latency.filterMs.p95.toFixed(2)} · Strike: {latency.strikeMs.p50.toFixed(2)}</p>
        <p>Inf FPS: {latency.inferenceFps.toFixed(0)} · Render FPS: {latency.renderFps.toFixed(0)}</p>
        <p className="text-[#72D9C2]">
          Audio base: {latency.audioBaseLatencyMs !== null ? `${latency.audioBaseLatencyMs.toFixed(1)}ms` : 'n/a'} · out: {latency.audioOutputLatencyMs !== null ? `${latency.audioOutputLatencyMs.toFixed(1)}ms` : 'n/a'} ({latency.audioSampleRate ?? 'n/a'} Hz)
        </p>
        <p className="text-[9px] text-[#9599A5]">
          Excludes webcam exposure, USB transfer, and Bluetooth/OS speaker delay.
        </p>
      </div>

      {/* Color-Coded Overlay Legend */}
      <div className="mt-2.5 flex flex-wrap gap-x-2.5 gap-y-1 rounded-lg bg-[#0D0E12]/70 px-2.5 py-1.5 font-mono text-[9.5px] text-[#9599A5]">
        <span><span className="inline-block h-2 w-2 rounded-full bg-[#ff5c5c]" /> Raw</span>
        <span><span className="inline-block h-2 w-2 rotate-45 bg-[#38f2e6]" /> Strike</span>
        <span><span className="inline-block h-2 w-2 rounded-full bg-[#F3F0E9]" /> Render</span>
        <span><span className="inline-block h-2 w-2 rounded-full border border-[#DDB77A]" /> Predict</span>
        <span><span className="inline-block h-2 w-2 rounded-full bg-[#A995EF]" /> Trail</span>
      </div>

      {/* Last Hit & Rejection Summary */}
      <div className="mt-3 grid grid-cols-2 gap-2 font-mono text-[10px]">
        <div className="rounded-lg bg-[#17191F] px-2.5 py-1.5">
          <p className="text-[#9599A5]">Last Drum</p>
          <p className="text-[#72D9C2]">{lastAcceptedDrum ?? 'none'}</p>
        </div>
        <div className="rounded-lg bg-[#17191F] px-2.5 py-1.5">
          <p className="text-[#9599A5]">Last Reject</p>
          <p className="text-[#E9A36B]">{lastRejection ?? 'none'}</p>
        </div>
      </div>

      {rejEntries.length > 0 && (
        <div className="mt-3 space-y-1">
          <p className="text-[10px] font-semibold tracking-[0.12em] text-[#9599A5] uppercase">
            Rejection Reasons
          </p>
          {rejEntries.slice(0, 6).map(([reason, count]) => (
            <div key={reason} className="flex items-center justify-between rounded bg-[#17191F] px-2 py-1 font-mono text-[10px]">
              <span className="text-[#f2cfa8]">{reason}</span>
              <span>{count}</span>
            </div>
          ))}
        </div>
      )}

      {/* Actions */}
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          data-testid="inspector-export-json"
          onClick={onExportJson}
          className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-[#72D9C2] px-2.5 py-1.5 font-semibold text-[#0D0E12]"
        >
          <Download className="h-3.5 w-3.5" />
          Export JSON
        </button>
        <button
          type="button"
          onClick={onClear}
          className="inline-flex items-center gap-1 rounded-lg border border-[rgba(243,240,233,0.14)] bg-[#20232B] px-2.5 py-1.5 text-[#9599A5] hover:text-[#F3F0E9]"
        >
          <RotateCcw className="h-3 w-3" />
          Clear
        </button>
      </div>

      {/* Recent Candidate Feed */}
      <div className="mt-3 space-y-1">
        <p className="text-[10px] font-semibold tracking-[0.12em] text-[#9599A5] uppercase">
          Recent Candidates ({recentEntries.length})
        </p>
        <div className="max-h-36 space-y-1 overflow-y-auto font-mono text-[9.5px]">
          {[...recentEntries].reverse().slice(0, 14).map((e) => (
            <div
              key={e.id}
              className={`rounded px-2 py-1 ${
                e.accepted
                  ? 'bg-[#72D9C2]/12 text-[#b8f4e6]'
                  : 'bg-[#E9A36B]/10 text-[#f2cfa8]'
              }`}
            >
              <span>
                #{e.strokeId} {e.stickId.toUpperCase()} {e.detector} → {e.candidateDrum ?? '—'}
              </span>{' '}
              <span className="text-[#9599A5]">
                v={e.incomingVelocity.toFixed(2)} {e.accepted ? 'HIT' : e.rejectionReason}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Interactive Hardware Benchmark Protocol Checklist */}
      <div className="mt-4 space-y-1.5 border-t border-[rgba(243,240,233,0.08)] pt-3">
        <p className="text-[10px] font-semibold tracking-[0.12em] text-[#DDB77A] uppercase">
          Physical Benchmark Protocol
        </p>
        {BENCHMARK_TASKS.map((t) => (
          <label key={t.id} className="flex items-center gap-2 text-[10.5px] text-[#9599A5]">
            <input
              type="checkbox"
              checked={Boolean(checkedTasks[t.id])}
              onChange={(e) =>
                setCheckedTasks((prev) => ({ ...prev, [t.id]: e.target.checked }))
              }
            />
            <span>{t.label}</span>
          </label>
        ))}
        <p className="text-[9px] text-[#9599A5]">
          Targets (not assumed): ≥98% precision recall, &lt;1% duplicates, 0 stationary hits.
        </p>
      </div>
    </aside>
  );
}
