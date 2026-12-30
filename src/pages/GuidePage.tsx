import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Camera,
  Compass,
  Drum,
  Headphones,
  Keyboard,
  Library,
  Mic,
  Music2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { AppShell } from '@/components/ui/AppShell';
import { WorkspaceHeader } from '@/components/ui/StudioPrimitives';

const STUDIO_CAPABILITIES = [
  {
    icon: Drum,
    accent: '#E9A36B',
    title: 'AirDrums — Spatial Percussion',
    badge: 'Webcam Optional',
    summary:
      'Play drums in mid-air or on a soft practice pad with zero drum hardware. Start with the 3-pad Starter Kit or expand to the full acoustic kit.',
    bullets: [
      'Air Mode (default): your two index fingertips act as drumsticks over the opaque mirrored webcam feed.',
      'Surface Mode: tap a mousepad/rubber pad gently while the mic detects the exact impact timing (headphones recommended).',
      'Precision Mode: wrap two distinct matte coloured tape bands near stick tips for lowest-overhead tracking.',
      'Ghost Drummer exercises, location-based articulations (rimshot/bell/edge), event replays, and Strike Inspector diagnostics.',
    ],
    cta: 'Open AirDrums',
    to: '/play/drums/air',
  },
  {
    icon: Keyboard,
    accent: '#DDB77A',
    title: 'Indian Harmonium & 88-Key Piano',
    badge: 'No Camera Needed',
    summary:
      'Turn your laptop keyboard into an expressive free-reed harmonium or full multi-partial virtual piano right away.',
    bullets: [
      'Harmonium: Bass / Male / Female stops, drones, translucent Sargam & Western hints, manual/auto bellows, and optional macOS lid sensor companion.',
      'Piano: full A0–C8 range, 4 tonal presets (Grand / Upright / Soft / Bright), Space sustain pedal, and Smart Chord Assistant.',
    ],
    cta: 'Play Harmonium',
    to: '/play/harmonium',
  },
  {
    icon: Sparkles,
    accent: '#A995EF',
    title: 'Custom Spatial String Studio',
    badge: 'Two-Hand Pinch',
    summary:
      'Build your own imaginary string instrument in mid-air — or drag strings directly with a mouse/touchpad.',
    bullets: [
      'Create Mode: pinch both hands (thumb + index) and stretch apart to suspend a tuned string anywhere.',
      'Play Mode: sweep across strings using continuous collision detection & 20-voice Karplus-Strong synthesis.',
      'Edit Mode: move endpoints, retune notes, undo/redo, and save instruments locally in IndexedDB.',
    ],
    cta: 'Open Custom Studio',
    to: '/create',
  },
  {
    icon: Compass,
    accent: '#72D9C2',
    title: 'Riyaz Studio & Music Library',
    badge: 'Practice & Learn',
    summary:
      'Import your own music and practice at your own pace across compatible instruments with honest, real-time feedback.',
    bullets: [
      'Import Sargam notation, Western notes, MIDI files, MusicXML, or personal local audio recordings.',
      'Modes: Listen, Guided Play, Wait for Me, and Sing Along with live vocal pitch tracking.',
      'Independent tempo (0.25×–2.00×) and pitch transposition, loop markers, and honest analytics (passive listening never counts toward practice score).',
    ],
    cta: 'Open Riyaz Studio',
    to: '/riyaz',
  },
] as const;

const ALL_INSTRUMENTS = [
  { name: 'AirDrums', tag: 'Spatial Percussion', to: '/play/drums/air' },
  { name: 'Acoustic Drums', tag: 'Keyboard / Touch Kit', to: '/play/drums' },
  { name: 'Piano', tag: '88 Keys + Chords', to: '/play/piano' },
  { name: 'Harmonium', tag: 'Sargam + Bellows', to: '/play/harmonium' },
  { name: 'Indian Tabla', tag: 'Dayan/Bayan + Taal', to: '/play/tabla' },
  { name: 'Virtual Harp', tag: '4–16 Plucked Strings', to: '/play/harp' },
  { name: 'Kalimba', tag: '17 Metallic Tines', to: '/play/kalimba' },
  { name: 'Xylophone', tag: '8 / 15 / Chromatic Bars', to: '/play/xylophone' },
  { name: 'Ukulele', tag: '4 Strings + Capo', to: '/play/ukulele' },
  { name: 'Custom Studio', tag: 'Pinch-to-Create', to: '/create' },
  { name: 'Single String', tag: 'Calibration & Tuning', to: '/play/single' },
] as const;

const SHORTCUTS = [
  { scope: 'Piano & Harmonium', keys: 'A–L ; \' (white) · W E T Y U O P (black) · Z/X octave · Space sustain / bellows' },
  { scope: 'Drums & AirDrums', keys: 'Space kick · F snare · D closed HH · E open HH · S/G/H toms · W crash · R ride · J rimshot' },
  { scope: 'AirDrums Only', keys: 'Hold Shift for open Hi-Hat · Escape silences all audio' },
  { scope: 'Custom Studio', keys: 'C create · P play · E edit · Cmd/Ctrl+Z undo · Delete remove selected · Space silence' },
  { scope: 'Indian Tabla', keys: 'A Ge · S Ke · D Na · F Tin · G Tun · H Te · J Dha · K Dhin (configurable presets)' },
] as const;

export function GuidePage() {
  return (
    <AppShell>
      <div className="mx-auto max-w-5xl space-y-8">
        <WorkspaceHeader
          eyebrow="Complete Feature Guide"
          title="Everything in AirStrings"
          description="One local-first browser studio containing 10 instruments, webcam AirDrums, custom spatial strings, and Riyaz practice tools. No account, no cloud uploads, no extra hardware required."
          actions={
            <Link
              to="/play"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#DDB77A] px-4 py-2 text-xs font-semibold text-[#0D0E12]"
            >
              <Music2 className="h-4 w-4" />
              Browse All Instruments
            </Link>
          }
        />

        {/* Quick-Start 3-Step Strip */}
        <section className="grid gap-3 rounded-2xl border border-[#DDB77A]/25 bg-[#17191F] p-5 sm:grid-cols-3">
          <div>
            <p className="font-mono text-[10.5px] font-semibold text-[#DDB77A]">STEP 1 · PICK</p>
            <p className="mt-1 text-sm font-semibold text-[#F3F0E9]">Choose how you play</p>
            <p className="mt-0.5 text-xs text-[#9599A5]">
              Every instrument works with keyboard, mouse, or touch. Enable webcam only for AirDrums, Harp, or Custom Studio.
            </p>
          </div>
          <div>
            <p className="font-mono text-[10.5px] font-semibold text-[#72D9C2]">STEP 2 · CUSTOMIZE</p>
            <p className="mt-1 text-sm font-semibold text-[#F3F0E9]">Tune, hint, or calibrate</p>
            <p className="mt-0.5 text-xs text-[#9599A5]">
              Turn on Sargam/Western hints, pick Beginner or Starter layouts, or open Settings in any instrument to adjust feel.
            </p>
          </div>
          <div>
            <p className="font-mono text-[10.5px] font-semibold text-[#A995EF]">STEP 3 · PRACTICE</p>
            <p className="mt-1 text-sm font-semibold text-[#F3F0E9]">Learn &amp; save locally</p>
            <p className="mt-0.5 text-xs text-[#9599A5]">
              Import MIDI, MusicXML, Sargam, or Western notes into Riyaz Studio and track real active practice progress.
            </p>
          </div>
        </section>

        {/* Core Workspaces */}
        <section className="grid gap-4 md:grid-cols-2">
          {STUDIO_CAPABILITIES.map((cap) => {
            const Icon = cap.icon;
            return (
              <article
                key={cap.title}
                className="flex flex-col rounded-2xl border border-[rgba(243,240,233,0.09)] bg-[#17191F] p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#111319]"
                      style={{ color: cap.accent }}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-[10px] font-semibold tracking-[0.12em] uppercase" style={{ color: cap.accent }}>
                        {cap.badge}
                      </p>
                      <h2 className="text-base font-semibold text-[#F3F0E9]">{cap.title}</h2>
                    </div>
                  </div>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-[#9599A5]">{cap.summary}</p>
                <ul className="mt-3 flex-1 space-y-1.5 text-xs leading-relaxed text-[#c6c9d2]">
                  {cap.bullets.map((b) => (
                    <li key={b} className="flex gap-2">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: cap.accent }} />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
                <Link
                  to={cap.to}
                  className="mt-4 inline-flex items-center gap-1.5 self-start rounded-xl border border-[rgba(243,240,233,0.14)] bg-[#20232B] px-3.5 py-2 text-xs font-semibold text-[#F3F0E9] transition hover:border-[#DDB77A]/50 hover:text-[#DDB77A]"
                >
                  {cap.cta}
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </article>
            );
          })}
        </section>

        {/* Quick-Launch Directory of Every Destination */}
        <section className="space-y-3">
          <h2 className="font-display text-2xl text-[#F3F0E9]">Every Instrument &amp; Mode</h2>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {ALL_INSTRUMENTS.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="flex items-center justify-between rounded-xl border border-[rgba(243,240,233,0.08)] bg-[#17191F] px-3.5 py-2.5 transition hover:border-[#DDB77A]/45"
              >
                <div>
                  <p className="text-sm font-medium text-[#F3F0E9]">{item.name}</p>
                  <p className="text-[11px] text-[#9599A5]">{item.tag}</p>
                </div>
                <ArrowRight className="h-4 w-4 text-[#72D9C2]" />
              </Link>
            ))}
          </div>
        </section>

        {/* Keyboard Shortcuts Cheat Sheet */}
        <section className="space-y-3 rounded-2xl border border-[rgba(243,240,233,0.09)] bg-[#17191F] p-5">
          <h2 className="font-display text-2xl text-[#F3F0E9]">Keyboard Shortcuts</h2>
          <div className="divide-y divide-[rgba(243,240,233,0.07)]">
            {SHORTCUTS.map((s) => (
              <div key={s.scope} className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                <span className="shrink-0 text-xs font-semibold text-[#DDB77A]">{s.scope}</span>
                <span className="font-mono text-[11px] text-[#c6c9d2]">{s.keys}</span>
              </div>
            ))}
          </div>
        </section>

        {/* Privacy & Setup Tips */}
        <section className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-[#72D9C2]/25 bg-[#17191F] p-4">
            <ShieldCheck className="h-5 w-5 text-[#72D9C2]" />
            <h3 className="mt-2 text-sm font-semibold text-[#F3F0E9]">100% Local &amp; Private</h3>
            <p className="mt-1 text-xs leading-relaxed text-[#9599A5]">
              Webcam frames, microphone analysis, audio synthesis, and saved songs never leave your device.
            </p>
          </div>
          <div className="rounded-2xl border border-[rgba(243,240,233,0.09)] bg-[#17191F] p-4">
            <Camera className="h-5 w-5 text-[#DDB77A]" />
            <h3 className="mt-2 text-sm font-semibold text-[#F3F0E9]">Best Webcam Tips</h3>
            <p className="mt-1 text-xs leading-relaxed text-[#9599A5]">
              Use even front lighting, sit ~arm&apos;s length back, and switch AirDrums to Precision Mode with matte coloured tape for fastest stick tracking.
            </p>
          </div>
          <div className="rounded-2xl border border-[rgba(243,240,233,0.09)] bg-[#17191F] p-4">
            <div className="flex items-center gap-2 text-[#A995EF]">
              <Headphones className="h-5 w-5" />
              <Mic className="h-4 w-4" />
            </div>
            <h3 className="mt-2 text-sm font-semibold text-[#F3F0E9]">Use Headphones for Mic Modes</h3>
            <p className="mt-1 text-xs leading-relaxed text-[#9599A5]">
              In AirDrums Surface Mode and Riyaz Sing Along, wired headphones minimize speaker leakage and latency compared to Bluetooth.
            </p>
          </div>
        </section>

        <div className="flex flex-wrap items-center gap-3 pb-4 text-xs">
          <Link to="/library" className="inline-flex items-center gap-1.5 text-[#DDB77A] hover:underline">
            <Library className="h-3.5 w-3.5" />
            Open Music Library
          </Link>
          <span className="text-[#9599A5]/40">·</span>
          <Link to="/settings" className="text-[#9599A5] hover:text-[#F3F0E9]">
            Manage Preferences &amp; Local Data
          </Link>
        </div>
      </div>
    </AppShell>
  );
}
