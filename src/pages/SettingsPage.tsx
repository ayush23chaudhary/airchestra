import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, RotateCcw, Trash2 } from 'lucide-react';
import { useAppStore } from '@/app/store';
import { AppShell } from '@/components/ui/AppShell';
import { ConfirmDialog, StudioSlider, WorkspaceHeader } from '@/components/ui/StudioPrimitives';
import { clearPracticeHistory } from '@/music/library/libraryStorage';

export function SettingsPage() {
  const config = useAppStore((s) => s.config);
  const updateConfig = useAppStore((s) => s.updateConfig);
  const updateVisual = useAppStore((s) => s.updateVisual);
  const resetDefaults = useAppStore((s) => s.resetDefaults);
  const [confirmClear, setConfirmClear] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  return (
    <AppShell>
      <div className="mx-auto max-w-3xl space-y-6">
        <WorkspaceHeader
          eyebrow="Preferences"
          title="Settings"
          description="Global studio preferences persisted locally in your browser. AirStrings never uploads audio, camera frames, or musical data."
        />

        {statusMsg && (
          <div className="rounded-xl border border-[#72D9C2]/30 bg-[#72D9C2]/10 px-4 py-2 text-xs text-[#b7efe2]">
            {statusMsg}
          </div>
        )}

        {/* Audio & Playback */}
        <section className="space-y-4 rounded-2xl border border-[rgba(243,240,233,0.09)] bg-[#17191F] p-5">
          <h2 className="text-sm font-semibold text-[#F3F0E9]">Audio &amp; Instruments</h2>
          <StudioSlider
            label="Master Volume"
            min={0}
            max={1}
            step={0.01}
            value={config.volume}
            displayValue={`${Math.round(config.volume * 100)}%`}
            onChange={(volume) => updateConfig({ volume })}
          />
          <StudioSlider
            label="Plucked String Damping"
            min={0.8}
            max={5.0}
            step={0.05}
            value={config.damping}
            displayValue={config.damping.toFixed(2)}
            onChange={(damping) => updateConfig({ damping })}
          />
          <label className="flex items-center justify-between text-xs text-[#9599A5]">
            <span>Global Mute</span>
            <input
              type="checkbox"
              checked={config.muted}
              onChange={(e) => updateConfig({ muted: e.target.checked })}
            />
          </label>
        </section>

        {/* Visual & Accessibility */}
        <section className="space-y-4 rounded-2xl border border-[rgba(243,240,233,0.09)] bg-[#17191F] p-5">
          <h2 className="text-sm font-semibold text-[#F3F0E9]">Visual &amp; Motion</h2>
          <label className="flex items-center justify-between text-xs text-[#9599A5]">
            <span>Show Note Labels on Strings</span>
            <input
              type="checkbox"
              checked={config.visual.showNoteLabels}
              onChange={(e) => updateVisual({ showNoteLabels: e.target.checked })}
            />
          </label>
          <label className="flex items-center justify-between text-xs text-[#9599A5]">
            <span>Show Pointer/Fingertip Trail</span>
            <input
              type="checkbox"
              checked={config.visual.showTrail}
              onChange={(e) => updateVisual({ showTrail: e.target.checked })}
            />
          </label>
          <label className="flex items-center justify-between text-xs text-[#9599A5]">
            <span>Reduced Motion</span>
            <input
              type="checkbox"
              checked={config.visual.reducedMotion}
              onChange={(e) => updateVisual({ reducedMotion: e.target.checked })}
            />
          </label>
          <label className="flex items-center justify-between text-xs text-[#9599A5]">
            <span>Mirror Webcam Preview</span>
            <input
              type="checkbox"
              checked={config.visual.mirrorCamera}
              onChange={(e) => updateVisual({ mirrorCamera: e.target.checked })}
            />
          </label>
          <StudioSlider
            label="Camera Preview Opacity"
            min={0.15}
            max={1}
            step={0.05}
            value={config.visual.cameraOpacity}
            displayValue={`${Math.round(config.visual.cameraOpacity * 100)}%`}
            onChange={(cameraOpacity) => updateVisual({ cameraOpacity })}
          />
        </section>

        {/* Privacy & Data */}
        <section className="space-y-4 rounded-2xl border border-[rgba(243,240,233,0.09)] bg-[#17191F] p-5">
          <h2 className="text-sm font-semibold text-[#F3F0E9]">Local Data &amp; Privacy</h2>
          <p className="text-xs leading-relaxed text-[#9599A5]">
            All audio synthesis, webcam hand tracking, microphone pitch analysis, custom instruments, imported MIDI/MusicXML files, and local audio recordings remain strictly on your device.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                resetDefaults();
                try {
                  localStorage.removeItem('airstrings:guide-banner-dismissed:v1');
                } catch {
                  // ignore
                }
                setStatusMsg('Preferences reset and welcome guide banner restored.');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[rgba(243,240,233,0.14)] bg-[#20232B] px-3.5 py-2 text-xs text-[#F3F0E9]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Preferences
            </button>
            <Link
              to="/guide"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#72D9C2]/40 bg-[#72D9C2]/10 px-3.5 py-2 text-xs font-medium text-[#72D9C2]"
            >
              <BookOpen className="h-3.5 w-3.5" />
              Open Feature Guide
            </Link>
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E47878]/35 bg-[#E47878]/10 px-3.5 py-2 text-xs text-[#f3b6b6]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear Practice History
            </button>
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={confirmClear}
        title="Clear all practice history?"
        description="This permanently deletes recorded Riyaz sessions from IndexedDB."
        confirmLabel="Clear History"
        destructive
        onCancel={() => setConfirmClear(false)}
        onConfirm={() => {
          void clearPracticeHistory().then(() => {
            setConfirmClear(false);
            setStatusMsg('Practice history cleared.');
          });
        }}
      />
    </AppShell>
  );
}
