import { useEffect, useState } from 'react';
import type { AirStringsRuntime } from '@/engines/runtime/AirStringsRuntime';
import type { DiagnosticsSnapshot } from '@/types';

function formatCoord(pt: { x: number; y: number } | null): string {
  if (!pt) return '—';
  return `${pt.x.toFixed(3)}, ${pt.y.toFixed(3)}`;
}

function formatMs(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return 'n/a';
  return `${val.toFixed(1)} ms`;
}

function formatDir(dir: -1 | 0 | 1): string {
  if (dir === -1) return 'L→R';
  if (dir === 1) return 'R→L';
  return '—';
}

interface DiagnosticsOverlayProps {
  runtime: AirStringsRuntime | null;
  onClose: () => void;
}

export function DiagnosticsOverlay({ runtime, onClose }: DiagnosticsOverlayProps) {
  const [snap, setSnap] = useState<DiagnosticsSnapshot | null>(null);

  useEffect(() => {
    if (!runtime) return;
    return runtime.onDiagnostics(setSnap);
  }, [runtime]);

  if (!snap) return null;

  return (
    <aside
      aria-label="Developer diagnostics"
      className="pointer-events-none fixed top-16 left-4 z-30 max-h-[calc(100dvh-8.5rem)] w-72 overflow-y-auto rounded-xl border border-[#8C96A8]/20 bg-[#11151D]/82 p-3.5 font-mono text-[10.5px] text-[#F2F5FA] shadow-2xl backdrop-blur-md"
    >
      <div className="mb-2 flex items-center justify-between border-b border-[#8C96A8]/15 pb-1.5">
        <span className="text-[10px] font-semibold tracking-widest text-[#5DE4FF] uppercase">
          Diagnostics
        </span>
        <button
          type="button"
          onClick={onClose}
          onPointerDown={(e) => e.stopPropagation()}
          className="pointer-events-auto rounded px-1.5 py-0.5 text-[10px] text-[#8C96A8] transition hover:bg-white/5 hover:text-[#F2F5FA] focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#5DE4FF]"
        >
          Close (D)
        </button>
      </div>

      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
        <dt className="text-[#8C96A8]">Instrument</dt>
        <dd className="text-right text-[#5DE4FF]">
          {snap.activeInstrument} ({snap.stringCount})
        </dd>

        <dt className="text-[#8C96A8]">Render FPS</dt>
        <dd className="text-right tabular-nums">{snap.renderFps.toFixed(1)}</dd>

        <dt className="text-[#8C96A8]">Renderer</dt>
        <dd className="text-right">{snap.rendererBackend}</dd>

        <dt className="text-[#8C96A8]">Physics (p50/p95)</dt>
        <dd className="text-right tabular-nums">
          {snap.physicsDurationMedianMs.toFixed(2)} / {snap.physicsDurationP95Ms.toFixed(2)} ms
        </dd>

        <dt className="text-[#8C96A8]">Render (p50/p95)</dt>
        <dd className="text-right tabular-nums">
          {snap.renderDurationMedianMs.toFixed(2)} / {snap.renderDurationP95Ms.toFixed(2)} ms
        </dd>

        <dt className="text-[#8C96A8]">Active Vibrations</dt>
        <dd className="text-right tabular-nums">{snap.activeVibrations}</dd>

        <dt className="mt-1 border-t border-[#8C96A8]/10 pt-1 text-[#8C96A8]">Camera FPS</dt>
        <dd className="mt-1 border-t border-[#8C96A8]/10 pt-1 text-right tabular-nums">
          {snap.cameraFps.toFixed(1)}
        </dd>

        <dt className="text-[#8C96A8]">Inference FPS</dt>
        <dd className="text-right tabular-nums">{snap.inferenceFps.toFixed(1)}</dd>

        <dt className="text-[#8C96A8]">Inference ms</dt>
        <dd className="text-right tabular-nums">{snap.inferenceDurationMs.toFixed(1)} ms</dd>

        <dt className="text-[#8C96A8]">Dropped Frames</dt>
        <dd className="text-right tabular-nums">{snap.droppedFrames}</dd>

        <dt className="text-[#8C96A8]">Vision Mode</dt>
        <dd className="text-right text-[#A78BFA]">{snap.visionMode}</dd>

        <dt className="mt-1 border-t border-[#8C96A8]/10 pt-1 text-[#8C96A8]">Input / Tracking</dt>
        <dd className="mt-1 border-t border-[#8C96A8]/10 pt-1 text-right">
          {snap.inputSource} · {snap.trackingStatus}
        </dd>

        <dt className="text-[#8C96A8]">Raw Tip</dt>
        <dd className="text-right tabular-nums">{formatCoord(snap.rawPoint)}</dd>

        <dt className="text-[#8C96A8]">Filtered Tip</dt>
        <dd className="text-right tabular-nums">{formatCoord(snap.filteredPoint)}</dd>

        <dt className="text-[#8C96A8]">Speed (u/s)</dt>
        <dd className="text-right tabular-nums">{snap.velocityNormPerSec.toFixed(2)}</dd>

        <dt className="mt-1 border-t border-[#8C96A8]/10 pt-1 text-[#8C96A8]">Rearm State</dt>
        <dd className="mt-1 border-t border-[#8C96A8]/10 pt-1 text-right text-[#5DE4FF]">
          {snap.stringRearmState}
        </dd>

        <dt className="text-[#8C96A8]">Checks / Sample</dt>
        <dd className="text-right tabular-nums">{snap.collisionChecksPerSample}</dd>

        <dt className="text-[#8C96A8]">Valid / Suppressed</dt>
        <dd className="text-right tabular-nums">
          {snap.validIntersections} / {snap.suppressedDuplicates}
        </dd>

        <dt className="text-[#8C96A8]">Last Strum</dt>
        <dd className="text-right tabular-nums">
          {snap.lastStrumStringCount} ({formatDir(snap.lastStrumDirection)},{' '}
          {snap.lastStrumDurationMs.toFixed(1)} ms)
        </dd>

        <dt className="text-[#8C96A8]">Pluck Count</dt>
        <dd
          data-testid="diag-pluck-count"
          className="text-right font-semibold tabular-nums text-[#5DE4FF]"
        >
          {snap.pluckCount}
        </dd>

        <dt className="mt-1 border-t border-[#8C96A8]/10 pt-1 text-[#8C96A8]">Audio State</dt>
        <dd className="mt-1 border-t border-[#8C96A8]/10 pt-1 text-right">{snap.audioState}</dd>

        <dt className="text-[#8C96A8]">Audio Voices</dt>
        <dd className="text-right tabular-nums">
          {snap.activeAudioVoices} / {snap.maxAudioVoices}
        </dd>

        <dt className="text-[#8C96A8]">Scheduled Events</dt>
        <dd className="text-right tabular-nums">{snap.scheduledAudioEvents}</dd>

        <dt className="text-[#8C96A8]">Sched Delay</dt>
        <dd className="text-right tabular-nums">{snap.audioSchedulingDelayMs.toFixed(2)} ms</dd>

        <dt className="text-[#8C96A8]">Audio Engine</dt>
        <dd className="text-right text-[9.5px]">{snap.audioMode}</dd>

        <dt className="text-[#8C96A8]">Sample Rate</dt>
        <dd className="text-right tabular-nums">
          {snap.audioSampleRate ? `${snap.audioSampleRate} Hz` : '—'}
        </dd>

        <dt className="text-[#8C96A8]">Base / Out Lat.*</dt>
        <dd className="text-right tabular-nums">
          {formatMs(snap.audioBaseLatencyMs)} / {formatMs(snap.audioOutputLatencyMs)}
        </dd>

        <dt className="mt-1 border-t border-[#8C96A8]/10 pt-1 text-[#8C96A8]">Studio Mode</dt>
        <dd className="mt-1 border-t border-[#8C96A8]/10 pt-1 text-right text-[#A78BFA] uppercase">
          {snap.studioMode}
        </dd>

        <dt className="text-[#8C96A8]">Creation / Owner</dt>
        <dd className="text-right text-[9.5px]">
          {snap.creationState} · {snap.interactionOwner || '—'}
        </dd>

        <dt className="text-[#8C96A8]">Selected / Cancels</dt>
        <dd className="text-right tabular-nums">
          {snap.selectedStringId ? snap.selectedStringId.slice(-6) : '—'} · {snap.cancelCount}
        </dd>

        <dt className="text-[#8C96A8]">Undo / Redo</dt>
        <dd className="text-right tabular-nums">
          {snap.undoDepth} / {snap.redoDepth}
        </dd>

        <dt className="text-[#8C96A8]">Tracked Hands</dt>
        <dd className="text-right tabular-nums">{snap.trackedHandsCount}</dd>

        {snap.trackedHands.map((h) => (
          <div key={h.handId} className="col-span-2 flex justify-between text-[9.5px] text-[#8C96A8]">
            <span>
              {h.handId} ({h.handedness} {(h.handednessConfidence * 100).toFixed(0)}%)
            </span>
            <span className="tabular-nums text-[#5DE4FF]">
              {h.pinchState} {h.rawPinchRatio.toFixed(2)}/{h.filteredPinchRatio.toFixed(2)}
            </span>
          </div>
        ))}
      </dl>

      <p className="mt-2 border-t border-[#8C96A8]/15 pt-1.5 text-[9px] leading-relaxed text-[#8C96A8]">
        * Browser-reported estimates only; physical motion-to-sound latency is not directly measurable from JS.
      </p>
    </aside>
  );
}
