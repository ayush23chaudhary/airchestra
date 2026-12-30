import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  SkipForward,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { AudioWaveformPlayer } from '@/components/riyaz/AudioWaveformPlayer';
import {
  MusicalTimelineCanvas,
  type TimelineNotationDisplay,
} from '@/components/riyaz/MusicalTimelineCanvas';
import { TransportBar } from '@/components/riyaz/TransportBar';
import { VocalPitchCanvas } from '@/components/riyaz/VocalPitchCanvas';
import { AppShell } from '@/components/ui/AppShell';
import { KarplusStrongAudioEngine } from '@/engines/audio/KarplusStrongAudioEngine';
import {
  VocalPitchEngine,
  type VocalMicStatus,
  type VocalPitchSample,
} from '@/engines/vocal/VocalPitchEngine';
import { centsDeviation } from '@/engines/vocal/yinPitchDetector';
import { HarmoniumKeyboard } from '@/instruments/harmonium/components/HarmoniumKeyboard';
import { HarmoniumEngine } from '@/instruments/harmonium/engine/HarmoniumEngine';
import { loadHarmoniumConfig } from '@/instruments/harmonium/engine/storage';
import { midiToSargam, midiToWesternLabel } from '@/instruments/harmonium/tuning/sargam';
import { createVirtualHarpInstrument } from '@/instruments/InstrumentModel';
import { KalimbaAudioEngine } from '@/instruments/kalimba/KalimbaAudioEngine';
import { PianoAudioEngine } from '@/instruments/piano/PianoAudioEngine';
import { XylophoneAudioEngine } from '@/instruments/xylophone/XylophoneAudioEngine';
import {
  getArrangementById,
  saveLibraryPrefs,
  savePracticeSession,
  type PracticeActivityMode,
} from '@/music/library/libraryStorage';
import { WebAudioMetronome } from '@/music/playback/metronome';
import {
  findOutOfRangeNotes,
  HarmoniumPlayableAdapter,
  StringPlayableAdapter,
} from '@/music/playback/PlayableInstrument';
import { PlaybackEngine, type TransportSnapshot } from '@/music/playback/PlaybackEngine';
import {
  DEFAULT_PROGRESSIVE_TEMPO,
  RiyazPracticeController,
  type PracticeLiveStats,
  type ProgressiveTempoConfig,
  type WaitForMeSnapshot,
} from '@/music/playback/practiceEngine';
import { midiToFrequency } from '@/music/theory';
import {
  generateDefaultSections,
  getAllVisibleNotes,
  getArrangementDurationBeats,
  type MusicArrangement,
} from '@/music/timeline/types';

type SessionInstrumentId = 'harmonium' | 'piano' | 'harp' | 'kalimba' | 'xylophone';

const INITIAL_TRANSPORT: TransportSnapshot = {
  status: 'stopped',
  currentBeat: 0,
  totalBeats: 0,
  currentSeconds: 0,
  totalSeconds: 0,
  speedMultiplier: 1,
  bpm: 84,
  transposeSemitones: 0,
  loopEnabled: false,
  loopStartBeat: 0,
  loopEndBeat: 8,
  countInBars: 0,
  countInRemainingBeats: 0,
  metronomeEnabled: false,
  activeNoteIds: [],
  activeMidis: [],
};

export function RiyazSessionPage() {
  const { id } = useParams();
  const [arrangement, setArrangement] = useState<MusicArrangement | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [mode, setMode] = useState<PracticeActivityMode>('listen');
  const [instrumentId, setInstrumentId] = useState<SessionInstrumentId>('harmonium');
  const [notationDisplay, setNotationDisplay] = useState<TimelineNotationDisplay>('both');
  const [zoomPx, setZoomPx] = useState(56);
  const [focusMode, setFocusMode] = useState(false);
  const [showDrawer, setShowDrawer] = useState(false);
  const [muted, setMuted] = useState(false);
  const [droneSa, setDroneSa] = useState(false);

  const [transport, setTransport] = useState<TransportSnapshot>(INITIAL_TRANSPORT);
  const [activeHarmoniumNotes, setActiveHarmoniumNotes] = useState<number[]>([]);
  const [harpActiveIds, setHarpActiveIds] = useState<Set<string>>(new Set());
  const [waitSnap, setWaitSnap] = useState<WaitForMeSnapshot>({
    groupIndex: 0,
    totalGroups: 0,
    expectedMidis: [],
    matchedMidis: [],
    currentBeat: 0,
    completed: false,
    lastOutcome: null,
    repsCompleted: 0,
    currentTempoBpm: 80,
    progressiveMessage: null,
  });
  const [liveStats, setLiveStats] = useState<PracticeLiveStats>({
    notesAttempted: 0,
    notesCorrect: 0,
    notesMissed: 0,
    extraNotes: 0,
    accuracyPct: 0,
    avgTimingErrorMs: null,
    avgCentsDeviation: null,
    missedNotesMidi: [],
  });
  const [progressive, setProgressive] = useState<ProgressiveTempoConfig>(DEFAULT_PROGRESSIVE_TEMPO);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Vocal pitch analyzer state (strictly opt-in)
  const [micStatus, setMicStatus] = useState<VocalMicStatus>('idle');
  const [micError, setMicError] = useState<string | null>(null);
  const [latestVocal, setLatestVocal] = useState<VocalPitchSample | null>(null);
  const [vocalHistory, setVocalHistory] = useState<
    Array<{ t: number; hz: number; expectedHz: number | null }>
  >([]);

  // Headless engines held in refs (high-frequency work stays outside React)
  const playbackRef = useRef<PlaybackEngine | null>(null);
  const metroRef = useRef<WebAudioMetronome | null>(null);
  const harmoniumRef = useRef<HarmoniumEngine | null>(null);
  const harpAudioRef = useRef<KarplusStrongAudioEngine | null>(null);
  const practiceRef = useRef<RiyazPracticeController>(new RiyazPracticeController());
  const vocalRef = useRef<VocalPitchEngine | null>(null);
  const arrangementRef = useRef<MusicArrangement | null>(null);
  const modeRef = useRef<PracticeActivityMode>(mode);
  const transportRef = useRef<TransportSnapshot>(transport);
  const instrumentIdRef = useRef<SessionInstrumentId>(instrumentId);

  useEffect(() => {
    modeRef.current = mode;
    transportRef.current = transport;
    instrumentIdRef.current = instrumentId;
  }, [mode, transport, instrumentId]);

  // Built-in 8-string C-major harp definition for Riyaz plucked-string playback
  const harpModel = useMemo(
    () =>
      createVirtualHarpInstrument({
        stringCount: 8,
        rootNote: 'C',
        scale: 'major',
        startOctave: 4,
      }),
    [],
  );

  // Load arrangement by route param
  useEffect(() => {
    let active = true;
    const targetId = id ?? 'ex-alankar-straight';
    void getArrangementById(targetId).then((arr) => {
      if (!active) return;
      if (!arr) {
        setLoadError('Arrangement not found in local library.');
        return;
      }
      setLoadError(null);
      setArrangement(arr);
      arrangementRef.current = arr;
      saveLibraryPrefs({ lastRoute: `/riyaz/${arr.id}`, lastArrangementId: arr.id });
      playbackRef.current?.loadArrangement(arr);
      practiceRef.current.loadArrangement(arr, 0);
      setWaitSnap(practiceRef.current.getWaitSnapshot());
      if (arr.tracks[0]?.instrumentId === 'harp') {
        setInstrumentId('harp');
      } else {
        setInstrumentId('harmonium');
      }
    });
    return () => {
      active = false;
    };
  }, [id]);

  // Initialize playback, metronome, harmonium, harp audio, and vocal engine once
  useEffect(() => {
    const baseCfg = loadHarmoniumConfig();
    baseCfg.bellowsMode = 'automatic';
    baseCfg.automaticPressure = 0.8;
    const harmonium = new HarmoniumEngine(baseCfg);
    harmoniumRef.current = harmonium;
    void harmonium.mount();

    const harpAudio = new KarplusStrongAudioEngine();
    harpAudioRef.current = harpAudio;

    const metro = new WebAudioMetronome();
    metroRef.current = metro;

    const playback = new PlaybackEngine({ metronomeSink: metro });
    playbackRef.current = playback;

    const vocal = new VocalPitchEngine();
    vocalRef.current = vocal;

    const unsubHarmNotes = harmonium.onActiveNotes(setActiveHarmoniumNotes);
    const unsubHarmEvents = harmonium.onNoteEvent((ev) => {
      if (ev.type !== 'note-on') return;
      // Ignore automatic playback echoes!
      if (ev.sourceId.startsWith('auto:')) return;
      if (modeRef.current === 'listen') return;
      practiceRef.current.setInputKind(ev.source === 'keyboard' ? 'keyboard' : 'pointer');
      practiceRef.current.recordUserNote(ev.note);
      setWaitSnap(practiceRef.current.getWaitSnapshot());
      setLiveStats(practiceRef.current.getLiveStats());
    });

    const unsubSnap = playback.onSnapshot((snap) => setTransport(snap));
    const unsubEnd = playback.onEnded(() => {
      const arr = arrangementRef.current;
      if (arr && modeRef.current !== 'listen') {
        const record = practiceRef.current.buildSessionRecord({
          arrangement: arr,
          instrumentId: instrumentIdRef.current,
          speedMultiplier: transportRef.current.speedMultiplier,
        });
        if (record.countsTowardScore) {
          void savePracticeSession(record);
          setSavedNotice(`Saved session (${record.notesCorrect}/${record.notesAttempted} hits).`);
        }
      }
    });

    const unsubVocalStatus = vocal.onStatus((st, err) => {
      setMicStatus(st);
      setMicError(err);
    });
    const unsubVocalSample = vocal.onSample((sample) => {
      setLatestVocal(sample);
      const expectedMidi = transportRef.current.activeMidis[0] ?? null;
      const expectedHz = expectedMidi !== null ? midiToFrequency(expectedMidi) : null;
      if (sample.voiced && sample.smoothedFrequencyHz) {
        setVocalHistory((prev) => [
          ...prev.slice(-79),
          { t: sample.timestampMs, hz: sample.smoothedFrequencyHz!, expectedHz },
        ]);
        if (modeRef.current === 'sing-along' && expectedMidi !== null && expectedHz !== null) {
          const cents = centsDeviation(sample.smoothedFrequencyHz, expectedHz);
          practiceRef.current.recordVocalPitchSample(
            expectedMidi,
            expectedMidi,
            cents,
            transportRef.current.currentBeat,
          );
        }
      }
    });

    if (arrangementRef.current) {
      playback.loadArrangement(arrangementRef.current);
    }

    return () => {
      unsubHarmNotes();
      unsubHarmEvents();
      unsubSnap();
      unsubEnd();
      unsubVocalStatus();
      unsubVocalSample();
      playback.dispose();
      metro.dispose();
      harmonium.dispose();
      harpAudio.dispose();
      vocal.dispose();
      playbackRef.current = null;
      metroRef.current = null;
      harmoniumRef.current = null;
      harpAudioRef.current = null;
      vocalRef.current = null;
    };
  }, []);

  // Wire active PlayableInstrument adapter whenever instrumentId or harpModel changes
  useEffect(() => {
    const playback = playbackRef.current;
    const harmonium = harmoniumRef.current;
    const harpAudio = harpAudioRef.current;
    if (!playback || !harmonium || !harpAudio) return;

    if (instrumentId === 'harmonium') {
      const adapter = new HarmoniumPlayableAdapter(harmonium);
      playback.setInstrument(adapter);
      return () => adapter.dispose();
    }
    if (instrumentId === 'piano') {
      const piano = new PianoAudioEngine();
      const adapter = {
        id: 'piano',
        label: 'Piano',
        initialize: async () => undefined,
        noteOn: (midi: number, vel: number) => {
          piano.noteOn(midi, vel);
          setActiveHarmoniumNotes((prev) => (prev.includes(midi) ? prev : [...prev, midi]));
        },
        noteOff: (midi: number) => {
          piano.noteOff(midi);
          setActiveHarmoniumNotes((prev) => prev.filter((m) => m !== midi));
        },
        allNotesOff: () => {
          piano.allNotesOff();
          setActiveHarmoniumNotes([]);
        },
        setVolume: (v: number) => piano.setVolume(v),
        getSupportedRange: () => ({ minMidi: 21, maxMidi: 108, family: 'free-reed' as const }),
        dispose: () => piano.dispose(),
      };
      playback.setInstrument(adapter);
      return () => adapter.dispose();
    }
    if (instrumentId === 'kalimba' || instrumentId === 'xylophone') {
      const kalimba = instrumentId === 'kalimba' ? new KalimbaAudioEngine() : null;
      const xylo = instrumentId === 'xylophone' ? new XylophoneAudioEngine() : null;
      const adapter = {
        id: instrumentId,
        label: instrumentId === 'kalimba' ? 'Kalimba' : 'Xylophone',
        initialize: async () => undefined,
        noteOn: (midi: number, vel: number) => {
          kalimba?.pluck(midi, vel);
          xylo?.strike(midi, vel);
          setActiveHarmoniumNotes((prev) => (prev.includes(midi) ? prev : [...prev, midi]));
          window.setTimeout(() => {
            setActiveHarmoniumNotes((prev) => prev.filter((m) => m !== midi));
          }, 220);
        },
        noteOff: () => undefined,
        allNotesOff: () => setActiveHarmoniumNotes([]),
        setVolume: () => undefined,
        getSupportedRange: () => ({ minMidi: 60, maxMidi: 88, family: 'plucked-string' as const }),
        dispose: () => {
          kalimba?.dispose();
          xylo?.dispose();
        },
      };
      playback.setInstrument(adapter);
      return () => adapter.dispose();
    }
    const adapter = new StringPlayableAdapter({
      id: 'harp',
      label: 'Virtual Harp',
      getStrings: () => harpModel.strings,
      ensureAudioReady: async () => {
        await harpAudio.initialize();
      },
      triggerExternalPluck: (stringId, velocity, midiOverride) => {
        const str = harpModel.strings.find((s) => s.id === stringId);
        if (!str) return;
        const midi = midiOverride ?? str.midiNote;
        harpAudio.pluckBatch([
          {
            stringId,
            midiNote: midi,
            label: midiToWesternLabel(midi),
            damping: str.damping,
            moveFractionT: 0.5,
            trackingId: 'riyaz-auto',
            timestamp: performance.now(),
            frequencyHz: midiToFrequency(midi),
            velocity: Math.max(0.25, Math.min(1, velocity)),
            position: 0.45,
            direction: 1,
            gain: 0.9,
            source: 'replay',
          },
        ]);
        setHarpActiveIds((prev) => new Set(prev).add(stringId));
        window.setTimeout(() => {
          setHarpActiveIds((prev) => {
            const next = new Set(prev);
            next.delete(stringId);
            return next;
          });
        }, 320);
      },
      silenceAll: () => harpAudio.silence(),
      setVolume: (v) => harpAudio.setVolume(v),
    });
    playback.setInstrument(adapter);
    return () => adapter.dispose();
  }, [instrumentId, harpModel]);

  // Sync mute & optional Sa drone
  useEffect(() => {
    harmoniumRef.current?.audio.setMuted(muted);
    harpAudioRef.current?.setMuted(muted);
    metroRef.current?.setVolume(muted ? 0 : 0.7);
  }, [muted]);

  useEffect(() => {
    const h = harmoniumRef.current;
    if (!h || !arrangement) return;
    h.audio.syncDrones(
      {
        Sa: { enabled: droneSa, volume: 0.35 },
        Pa: { enabled: false, volume: 0.25 },
        Ma: { enabled: false, volume: 0.25 },
        Ni: { enabled: false, volume: 0.2 },
      },
      arrangement.tonicMidi + transport.transposeSemitones,
    );
  }, [droneSa, arrangement, transport.transposeSemitones]);

  const handleModeChange = (next: PracticeActivityMode) => {
    setMode(next);
    setSavedNotice(null);
    practiceRef.current.setMode(next);
    if (arrangement) {
      practiceRef.current.loadArrangement(arrangement, transport.transposeSemitones);
    }
    setWaitSnap(practiceRef.current.getWaitSnapshot());
    setLiveStats(practiceRef.current.getLiveStats());
    if (next === 'wait-for-me') {
      playbackRef.current?.pause();
    }
  };

  const handleSaveSessionNow = useCallback(async () => {
    if (!arrangement) return;
    const rec = practiceRef.current.buildSessionRecord({
      arrangement,
      instrumentId,
      speedMultiplier: transport.speedMultiplier,
    });
    if (!rec.countsTowardScore) {
      setSavedNotice('Passive listening sessions are not counted in progress analytics.');
      return;
    }
    await savePracticeSession(rec);
    setSavedNotice(`Saved session: ${rec.notesCorrect} correct, ${rec.notesAttempted} attempted.`);
  }, [arrangement, instrumentId, transport.speedMultiplier]);

  const handleToggleMic = async () => {
    const vocal = vocalRef.current;
    if (!vocal) return;
    if (micStatus === 'active' || micStatus === 'requesting') {
      vocal.stop();
    } else {
      await vocal.start();
    }
  };

  const handlePluckHarpString = useCallback(
    (midi: number, stringId: string) => {
      void harpAudioRef.current?.initialize();
      harpAudioRef.current?.pluckBatch([
        {
          stringId,
          midiNote: midi,
          label: midiToWesternLabel(midi),
          damping: 2.2,
          moveFractionT: 0.5,
          trackingId: 'riyaz-pointer',
          timestamp: Date.now(),
          frequencyHz: midiToFrequency(midi),
          velocity: 0.78,
          position: 0.45,
          direction: 1,
          gain: 0.9,
          source: 'mouse',
        },
      ]);
      setHarpActiveIds((prev) => new Set(prev).add(stringId));
      window.setTimeout(() => {
        setHarpActiveIds((prev) => {
          const next = new Set(prev);
          next.delete(stringId);
          return next;
        });
      }, 300);
      if (mode !== 'listen') {
        practiceRef.current.setInputKind('pointer');
        practiceRef.current.recordUserNote(midi);
        setWaitSnap(practiceRef.current.getWaitSnapshot());
        setLiveStats(practiceRef.current.getLiveStats());
      }
    },
    [mode],
  );

  const toggleTrackMute = (trackId: string) => {
    if (!arrangement) return;
    const next: MusicArrangement = {
      ...arrangement,
      tracks: arrangement.tracks.map((t) => (t.id === trackId ? { ...t, muted: !t.muted } : t)),
    };
    setArrangement(next);
    arrangementRef.current = next;
    playbackRef.current?.updateArrangementInPlace(next);
  };

  const sections = useMemo(
    () => (arrangement ? generateDefaultSections(arrangement) : []),
    [arrangement],
  );

  const outOfRangeMidis = useMemo(() => {
    if (!arrangement || instrumentId !== 'harp') return [];
    const midis = getAllVisibleNotes(arrangement).map((n) => n.midi);
    return findOutOfRangeNotes(
      midis,
      {
        minMidi: 60,
        maxMidi: 72,
        discretePitches: harpModel.strings.map((s) => Math.round(s.midiNote)),
        family: 'plucked-string',
      },
      transport.transposeSemitones,
    );
  }, [arrangement, instrumentId, harpModel, transport.transposeSemitones]);

  const harmoniumKeyboardConfig = useMemo(() => {
    const base = loadHarmoniumConfig();
    return {
      ...base,
      tonicMidi: (arrangement?.tonicMidi ?? 60) + transport.transposeSemitones,
      notationMode: notationDisplay,
      showKeyboardHints: true,
      fullKeyboardRange: true,
      keyboardHintOpacity: 0.72,
    };
  }, [arrangement?.tonicMidi, transport.transposeSemitones, notationDisplay]);

  const expectedMidi =
    mode === 'wait-for-me'
      ? waitSnap.expectedMidis[0] ?? null
      : transport.activeMidis[0] ?? waitSnap.expectedMidis[0] ?? null;

  if (loadError) {
    return (
      <AppShell>
        <div className="mx-auto max-w-lg py-20 text-center">
          <p className="text-sm text-[#E47878]">{loadError}</p>
          <Link
            to="/riyaz"
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#DDB77A] px-4 py-2 text-xs font-semibold text-[#0D0E12]"
          >
            Back to Riyaz Hub
          </Link>
        </div>
      </AppShell>
    );
  }

  if (!arrangement) {
    return (
      <AppShell fullBleed defaultCollapsed>
        <div className="flex h-full items-center justify-center text-xs text-[#9599A5]">
          Loading arrangement…
        </div>
      </AppShell>
    );
  }

  const isAudioArrangement = arrangement.source.kind === 'audio';

  return (
    <AppShell fullBleed defaultCollapsed>
      <div className="studio-scroll flex h-full flex-col gap-3 overflow-y-auto bg-[#0D0E12] p-3 sm:p-4">
        {/* Session Header */}
        <header className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              to="/riyaz"
              aria-label="Back to Riyaz Studio"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[rgba(243,240,233,0.1)] bg-[#17191F] text-[#9599A5] hover:text-[#F3F0E9]"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div className="min-w-0">
              <h1 className="truncate font-display text-2xl leading-none text-[#F3F0E9]">
                {arrangement.title}
              </h1>
              <p className="truncate text-[10.5px] text-[#9599A5]">
                {arrangement.source.originLabel}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Practice Mode Pills */}
            {!isAudioArrangement && (
              <div
                role="tablist"
                aria-label="Practice mode"
                className="flex rounded-xl border border-[rgba(243,240,233,0.1)] bg-[#17191F] p-0.5 text-[11px]"
              >
                {(
                  [
                    ['listen', 'Listen'],
                    ['sing-along', 'Sing Along'],
                    ['guided-play', 'Guided'],
                    ['wait-for-me', 'Wait for Me'],
                  ] as const
                ).map(([mId, label]) => (
                  <button
                    key={mId}
                    type="button"
                    role="tab"
                    data-testid={`riyaz-mode-${mId}`}
                    aria-selected={mode === mId}
                    onClick={() => handleModeChange(mId)}
                    className={`rounded-lg px-2.5 py-1 font-medium transition ${
                      mode === mId
                        ? 'bg-[#DDB77A]/20 text-[#DDB77A]'
                        : 'text-[#9599A5] hover:text-[#F3F0E9]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {/* Instrument Switcher */}
            {!isAudioArrangement && (
              <div className="flex flex-wrap rounded-xl border border-[rgba(243,240,233,0.1)] bg-[#17191F] p-0.5 text-[11px]">
                {(['harmonium', 'piano', 'harp', 'kalimba', 'xylophone'] as const).map((iId) => (
                  <button
                    key={iId}
                    type="button"
                    data-testid={`riyaz-inst-${iId}`}
                    onClick={() => setInstrumentId(iId)}
                    className={`rounded-lg px-2 py-1 font-medium capitalize ${
                      instrumentId === iId
                        ? 'bg-[#72D9C2]/18 text-[#72D9C2]'
                        : 'text-[#9599A5] hover:text-[#F3F0E9]'
                    }`}
                  >
                    {iId}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => setMuted((v) => !v)}
              aria-label={muted ? 'Unmute' : 'Mute'}
              className="rounded-xl border border-[rgba(243,240,233,0.1)] bg-[#17191F] p-2 text-[#9599A5] hover:text-[#F3F0E9]"
            >
              {muted ? <VolumeX className="h-4 w-4 text-[#E9A36B]" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => setShowDrawer((v) => !v)}
              aria-label="Practice controls"
              className={`rounded-xl border p-2 ${
                showDrawer
                  ? 'border-[#DDB77A]/45 bg-[#DDB77A]/14 text-[#DDB77A]'
                  : 'border-[rgba(243,240,233,0.1)] bg-[#17191F] text-[#9599A5]'
              }`}
            >
              <SlidersHorizontal className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setFocusMode((v) => !v)}
              aria-label={focusMode ? 'Exit focus mode' : 'Focus mode'}
              className="hidden rounded-xl border border-[rgba(243,240,233,0.1)] bg-[#17191F] p-2 text-[#9599A5] hover:text-[#F3F0E9] sm:inline-flex"
            >
              {focusMode ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
          </div>
        </header>

        {/* Audio File Mode */}
        {isAudioArrangement && arrangement.source.audioAssetId ? (
          <AudioWaveformPlayer
            audioAssetId={arrangement.source.audioAssetId}
            title={arrangement.title}
          />
        ) : (
          <>
            {/* Status / Wait-for-Me Bar */}
            {mode === 'wait-for-me' && (
              <div
                data-testid="wait-for-me-banner"
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DDB77A]/35 bg-[#DDB77A]/10 px-4 py-2.5 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2">
                  {waitSnap.completed ? (
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[#72D9C2]">
                      <CheckCircle2 className="h-4 w-4" />
                      Complete! {liveStats.accuracyPct}% accuracy ({liveStats.notesCorrect}/
                      {liveStats.notesAttempted})
                    </span>
                  ) : (
                    <>
                      <span className="font-semibold text-[#DDB77A]">
                        Step {waitSnap.groupIndex + 1}/{waitSnap.totalGroups}:
                      </span>
                      <span className="text-[#F3F0E9]">
                        Play{' '}
                        <strong className="font-mono text-[#72D9C2]">
                          {waitSnap.expectedMidis
                            .map((m) => `${midiToSargam(m, arrangement.tonicMidi + transport.transposeSemitones).display} (${midiToWesternLabel(m)})`)
                            .join(' + ')}
                        </strong>
                      </span>
                    </>
                  )}
                  {waitSnap.progressiveMessage && (
                    <span className="text-[11px] text-[#9599A5]">
                      {waitSnap.progressiveMessage}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="wait-skip-btn"
                    onClick={() => {
                      practiceRef.current.skipCurrentGroup();
                      setWaitSnap(practiceRef.current.getWaitSnapshot());
                      setLiveStats(practiceRef.current.getLiveStats());
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-[rgba(243,240,233,0.16)] bg-[#17191F] px-2.5 py-1 text-[11px] text-[#F3F0E9]"
                  >
                    <SkipForward className="h-3 w-3" />
                    Skip
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      practiceRef.current.retryCurrent();
                      setWaitSnap(practiceRef.current.getWaitSnapshot());
                      setLiveStats(practiceRef.current.getLiveStats());
                    }}
                    className="rounded-lg border border-[rgba(243,240,233,0.16)] bg-[#17191F] px-2.5 py-1 text-[11px] text-[#F3F0E9]"
                  >
                    Retry
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSaveSessionNow()}
                    className="rounded-lg bg-[#72D9C2] px-2.5 py-1 text-[11px] font-semibold text-[#0D0E12]"
                  >
                    Save Session
                  </button>
                </div>
              </div>
            )}

            {savedNotice && (
              <div className="rounded-xl border border-[#72D9C2]/30 bg-[#72D9C2]/10 px-3.5 py-1.5 text-xs text-[#b7efe2]">
                {savedNotice}
              </div>
            )}

            {outOfRangeMidis.length > 0 && instrumentId === 'harp' && (
              <div className="rounded-xl border border-[#E9A36B]/30 bg-[#E9A36B]/10 px-3.5 py-1.5 text-[11px] text-[#f2cfa8]">
                Note range notice: {outOfRangeMidis.map((m) => midiToWesternLabel(m)).join(', ')}{' '}
                lie outside the 8-string C4–C5 Virtual Harp layout. Switch to Harmonium or transpose to match exactly.
              </div>
            )}

            {/* Timeline Controls */}
            {!focusMode && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-1.5">
                  {(['sargam', 'western', 'both'] as const).map((nd) => (
                    <button
                      key={nd}
                      type="button"
                      onClick={() => setNotationDisplay(nd)}
                      className={`rounded-lg border px-2 py-0.5 capitalize ${
                        notationDisplay === nd
                          ? 'border-[#DDB77A]/40 bg-[#DDB77A]/14 text-[#DDB77A]'
                          : 'border-[rgba(243,240,233,0.08)] bg-[#17191F] text-[#9599A5]'
                      }`}
                    >
                      {nd}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setDroneSa((v) => !v)}
                    className={`rounded-lg border px-2 py-0.5 ${
                      droneSa
                        ? 'border-[#A995EF]/45 bg-[#A995EF]/16 text-[#A995EF]'
                        : 'border-[rgba(243,240,233,0.08)] bg-[#17191F] text-[#9599A5]'
                    }`}
                  >
                    Sa Drone
                  </button>
                </div>
                <div className="flex items-center gap-1.5 text-[#9599A5]">
                  <button
                    type="button"
                    onClick={() => setZoomPx((z) => Math.max(28, z - 12))}
                    aria-label="Zoom out timeline"
                    className="rounded-lg border border-[rgba(243,240,233,0.08)] bg-[#17191F] p-1 hover:text-[#F3F0E9]"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoomPx((z) => Math.min(120, z + 12))}
                    aria-label="Zoom in timeline"
                    className="rounded-lg border border-[rgba(243,240,233,0.08)] bg-[#17191F] p-1 hover:text-[#F3F0E9]"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleMic()}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 ${
                      micStatus === 'active'
                        ? 'border-[#72D9C2]/50 bg-[#72D9C2]/18 text-[#72D9C2]'
                        : 'border-[rgba(243,240,233,0.1)] bg-[#17191F] text-[#9599A5] hover:text-[#F3F0E9]'
                    }`}
                  >
                    {micStatus === 'active' ? <Mic className="h-3 w-3" /> : <MicOff className="h-3 w-3" />}
                    {micStatus === 'active' ? 'Stop Mic' : 'Vocal Pitch'}
                  </button>
                </div>
              </div>
            )}

            {/* Main Musical Timeline */}
            <MusicalTimelineCanvas
              arrangement={arrangement}
              currentBeat={transport.currentBeat}
              transposeSemitones={transport.transposeSemitones}
              notationDisplay={notationDisplay}
              loopEnabled={transport.loopEnabled}
              loopStartBeat={transport.loopStartBeat}
              loopEndBeat={transport.loopEndBeat}
              pixelsPerBeat={zoomPx}
              activeNoteIds={transport.activeNoteIds}
              expectedMidis={mode === 'wait-for-me' ? waitSnap.expectedMidis : transport.activeMidis}
              onSeek={(beat) => playbackRef.current?.seek(beat)}
              onLoopChange={(a, b) => playbackRef.current?.setLoop(true, a, b)}
            />

            {/* Optional Vocal Pitch Panel */}
            {(mode === 'sing-along' || micStatus !== 'idle') && (
              <div className="space-y-1.5">
                <p className="text-[10.5px] text-[#9599A5]">
                  Local microphone analysis only (YIN pitch estimator). Headphones are recommended to avoid speaker bleed into vocal pitch detection.
                </p>
                {micError && (
                  <p className="rounded-lg border border-[#E47878]/35 bg-[#E47878]/10 px-3 py-1.5 text-xs text-[#f3b6b6]">
                    {micError}
                  </p>
                )}
                <VocalPitchCanvas
                  expectedMidi={expectedMidi}
                  tonicMidi={arrangement.tonicMidi + transport.transposeSemitones}
                  latestSample={latestVocal}
                  history={vocalHistory}
                  active={micStatus === 'active'}
                />
              </div>
            )}

            {/* Collapsible Adaptive Practice Drawer */}
            {showDrawer && (
              <div className="grid gap-4 rounded-2xl border border-[rgba(243,240,233,0.1)] bg-[#17191F] p-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xs font-semibold text-[#F3F0E9]">Progressive Tempo</h2>
                    <input
                      type="checkbox"
                      checked={progressive.enabled}
                      onChange={(e) => {
                        const next = { ...progressive, enabled: e.target.checked };
                        setProgressive(next);
                        practiceRef.current.setProgressiveTempo(next);
                      }}
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-[11px]">
                    <label className="text-[#9599A5]">
                      Start
                      <input
                        type="number"
                        value={progressive.startBpm}
                        onChange={(e) =>
                          setProgressive((p) => ({ ...p, startBpm: Number(e.target.value) }))
                        }
                        className="mt-1 w-full rounded bg-[#0D0E12] px-2 py-1 font-mono text-[#F3F0E9]"
                      />
                    </label>
                    <label className="text-[#9599A5]">
                      Target
                      <input
                        type="number"
                        value={progressive.targetBpm}
                        onChange={(e) =>
                          setProgressive((p) => ({ ...p, targetBpm: Number(e.target.value) }))
                        }
                        className="mt-1 w-full rounded bg-[#0D0E12] px-2 py-1 font-mono text-[#F3F0E9]"
                      />
                    </label>
                    <label className="text-[#9599A5]">
                      Step
                      <input
                        type="number"
                        value={progressive.stepBpm}
                        onChange={(e) =>
                          setProgressive((p) => ({ ...p, stepBpm: Number(e.target.value) }))
                        }
                        className="mt-1 w-full rounded bg-[#0D0E12] px-2 py-1 font-mono text-[#F3F0E9]"
                      />
                    </label>
                  </div>
                </div>

                <div className="space-y-2">
                  <h2 className="text-xs font-semibold text-[#F3F0E9]">Tracks</h2>
                  <div className="space-y-1.5">
                    {arrangement.tracks.map((tr) => (
                      <div
                        key={tr.id}
                        className="flex items-center justify-between rounded-lg bg-[#111319] px-3 py-1.5 text-xs"
                      >
                        <span className="truncate text-[#F3F0E9]">{tr.name}</span>
                        <button
                          type="button"
                          onClick={() => toggleTrackMute(tr.id)}
                          className={`rounded px-2 py-0.5 text-[10.5px] ${
                            tr.muted
                              ? 'bg-[#E47878]/20 text-[#E47878]'
                              : 'bg-[#72D9C2]/15 text-[#72D9C2]'
                          }`}
                        >
                          {tr.muted ? 'Muted' : 'Active'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Interactive Synchronized Instrument Deck */}
            <div className="shrink-0 rounded-2xl border border-[rgba(243,240,233,0.09)] bg-[#14161C] p-3">
              {instrumentId !== 'harp' ? (
                <HarmoniumKeyboard
                  config={harmoniumKeyboardConfig}
                  activeNotes={activeHarmoniumNotes}
                  expectedMidi={expectedMidi}
                  onNoteOn={(midi, src, sid) => harmoniumRef.current?.triggerNoteOn(midi, src, sid)}
                  onNoteOff={(src, sid) => harmoniumRef.current?.triggerNoteOff(src, sid)}
                />
              ) : (
                <div className="flex h-44 items-stretch justify-around gap-2 rounded-xl bg-[#0D0E12] px-4 py-3 sm:h-52">
                  {harpModel.strings.map((s) => {
                    const isSounding = harpActiveIds.has(s.id);
                    const isTarget = expectedMidi === Math.round(s.midiNote);
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onPointerDown={() => handlePluckHarpString(s.midiNote, s.id)}
                        className="group relative flex flex-1 flex-col items-center justify-between focus-visible:outline-none"
                      >
                        <span
                          className={`h-2.5 w-2.5 rounded-full ${
                            isTarget ? 'bg-[#DDB77A]' : 'bg-[#F3F0E9]/45'
                          }`}
                        />
                        <span
                          className={`w-[2px] flex-1 rounded-full transition-all duration-150 ${
                            isSounding
                              ? 'w-[4px] bg-[#72D9C2] shadow-[0_0_16px_rgba(114,217,194,0.8)]'
                              : isTarget
                                ? 'w-[3px] bg-[#DDB77A] shadow-[0_0_12px_rgba(221,183,122,0.7)]'
                                : 'bg-[#DDB77A]/40 group-hover:bg-[#72D9C2]/80'
                          }`}
                        />
                        <span className="mt-1 font-mono text-[10px] text-[#9599A5]">{s.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Bottom Precision Transport Bar */}
            <TransportBar
              snapshot={transport}
              onPlay={() => void playbackRef.current?.play()}
              onPause={() => playbackRef.current?.pause()}
              onStop={() => playbackRef.current?.stop()}
              onRestart={() => playbackRef.current?.restart()}
              onPrevSection={() => {
                const prev = [...sections]
                  .reverse()
                  .find((s) => s.startBeat < transport.currentBeat - 0.5);
                playbackRef.current?.seek(prev?.startBeat ?? 0);
              }}
              onNextSection={() => {
                const next = sections.find((s) => s.startBeat > transport.currentBeat + 0.1);
                if (next) playbackRef.current?.seek(next.startBeat);
              }}
              onSpeedChange={(sp) => playbackRef.current?.setSpeed(sp)}
              onTransposeChange={(st) => {
                playbackRef.current?.setTranspose(st);
                practiceRef.current.setTranspose(st);
                setWaitSnap(practiceRef.current.getWaitSnapshot());
              }}
              onToggleLoop={() => {
                const total = Math.max(4, getArrangementDurationBeats(arrangement));
                playbackRef.current?.setLoop(
                  !transport.loopEnabled,
                  transport.loopStartBeat,
                  Math.min(total, Math.max(transport.loopStartBeat + 4, transport.loopEndBeat)),
                );
              }}
              onToggleMetronome={() =>
                playbackRef.current?.setMetronomeEnabled(!transport.metronomeEnabled)
              }
              onCountInChange={(bars) => playbackRef.current?.setCountInBars(bars)}
            />
          </>
        )}
      </div>
    </AppShell>
  );
}
