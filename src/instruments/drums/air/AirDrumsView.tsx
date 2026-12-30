import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  Bug,
  Camera,
  CameraOff,
  CircleDot,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Square,
  Timer,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { CameraEngine } from '@/engines/camera/CameraEngine';
import { HandIdentityTracker } from '@/engines/tracking/HandIdentityTracker';
import { VisionEngine } from '@/engines/vision/VisionEngine';
import { DrumKitAudioEngine } from '@/instruments/drums/DrumKitAudioEngine';
import { DRUM_PIECES } from '@/instruments/drums/drumSpecs';
import {
  AirDrumsCanvas,
  type AirDrumsRenderState,
} from '@/instruments/drums/air/AirDrumsCanvas';
import { CalibrationWizard } from '@/instruments/drums/air/CalibrationWizard';
import {
  createDrumLayoutPreset,
  mirrorDrumLayout,
  PlaceByStrikingAggregator,
  refreshPadGeometry,
  scaleAndShiftDrumLayout,
  validateDrumLayout,
} from '@/instruments/drums/air/drumLayout';
import {
  GHOST_EXERCISES,
  GhostDrummerSession,
  type GhostModeKind,
} from '@/instruments/drums/air/ghostDrummer';
import {
  CALIBRATION_SCHEMA_VERSION,
  computeReplayAnalytics,
  deleteAllReplays,
  isCalibrationCompatible,
  loadCalibration,
  loadCustomDrumLayout,
  loadMarkerProfiles,
  loadReplays,
  resetCalibration,
  saveCalibration,
  saveCustomDrumLayout,
  saveMarkerProfiles,
  saveReplay,
} from '@/instruments/drums/air/replayAndStorage';
import { MicOnsetEngine } from '@/instruments/drums/air/MicOnsetEngine';
import { fuseOnsetWithSticks } from '@/instruments/drums/air/micFusion';
import { StickTemporalTracker } from '@/instruments/drums/air/stickFilter';
import {
  DrumStrikeEngine,
  handToVirtualStick,
} from '@/instruments/drums/air/strikeEngine';
import { StrikeInspectorPanel } from '@/instruments/drums/air/StrikeInspectorPanel';
import {
  LatencyTracker,
  StrikeInspector,
  type LatencySnapshot,
  type StrikeInspectorEntry,
} from '@/instruments/drums/air/telemetry';
import type {
  AirDrumsExperienceMode,
  AirDrumsInputMode,
  AirDrumsReplayRecord,
  AirDrumsTheme,
  DrumLayoutPresetId,
  DrumPad,
  ImpactFilterKind,
  MarkerCalibrationReport,
  MarkerColorProfile,
  PerformancePreset,
  RecordedDrumEvent,
  StickTrackingMode,
  TrackingDiagnostics,
  TrackingQualityStatus,
  VelocityCurveId,
} from '@/instruments/drums/air/types';
import { isEditableTarget } from '@/instruments/harmonium/keyboard/keyOwnership';
import { SharedAudioHost } from '@/music/audio/SharedAudioHost';
import { WebAudioMetronome } from '@/music/playback/metronome';
import type { Vector2 } from '@/types';
import { cameraToViewport } from '@/utils/coordinates';
import { RollingWindow } from '@/utils/math';

type WorkspaceTab = 'play' | 'learn' | 'calibrate' | 'customize';

const PERF_DIMENSIONS: Record<PerformancePreset, { w: number; h: number }> = {
  compatibility: { w: 192, h: 108 },
  balanced: { w: 256, h: 144 },
  'high-performance': { w: 320, h: 180 },
  'hd-640x360': { w: 640, h: 360 },
  'hd-640x480': { w: 640, h: 480 },
};

const EMPTY_LATENCY: LatencySnapshot = {
  processingMs: { p50: 0, p90: 0, p95: 0, p99: 0, samples: 0 },
  frameAgeMs: { p50: 0, p90: 0, p95: 0, p99: 0, samples: 0 },
  filterMs: { p50: 0, p90: 0, p95: 0, p99: 0, samples: 0 },
  strikeMs: { p50: 0, p90: 0, p95: 0, p99: 0, samples: 0 },
  dispatchMs: { p50: 0, p90: 0, p95: 0, p99: 0, samples: 0 },
  droppedFrames: 0,
  inferenceFps: 0,
  renderFps: 0,
  audioBaseLatencyMs: null,
  audioOutputLatencyMs: null,
  audioSampleRate: null,
};

const INITIAL_DIAG: TrackingDiagnostics = {
  status: 'idle',
  recommendation: null,
  trackingMode: 'hands-only',
  cameraFps: 0,
  analysisFps: 0,
  renderFps: 0,
  analysisDurationMs: 0,
  segmentationMs: 0,
  filteringMs: 0,
  strikeMs: 0,
  dispatchMs: 0,
  droppedFrames: 0,
  leftConfidence: 0,
  rightConfidence: 0,
  leftMeasured: false,
  rightMeasured: false,
  analysisWidth: 256,
  analysisHeight: 144,
  workerActive: false,
};

interface StickWorkerResult {
  type: 'result' | 'result-error' | 'calibration-result' | 'calibration-error';
  timestamp?: number;
  mode?: StickTrackingMode;
  left?: { tip: Vector2; grip: Vector2 | null; direction: Vector2; length: number | null; confidence: number; measured: boolean } | null;
  right?: { tip: Vector2; grip: Vector2 | null; direction: Vector2; length: number | null; confidence: number; measured: boolean } | null;
  lowLight?: boolean;
  backgroundConflict?: boolean;
  warning?: string | null;
  segmentationMs?: number;
  analysisWidth?: number;
  analysisHeight?: number;
  report?: MarkerCalibrationReport;
  message?: string;
}

export function AirDrumsView() {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Headless engines held in refs (zero React re-renders per frame!)
  const cameraRef = useRef<CameraEngine | null>(null);
  const visionRef = useRef<VisionEngine | null>(null);
  const handTrackerRef = useRef<HandIdentityTracker>(new HandIdentityTracker());
  const stickWorkerRef = useRef<Worker | null>(null);
  const stickFilterRef = useRef<StickTemporalTracker>(new StickTemporalTracker());
  const strikeEngineRef = useRef<DrumStrikeEngine>(new DrumStrikeEngine());
  const audioRef = useRef<DrumKitAudioEngine | null>(null);
  const micRef = useRef<MicOnsetEngine | null>(null);
  const latencyRef = useRef<LatencyTracker>(new LatencyTracker());
  const inspectorRef = useRef<StrikeInspector>(new StrikeInspector());
  const metroRef = useRef<WebAudioMetronome | null>(null);
  const ghostRef = useRef<GhostDrummerSession>(new GhostDrummerSession());
  const placeAggRef = useRef<PlaceByStrikingAggregator>(new PlaceByStrikingAggregator());

  const workerBusyRef = useRef(false);
  const pendingStickFrameRef = useRef<{ bitmap: ImageBitmap; timestamp: number; frameId: number } | null>(null);
  const droppedFramesRef = useRef(0);
  const lastFrameMsRef = useRef<number | null>(null);
  const lastPumpMsRef = useRef<number | null>(null);
  const lastHandGripsRef = useRef<{ left: Vector2 | null; right: Vector2 | null }>({
    left: null,
    right: null,
  });
  const lastRawStickRef = useRef<{
    left: { tip: Vector2; dir: Vector2 } | null;
    right: { tip: Vector2; dir: Vector2 } | null;
  }>({ left: null, right: null });
  const inputModeRef = useRef<AirDrumsInputMode>('hands-only');
  const experienceModeRef = useRef<AirDrumsExperienceMode>('air');
  const trackingModeRef = useRef<StickTrackingMode>('color-assisted');
  const markerProfilesRef = useRef<Record<'left' | 'right', MarkerColorProfile> | null>(null);
  const micOffsetMsRef = useRef(18);
  const hiHatOpenRef = useRef(false);
  const ghostBeatRef = useRef(0);
  const replayTimeoutsRef = useRef<number[]>([]);
  const recordingStartMsRef = useRef<number | null>(null);
  const recordedEventsRef = useRef<RecordedDrumEvent[]>([]);
  const trackingInterruptsRef = useRef(0);

  const camWindowRef = useRef(new RollingWindow(30));
  const segWindowRef = useRef(new RollingWindow(30));
  const filtWindowRef = useRef(new RollingWindow(30));
  const strikeWindowRef = useRef(new RollingWindow(30));
  const dispWindowRef = useRef(new RollingWindow(30));
  const lastStatusPushRef = useRef(0);

  // UI & Configuration state
  const [tab, setTab] = useState<WorkspaceTab>('play');
  const [experienceMode, setExperienceMode] = useState<AirDrumsExperienceMode>('air');
  const [inputMode, setInputMode] = useState<AirDrumsInputMode>('hands-only');
  const [trackingMode, setTrackingMode] = useState<StickTrackingMode>('color-assisted');
  const [impactFilter, setImpactFilter] = useState<ImpactFilterKind>('alpha-beta');
  const [strikeDepthOffset, setStrikeDepthOffset] = useState(0);
  const [recoveryZoneScale, setRecoveryZoneScale] = useState(1.0);
  const [enablePrediction, setEnablePrediction] = useState(true);
  const [enableSpeculativeAudio, setEnableSpeculativeAudio] = useState(false);
  const [showDebugOverlay, setShowDebugOverlay] = useState(false);
  const [showInspector, setShowInspector] = useState(false);
  const [micActive, setMicActive] = useState(false);
  const [micOffsetMs, setMicOffsetMs] = useState(18);
  const [perfPreset, setPerfPreset] = useState<PerformancePreset>('balanced');
  const [theme, setTheme] = useState<AirDrumsTheme>('studio');
  const [presetId, setPresetId] = useState<DrumLayoutPresetId>('acoustic');
  const [pads, setPads] = useState<DrumPad[]>(() => loadCustomDrumLayout());
  const [leftHanded, setLeftHanded] = useState(false);
  const [kitOpacity, setKitOpacity] = useState(0.76);
  const [cameraOpacity, setCameraOpacity] = useState(1.0);
  const [sensitivity, setSensitivity] = useState(1.0);
  const [velocityCurve, setVelocityCurve] = useState<VelocityCurveId>('expressive');
  const [volume, setVolume] = useState(0.85);
  const [muted, setMuted] = useState(false);
  const [hiHatOpen, setHiHatOpen] = useState(false);
  const [autoKick, setAutoKick] = useState(false);
  const [metronomeOn, setMetronomeOn] = useState(false);
  const [bpm, setBpm] = useState(76);
  const [selectedPadId, setSelectedPadId] = useState<string | null>(null);
  const [placingPadId, setPlacingPadId] = useState<string | null>(null);

  const [cameraStatus, setCameraStatus] = useState('idle');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [showOnboarding, setShowOnboarding] = useState(true);
  const [showInstructions, setShowInstructions] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [diag, setDiag] = useState<TrackingDiagnostics>(INITIAL_DIAG);
  const [latencySnap, setLatencySnap] = useState<LatencySnapshot>(EMPTY_LATENCY);
  const [inspectorEntries, setInspectorEntries] = useState<StrikeInspectorEntry[]>([]);
  const [rejectionCounts, setRejectionCounts] = useState<Record<string, number>>({});
  const [lastRejection, setLastRejection] = useState<string | null>(null);
  const [lastAcceptedDrum, setLastAcceptedDrum] = useState<string | null>(null);

  const [markerProfiles, setMarkerProfiles] = useState<Record<'left' | 'right', MarkerColorProfile>>(
    () => loadMarkerProfiles(),
  );
  const [lastLeftReport, setLastLeftReport] = useState<MarkerCalibrationReport | null>(null);
  const [lastRightReport, setLastRightReport] = useState<MarkerCalibrationReport | null>(null);
  const [calTestStrikes, setCalTestStrikes] = useState(0);

  // Ghost Drummer state
  const [ghostExIdx, setGhostExIdx] = useState(0);
  const [ghostMode, setGhostMode] = useState<GhostModeKind>('follow-along');
  const [ghostRunning, setGhostRunning] = useState(false);
  const [ghostSummary, setGhostSummary] = useState({
    correct: 0,
    early: 0,
    late: 0,
    missed: 0,
    extra: 0,
    avgErrorMs: null as number | null,
  });

  // Recording / Replay state
  const [recording, setRecording] = useState(false);
  const [replays, setReplays] = useState<AirDrumsReplayRecord[]>(() => loadReplays());
  const [lastHitLabel, setLastHitLabel] = useState('Ready');

  const renderStateRef = useRef<AirDrumsRenderState>({
    pads,
    impacts: new Map(),
    sticks: [],
    trails: { left: [], right: [] },
    heatmapPoints: [],
    ghostTargets: [],
    ghostActiveBeat: null,
    reducedMotion:
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches),
  });

  // Sync config changes into refs so mount-once vision/worker callbacks never read stale closures
  useEffect(() => {
    renderStateRef.current.pads = pads;
  }, [pads]);

  useEffect(() => {
    inputModeRef.current = inputMode;
  }, [inputMode]);

  useEffect(() => {
    experienceModeRef.current = experienceMode;
  }, [experienceMode]);

  useEffect(() => {
    trackingModeRef.current = trackingMode;
  }, [trackingMode]);

  useEffect(() => {
    micOffsetMsRef.current = micOffsetMs;
  }, [micOffsetMs]);

  useEffect(() => {
    hiHatOpenRef.current = hiHatOpen;
  }, [hiHatOpen]);

  useEffect(() => {
    markerProfilesRef.current = markerProfiles;
  }, [markerProfiles]);

  useEffect(() => {
    stickFilterRef.current.setOptions({
      impactFilter,
      enablePrediction,
    });
  }, [impactFilter, enablePrediction]);

  useEffect(() => {
    strikeEngineRef.current.updateConfig({
      sensitivity,
      velocityCurve,
      hiHatOpen,
      recoveryZoneScale,
      enablePredictiveAudio: enableSpeculativeAudio,
      minVelocity: Math.max(0.22, 0.36 / sensitivity),
    });
  }, [sensitivity, velocityCurve, hiHatOpen, recoveryZoneScale, enableSpeculativeAudio]);

  useEffect(() => {
    SharedAudioHost.setMasterVolume(volume);
    SharedAudioHost.setMuted(muted);
  }, [volume, muted]);

  const layoutWarnings = useMemo(() => validateDrumLayout(pads), [pads]);
  const activeGhostEx = GHOST_EXERCISES[ghostExIdx]!;

  // Immediate live percussion dispatcher (zero setTimeout / zero rAF wait!)
  const dispatchStrike = useCallback(
    (
      padId: string,
      pieceId: DrumPad['pieceId'],
      articulation: DrumPad['articulation'],
      velocity: number,
      stickId: string,
      impactPoint: Vector2,
      localX: number,
      localRadius: number,
      isAuto = false,
    ) => {
      const t0 = performance.now();
      audioRef.current?.strike(pieceId, velocity, articulation);
      dispWindowRef.current.push(performance.now() - t0);

      renderStateRef.current.impacts.set(padId, {
        ageSec: 0,
        intensity: velocity,
        localX,
      });
      if (!isAuto) {
        renderStateRef.current.heatmapPoints = [
          ...renderStateRef.current.heatmapPoints.slice(-99),
          { padId, x: impactPoint.x, y: impactPoint.y },
        ];
        setLastHitLabel(`${pieceId} (${articulation})`);
      }

      if (tab === 'calibrate') {
        setCalTestStrikes((c) => c + 1);
      }

      if (placingPadId && !isAuto) {
        placeAggRef.current.addStrikePoint(impactPoint);
        if (placeAggRef.current.getCount() >= 3) {
          const est = placeAggRef.current.estimate();
          if (est) {
            setPads((prev) =>
              prev.map((p) =>
                p.id === placingPadId
                  ? refreshPadGeometry({ ...p, center: est.center })
                  : p,
              ),
            );
            setStatusMessage(`Placed drum at your median strike spot (${est.acceptedCount} hits).`);
          }
          placeAggRef.current.reset();
          setPlacingPadId(null);
          strikeEngineRef.current.reset();
        }
        return;
      }

      if (tab === 'learn' && !isAuto) {
        const res = ghostRef.current.recordUserStrike(
          {
            padId,
            pieceId,
            articulation,
            stickId,
            crossingTimestampMs: t0,
            dispatchedTimestampMs: t0,
            impactPoint,
            localX,
            localRadius,
            incomingSpeed: 1,
            velocity,
            confidence: 1,
            moveFractionT: 0.5,
            trackingMode,
            measured: true,
          },
          ghostBeatRef.current,
        );
        setGhostSummary(ghostRef.current.getSummary());
        if (ghostMode === 'wait') {
          const next = ghostRef.current.getExpectedWaitStep();
          renderStateRef.current.ghostTargets = next ? [next] : [];
        }
        void res;
      }

      if (recordingStartMsRef.current !== null && !isAuto) {
        recordedEventsRef.current.push({
          padId,
          pieceId,
          articulation,
          stickId,
          relativeMs: Math.round(performance.now() - recordingStartMsRef.current),
          velocity,
          localX,
          localRadius,
          impactPoint,
        });
      }
    },
    [tab, placingPadId, trackingMode, ghostMode],
  );

  const dispatchStrikeRef = useRef(dispatchStrike);
  useEffect(() => {
    dispatchStrikeRef.current = dispatchStrike;
  }, [dispatchStrike]);

  // Initialize audio, camera, vision, mic onset detector, and stick worker once
  useEffect(() => {
    const audio = new DrumKitAudioEngine();
    audioRef.current = audio;
    strikeEngineRef.current.attachInspector(inspectorRef.current);

    const mic = new MicOnsetEngine();
    micRef.current = mic;
    const unsubMic = mic.onOnset((onset) => {
      if (experienceModeRef.current !== 'surface') return;
      const fused = fuseOnsetWithSticks(
        onset,
        renderStateRef.current.sticks,
        renderStateRef.current.pads,
        {
          calibrationOffsetMs: micOffsetMsRef.current,
          hiHatOpen: hiHatOpenRef.current,
        },
      );
      if (fused.accepted && fused.pad && fused.impactPoint && fused.stickId) {
        const claimed = strikeEngineRef.current.commitExternalStroke(
          fused.stickId,
          fused.pad,
          onset.timestampMs,
        );
        if (claimed) {
          mic.notifyPlaybackSpike(50);
          inspectorRef.current.record({
            timestampMs: onset.timestampMs,
            frameId: null,
            stickId: fused.stickId,
            strokeId: strikeEngineRef.current.getActiveStrokeId(fused.stickId),
            candidateDrum: fused.pad.id,
            confidence: fused.fusionConfidence,
            incomingVelocity: fused.velocity,
            maxDownwardDisplacement: 0,
            impactPoint: fused.impactPoint,
            detector: 'surface-fusion',
            armed: true,
            accepted: true,
            rejectionReason: null,
            processingMs: 0,
          });
          dispatchStrikeRef.current(
            fused.pad.id,
            fused.pad.pieceId,
            fused.articulation,
            fused.velocity,
            fused.stickId,
            fused.impactPoint,
            fused.localX,
            fused.localRadius,
          );
        }
      } else {
        inspectorRef.current.record({
          timestampMs: onset.timestampMs,
          frameId: null,
          stickId: fused.stickId ?? 'mic',
          strokeId: 0,
          candidateDrum: fused.pad?.id ?? null,
          confidence: fused.fusionConfidence,
          incomingVelocity: onset.strength,
          maxDownwardDisplacement: 0,
          impactPoint: fused.impactPoint ?? { x: 0.5, y: 0.5 },
          detector: 'surface-fusion',
          armed: false,
          accepted: false,
          rejectionReason: fused.pad ? 'low-confidence' : 'outside-drum-boundary',
          processingMs: 0,
          detail: fused.rejectionReason ?? undefined,
        });
      }
    });

    const cam = new CameraEngine();
    cameraRef.current = cam;
    if (videoRef.current) cam.attachVideoElement(videoRef.current);

    const vision = new VisionEngine();
    visionRef.current = vision;

    const metro = new WebAudioMetronome();
    metroRef.current = metro;

    const unsubCam = cam.onStateChange((st) => {
      setCameraStatus(st.status);
      setCameraError(st.error);
      if (st.status === 'active' && st.info) {
        const cal = loadCalibration();
        if (cal && !isCalibrationCompatible(cal, st.info.width, st.info.height)) {
          setStatusMessage('Camera resolution/aspect changed — recalibrate for best accuracy.');
        }
      }
    });

    // Listen to MediaPipe frames for Hands-Only, Virtual Extension, and Markerless hand grip hints
    const unsubVision = vision.onFrame((frame) => {
      if (!frame.hands) return;
      const vid = videoRef.current;
      const sw = vid?.videoWidth || 1280;
      const sh = vid?.videoHeight || 720;
      const vw = rootRef.current?.clientWidth || 1280;
      const vh = rootRef.current?.clientHeight || 720;
      const mapPoint = (pt: Vector2) => cameraToViewport(pt, sw, sh, vw, vh, true);

      // Retain raw unmirrored palm centers (landmark 9) for stick.worker markerless mode
      const rawHands = frame.hands;
      const rawL = rawHands.find((h) => h.handedness === 'left') ?? rawHands[0];
      const rawR =
        rawHands.find((h) => h.handedness === 'right' && h !== rawL) ?? rawHands[1];
      lastHandGripsRef.current = {
        left: rawL?.landmarks[9] ? { x: rawL.landmarks[9].x, y: rawL.landmarks[9].y } : null,
        right: rawR?.landmarks[9] ? { x: rawR.landmarks[9].x, y: rawR.landmarks[9].y } : null,
      };

      const tracked = handTrackerRef.current.update(frame.hands, frame.timestamp, {
        mirror: false, // mapPoint mirrors exactly once
        mapPoint,
      });

      const leftHand = tracked.hands.find((h) => h.handedness === 'left') ?? tracked.hands[0];
      const rightHand =
        tracked.hands.find((h) => h.handedness === 'right' && h !== leftHand) ??
        tracked.hands[1];

      const curInput = inputModeRef.current;
      const curTrack = trackingModeRef.current;
      if (curInput === 'hands-only' || (curInput === 'physical-sticks' && curTrack === 'virtual-extension')) {
        const vMode =
          curInput === 'physical-sticks' && curTrack === 'virtual-extension'
            ? 'virtual-extension'
            : 'hands-only';
        const tf0 = performance.now();
        const sL = leftHand
          ? handToVirtualStick('left', leftHand.landmarks, frame.timestamp, { mode: vMode })
          : null;
        const sR = rightHand
          ? handToVirtualStick('right', rightHand.landmarks, frame.timestamp, { mode: vMode })
          : null;
        const confL = leftHand ? Math.max(0.65, leftHand.handednessConfidence || 0.85) : 0;
        const confR = rightHand ? Math.max(0.65, rightHand.handednessConfidence || 0.85) : 0;
        const filtL = stickFilterRef.current.update(
          'left',
          sL
            ? {
                tip: sL.tip,
                grip: sL.grip,
                direction: sL.direction,
                length: sL.length,
                confidence: confL,
                trackingMode: vMode,
                measured: false,
              }
            : null,
          frame.timestamp,
        );
        const filtR = stickFilterRef.current.update(
          'right',
          sR
            ? {
                tip: sR.tip,
                grip: sR.grip,
                direction: sR.direction,
                length: sR.length,
                confidence: confR,
                trackingMode: vMode,
                measured: false,
              }
            : null,
          frame.timestamp,
        );
        const filtDoneMs = performance.now();
        filtWindowRef.current.push(filtDoneMs - tf0);

        if (!filtL && !filtR) trackingInterruptsRef.current += 1;

        const list = [filtL, filtR].filter((x): x is NonNullable<typeof x> => x !== null);
        renderStateRef.current.sticks = list;
        for (const s of list) {
          s.strokeState = strikeEngineRef.current.getStickState(s.id);
          const tr = renderStateRef.current.trails[s.id] ?? [];
          tr.push({ x: s.smoothedTip.x, y: s.smoothedTip.y });
          if (tr.length > 10) tr.shift();
          renderStateRef.current.trails[s.id] = tr;
        }

        const ts0 = performance.now();
        let didDispatch = false;
        const fid = latencyRef.current.allocateFrameId();
        for (const st of list) {
          const hit = strikeEngineRef.current.processStick(
            st,
            renderStateRef.current.pads,
            undefined,
            fid,
          );
          st.strokeState = strikeEngineRef.current.getStickState(st.id);
          if (hit) {
            didDispatch = true;
            dispatchStrikeRef.current(
              hit.padId,
              hit.pieceId,
              hit.articulation,
              hit.velocity,
              hit.stickId,
              hit.impactPoint,
              hit.localX,
              hit.localRadius,
            );
          }
        }
        const strikeDoneMs = performance.now();
        strikeWindowRef.current.push(strikeDoneMs - ts0);
        latencyRef.current.recordFrame({
          frameId: fid,
          frameAvailMs: frame.timestamp,
          procStartMs: tf0 - frame.inferenceMs,
          procDoneMs: tf0,
          rawTipMs: tf0,
          filterDoneMs: filtDoneMs,
          strikeClassMs: strikeDoneMs,
          dispatchMs: didDispatch ? strikeDoneMs : null,
          audioSchedMs: didDispatch ? performance.now() : null,
          renderMs: null,
        });

        const nowMs = performance.now();
        if (nowMs - lastStatusPushRef.current > 180) {
          lastStatusPushRef.current = nowMs;
          const vDiag = vision.getDiagnostics();
          const status: TrackingQualityStatus =
            !filtL && !filtR
              ? 'looking'
              : !filtL
                ? 'left-missing'
                : !filtR
                  ? 'right-missing'
                  : 'ready';
          setDiag({
            status,
            recommendation:
              status === 'looking'
                ? 'Raise both hands into view — your two index fingertips act as drumsticks.'
                : null,
            trackingMode: vMode,
            cameraFps: vDiag.cameraFps,
            analysisFps: vDiag.inferenceFps,
            renderFps: 60,
            analysisDurationMs: vDiag.inferenceDurationMs,
            segmentationMs: vDiag.inferenceDurationMs,
            filteringMs: filtWindowRef.current.median,
            strikeMs: strikeWindowRef.current.median,
            dispatchMs: dispWindowRef.current.median,
            droppedFrames: vDiag.droppedFrames,
            leftConfidence: filtL?.confidence ?? 0,
            rightConfidence: filtR?.confidence ?? 0,
            leftMeasured: false,
            rightMeasured: false,
            analysisWidth: sw,
            analysisHeight: sh,
            workerActive: vDiag.mode.startsWith('worker'),
          });
        }
      }
    });

    // Dedicated pixel-processing Web Worker
    let worker: Worker | null = null;
    try {
      worker = new Worker(new URL('../../../workers/stick.worker.ts', import.meta.url), {
        type: 'module',
      });
      worker.onmessage = (ev: MessageEvent<StickWorkerResult>) => {
        const msg = ev.data;
        if (msg.type === 'calibration-result' && msg.report) {
          const rep = msg.report;
          if (rep.profile.id === 'left') setLastLeftReport(rep);
          else setLastRightReport(rep);
          if (rep.accepted) {
            setMarkerProfiles((prev) => {
              const next = { ...prev, [rep.profile.id]: rep.profile };
              saveMarkerProfiles(next);
              return next;
            });
            setStatusMessage(`${rep.profile.label} calibrated successfully.`);
          }
          return;
        }
        if (msg.type === 'result-error') {
          workerBusyRef.current = false;
          return;
        }
        if (msg.type === 'result') {
          workerBusyRef.current = false;
          const ts = msg.timestamp ?? performance.now();
          segWindowRef.current.push(msg.segmentationMs ?? 0);

          const tf0 = performance.now();
          const vid = videoRef.current;
          const sw = vid?.videoWidth || 1280;
          const sh = vid?.videoHeight || 720;
          const vw = rootRef.current?.clientWidth || 1280;
          const vh = rootRef.current?.clientHeight || 720;
          const mapCamObs = (
            side: 'left' | 'right',
            obs: StickWorkerResult['left'],
          ) => {
            if (!obs) {
              lastRawStickRef.current[side] = null;
              return null;
            }
            lastRawStickRef.current[side] = { tip: obs.tip, dir: obs.direction };
            return {
              ...obs,
              tip: cameraToViewport(obs.tip, sw, sh, vw, vh, true),
              grip: obs.grip ? cameraToViewport(obs.grip, sw, sh, vw, vh, true) : null,
              direction: { x: -obs.direction.x, y: obs.direction.y },
              trackingMode: msg.mode ?? 'color-assisted',
            };
          };
          const mappedLeft = mapCamObs('left', msg.left ?? null);
          const mappedRight = mapCamObs('right', msg.right ?? null);
          const fL = stickFilterRef.current.update('left', mappedLeft, ts);
          const fR = stickFilterRef.current.update('right', mappedRight, ts);
          const filtDoneMs = performance.now();
          filtWindowRef.current.push(filtDoneMs - tf0);

          if (!fL && !fR) trackingInterruptsRef.current += 1;

          const activeSticks = [fL, fR].filter((s): s is NonNullable<typeof s> => s !== null);
          renderStateRef.current.sticks = activeSticks;
          for (const s of activeSticks) {
            s.strokeState = strikeEngineRef.current.getStickState(s.id);
            const tr = renderStateRef.current.trails[s.id] ?? [];
            tr.push({ x: s.smoothedTip.x, y: s.smoothedTip.y });
            if (tr.length > 10) tr.shift();
            renderStateRef.current.trails[s.id] = tr;
          }

          const ts0 = performance.now();
          let didDispatch = false;
          const fid = latencyRef.current.allocateFrameId();
          for (const s of activeSticks) {
            const hit = strikeEngineRef.current.processStick(
              s,
              renderStateRef.current.pads,
              undefined,
              fid,
            );
            s.strokeState = strikeEngineRef.current.getStickState(s.id);
            if (hit) {
              didDispatch = true;
              dispatchStrikeRef.current(
                hit.padId,
                hit.pieceId,
                hit.articulation,
                hit.velocity,
                hit.stickId,
                hit.impactPoint,
                hit.localX,
                hit.localRadius,
              );
            }
          }
          const strikeDoneMs = performance.now();
          strikeWindowRef.current.push(strikeDoneMs - ts0);
          latencyRef.current.recordFrame({
            frameId: fid,
            frameAvailMs: ts,
            procStartMs: tf0 - (msg.segmentationMs ?? 0),
            procDoneMs: tf0,
            rawTipMs: tf0,
            filterDoneMs: filtDoneMs,
            strikeClassMs: strikeDoneMs,
            dispatchMs: didDispatch ? strikeDoneMs : null,
            audioSchedMs: didDispatch ? performance.now() : null,
            renderMs: null,
          });

          // Immediately flush 1-slot pending latest frame if one arrived while busy
          if (pendingStickFrameRef.current && stickWorkerRef.current) {
            const pending = pendingStickFrameRef.current;
            pendingStickFrameRef.current = null;
            workerBusyRef.current = true;
            lastPumpMsRef.current = pending.timestamp;
            const prevRawL = lastRawStickRef.current.left;
            const prevRawR = lastRawStickRef.current.right;
            stickWorkerRef.current.postMessage(
              {
                type: 'process',
                bitmap: pending.bitmap,
                timestamp: pending.timestamp,
                mode: trackingModeRef.current,
                targetWidth: msg.analysisWidth ?? 256,
                targetHeight: msg.analysisHeight ?? 144,
                mirror: false,
                leftProfile: markerProfilesRef.current?.left,
                rightProfile: markerProfilesRef.current?.right,
                prevLeft: prevRawL?.tip ?? null,
                prevRight: prevRawR?.tip ?? null,
                prevVelLeft: fL ? { x: -fL.velocity.x, y: fL.velocity.y } : null,
                prevVelRight: fR ? { x: -fR.velocity.x, y: fR.velocity.y } : null,
                roiRadiusNorm:
                  prevRawL && prevRawR && fL && fR && fL.confidence > 0.6 && fR.confidence > 0.6
                    ? 0.16
                    : undefined,
                handGripLeft: lastHandGripsRef.current.left,
                handGripRight: lastHandGripsRef.current.right,
                prevDirLeft: prevRawL?.dir ?? null,
                prevDirRight: prevRawR?.dir ?? null,
                dtSec: 0.033,
              },
              [pending.bitmap],
            );
          }

          const nowMs = performance.now();
          if (nowMs - lastStatusPushRef.current > 180) {
            lastStatusPushRef.current = nowMs;
            const status: TrackingQualityStatus = msg.lowLight
              ? 'low-light'
              : msg.backgroundConflict
                ? 'background-conflict'
                : !fL && !fR
                  ? 'looking'
                  : !fL
                    ? 'left-missing'
                    : !fR
                      ? 'right-missing'
                      : 'ready';
            setDiag({
              status,
              recommendation: msg.warning ?? null,
              trackingMode: msg.mode ?? 'color-assisted',
              cameraFps: camWindowRef.current.average > 0 ? 1000 / camWindowRef.current.average : 0,
              analysisFps: segWindowRef.current.average > 0 ? 1000 / Math.max(16, segWindowRef.current.average) : 0,
              renderFps: 60,
              analysisDurationMs: segWindowRef.current.median + filtWindowRef.current.median,
              segmentationMs: segWindowRef.current.median,
              filteringMs: filtWindowRef.current.median,
              strikeMs: strikeWindowRef.current.median,
              dispatchMs: dispWindowRef.current.median,
              droppedFrames: droppedFramesRef.current,
              leftConfidence: fL?.confidence ?? 0,
              rightConfidence: fR?.confidence ?? 0,
              leftMeasured: Boolean(fL?.measured),
              rightMeasured: Boolean(fR?.measured),
              analysisWidth: msg.analysisWidth ?? 256,
              analysisHeight: msg.analysisHeight ?? 144,
              workerActive: true,
            });
          }
        }
      };
      stickWorkerRef.current = worker;
    } catch {
      queueMicrotask(() => {
        setStatusMessage('Stick worker unavailable — continuing with Keyboard / Mouse / Touch.');
      });
    }

    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);

    // Periodic lightweight telemetry snapshot updater (only updates UI when panel open!)
    const diagTimer = window.setInterval(() => {
      setLatencySnap(latencyRef.current.getSnapshot(audio.getLatencyInfo()));
      setInspectorEntries(inspectorRef.current.getRecent(40));
      setRejectionCounts(inspectorRef.current.getRejectionCounts());
      setLastRejection(inspectorRef.current.getLastRejection());
      setLastAcceptedDrum(inspectorRef.current.getLastAcceptedDrum());
    }, 350);

    return () => {
      window.clearInterval(diagTimer);
      for (const tid of replayTimeoutsRef.current) window.clearTimeout(tid);
      replayTimeoutsRef.current = [];
      if (pendingStickFrameRef.current) {
        pendingStickFrameRef.current.bitmap.close();
        pendingStickFrameRef.current = null;
      }
      document.removeEventListener('fullscreenchange', onFs);
      unsubCam();
      unsubVision();
      unsubMic();
      mic.stop();
      worker?.terminate();
      stickWorkerRef.current = null;
      vision.dispose();
      cam.dispose();
      audio.dispose();
      metro.dispose();
    };
    // Mount once for clean worker/camera lifecycle
  }, []);

  // Pump camera frames to stick.worker.ts for Physical Sticks modes (requestVideoFrameCallback w/ rAF fallback)
  useEffect(() => {
    if (
      cameraStatus !== 'active' ||
      inputMode !== 'physical-sticks' ||
      trackingMode === 'virtual-extension'
    ) {
      return;
    }
    let cancelled = false;
    let rafId = 0;
    let rvfcId = 0;
    const dims = PERF_DIMENSIONS[perfPreset];

    const processFrame = (nowMs: number) => {
      if (cancelled) return;
      const video = videoRef.current;
      const worker = stickWorkerRef.current;
      if (video && worker && video.readyState >= 2 && video.videoWidth > 0) {
        if (lastFrameMsRef.current !== null) {
          const dt = nowMs - lastFrameMsRef.current;
          if (dt > 0 && dt < 1000) camWindowRef.current.push(dt);
        }
        lastFrameMsRef.current = nowMs;

        const dtSec =
          lastPumpMsRef.current !== null
            ? Math.min(0.2, Math.max(0.008, (nowMs - lastPumpMsRef.current) / 1000))
            : 0.033;

        const bitmapOpts: ImageBitmapOptions =
          typeof ImageBitmap !== 'undefined'
            ? { resizeWidth: dims.w, resizeHeight: dims.h, resizeQuality: 'low' }
            : {};

        const dispatchBitmap = (bitmap: ImageBitmap, ts: number, frameId: number) => {
          if (cancelled || !stickWorkerRef.current) {
            bitmap.close();
            workerBusyRef.current = false;
            return;
          }
          const prevRawL = lastRawStickRef.current.left;
          const prevRawR = lastRawStickRef.current.right;
          const prevL = renderStateRef.current.sticks.find((s) => s.id === 'left');
          const prevR = renderStateRef.current.sticks.find((s) => s.id === 'right');
          stickWorkerRef.current.postMessage(
            {
              type: 'process',
              bitmap,
              timestamp: ts,
              frameId,
              mode: trackingMode,
              targetWidth: dims.w,
              targetHeight: dims.h,
              mirror: false,
              leftProfile: markerProfiles.left,
              rightProfile: markerProfiles.right,
              prevLeft: prevRawL?.tip ?? null,
              prevRight: prevRawR?.tip ?? null,
              prevVelLeft: prevL ? { x: -prevL.velocity.x, y: prevL.velocity.y } : null,
              prevVelRight: prevR ? { x: -prevR.velocity.x, y: prevR.velocity.y } : null,
              roiRadiusNorm:
                prevRawL && prevRawR && prevL && prevR && prevL.confidence > 0.6 && prevR.confidence > 0.6
                  ? 0.16
                  : undefined,
              handGripLeft: lastHandGripsRef.current.left,
              handGripRight: lastHandGripsRef.current.right,
              prevDirLeft: prevRawL?.dir ?? null,
              prevDirRight: prevRawR?.dir ?? null,
              dtSec,
            },
            [bitmap],
          );
        };

        const frameId = latencyRef.current.allocateFrameId();
        if (workerBusyRef.current) {
          droppedFramesRef.current += 1;
          latencyRef.current.recordDroppedFrame();
          createImageBitmap(video, bitmapOpts)
            .then((bitmap) => {
              if (cancelled || !stickWorkerRef.current) {
                bitmap.close();
                return;
              }
              if (pendingStickFrameRef.current) {
                pendingStickFrameRef.current.bitmap.close();
              }
              pendingStickFrameRef.current = { bitmap, timestamp: nowMs, frameId };
            })
            .catch(() => undefined);
        } else {
          workerBusyRef.current = true;
          lastPumpMsRef.current = nowMs;
          createImageBitmap(video, bitmapOpts)
            .then((bitmap) => dispatchBitmap(bitmap, nowMs, frameId))
            .catch(() => {
              workerBusyRef.current = false;
            });
        }
      }
      scheduleNext();
    };

    const scheduleNext = () => {
      if (cancelled) return;
      const vid = videoRef.current as (HTMLVideoElement & {
        requestVideoFrameCallback?: (cb: (now: number) => void) => number;
      }) | null;
      if (vid && typeof vid.requestVideoFrameCallback === 'function') {
        rvfcId = vid.requestVideoFrameCallback((now) => processFrame(now));
      } else {
        rafId = requestAnimationFrame(processFrame);
      }
    };

    const videoEl = videoRef.current;
    scheduleNext();
    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      const vid = videoEl as (HTMLVideoElement & {
        cancelVideoFrameCallback?: (id: number) => void;
      }) | null;
      if (rvfcId && vid && typeof vid.cancelVideoFrameCallback === 'function') {
        vid.cancelVideoFrameCallback(rvfcId);
      }
    };
  }, [cameraStatus, inputMode, perfPreset, trackingMode, markerProfiles]);

  // Scoped keyboard shortcuts (Space = Kick ONLY in AirDrums!)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        setHiHatOpen(true);
        return;
      }
      if (e.repeat) return;
      const spec = DRUM_PIECES.find((p) => p.keyCode === e.code);
      if (spec) {
        e.preventDefault();
        const pad = renderStateRef.current.pads.find((p) => p.pieceId === spec.id);
        dispatchStrike(
          pad?.id ?? spec.id,
          spec.id,
          spec.id === 'hihat-open' ? 'open' : spec.id === 'hihat-closed' ? 'closed' : 'center',
          0.85,
          'keyboard',
          pad?.center ?? { x: 0.5, y: 0.5 },
          0,
          0.2,
        );
      } else if (e.code === 'Escape') {
        audioRef.current?.silence();
        setShowSettings(false);
        setShowInstructions(false);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        setHiHatOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [dispatchStrike]);

  // Metronome & optional Auto Kick accompaniment (never scored as user hits!)
  useEffect(() => {
    if (!metronomeOn && !autoKick) return;
    let beat = 0;
    const ms = Math.max(250, Math.round(60000 / Math.max(40, Math.min(200, bpm))));
    const timer = setInterval(() => {
      if (metronomeOn) metroRef.current?.click(beat % 4 === 0);
      if (autoKick && beat % 2 === 0) {
        const kickPad = renderStateRef.current.pads.find((p) => p.pieceId === 'kick');
        dispatchStrike(
          kickPad?.id ?? 'kick',
          'kick',
          'center',
          0.78,
          'auto',
          kickPad?.center ?? { x: 0.5, y: 0.82 },
          0,
          0.1,
          true,
        );
      }
      beat += 1;
    }, ms);
    return () => clearInterval(timer);
  }, [metronomeOn, autoKick, bpm, dispatchStrike]);

  // Ghost Drummer demo/follow-along runner
  useEffect(() => {
    if (!ghostRunning) {
      renderStateRef.current.ghostTargets = [];
      return;
    }
    ghostRef.current.load(activeGhostEx, ghostMode);
    ghostRef.current.setBpm(bpm);
    const steps = ghostRef.current.getSteps();
    if (ghostMode === 'wait') {
      renderStateRef.current.ghostTargets = steps[0] ? [steps[0]] : [];
      return;
    }
    let idx = 0;
    const ms = Math.max(250, Math.round(60000 / Math.max(40, Math.min(180, bpm))));
    const showStep = () => {
      const step = steps[idx % steps.length];
      if (step) {
        ghostBeatRef.current = step.beat;
        renderStateRef.current.ghostTargets = [step];
        renderStateRef.current.ghostActiveBeat = step.beat;
        if (ghostMode === 'demo') {
          const pad = renderStateRef.current.pads.find((p) => p.id === step.padId || p.pieceId === step.pieceId);
          dispatchStrike(
            pad?.id ?? step.padId,
            step.pieceId,
            'center',
            0.72,
            step.hand,
            pad?.center ?? { x: 0.5, y: 0.6 },
            0,
            0.1,
            true,
          );
        }
      }
      idx += 1;
    };
    showStep();
    const timer = setInterval(showStep, ms);
    return () => clearInterval(timer);
  }, [ghostRunning, ghostMode, activeGhostEx, bpm, dispatchStrike]);

  const handleSwitchInputMode = (next: AirDrumsInputMode) => {
    strikeEngineRef.current.reset();
    stickFilterRef.current.reset();
    renderStateRef.current.sticks = [];
    renderStateRef.current.trails = { left: [], right: [] };
    setInputMode(next);
    if (next === 'keyboard' || next === 'pointer') {
      visionRef.current?.stop();
      cameraRef.current?.stop();
    } else if (
      (next === 'hands-only' ||
        (next === 'physical-sticks' &&
          (trackingModeRef.current === 'markerless' ||
            trackingModeRef.current === 'virtual-extension'))) &&
      cameraStatus === 'active' &&
      videoRef.current
    ) {
      void visionRef.current?.initialize().then((ok) => {
        if (ok && videoRef.current) visionRef.current?.start(videoRef.current);
      });
    }
  };

  const handleSwitchTrackingMode = (next: StickTrackingMode) => {
    strikeEngineRef.current.reset();
    stickFilterRef.current.reset();
    lastRawStickRef.current = { left: null, right: null };
    stickWorkerRef.current?.postMessage({ type: 'reset' });
    setTrackingMode(next);
    if (
      cameraStatus === 'active' &&
      videoRef.current &&
      (next === 'markerless' || next === 'virtual-extension')
    ) {
      void visionRef.current?.initialize().then((ok) => {
        if (ok && videoRef.current) visionRef.current?.start(videoRef.current);
      });
    }
  };

  const handleStartCamera = async () => {
    setShowOnboarding(false);
    audioRef.current?.prewarm();
    const ok = await cameraRef.current?.start();
    const curInput = inputModeRef.current;
    const curTrack = trackingModeRef.current;
    const curExp = experienceModeRef.current;
    if (
      ok &&
      videoRef.current &&
      curExp !== 'precision' &&
      (curInput === 'hands-only' ||
        curTrack === 'markerless' ||
        curTrack === 'virtual-extension')
    ) {
      const vOk = await visionRef.current?.initialize();
      if (vOk && videoRef.current) visionRef.current?.start(videoRef.current);
    }
  };

  const handleToggleMic = async () => {
    audioRef.current?.prewarm();
    if (micActive) {
      micRef.current?.stop();
      setMicActive(false);
      return;
    }
    const ok = await micRef.current?.start();
    setMicActive(Boolean(ok));
    if (!ok) {
      const st = micRef.current?.getStatus();
      setStatusMessage(st?.error ?? 'Microphone unavailable — continuing in contactless Air Mode.');
    } else {
      setStatusMessage('Surface Mode mic active — headphones recommended to prevent speaker leakage.');
    }
  };

  const handleSwitchExperienceMode = (next: AirDrumsExperienceMode) => {
    audioRef.current?.prewarm();
    strikeEngineRef.current.reset();
    stickFilterRef.current.reset();
    setExperienceMode(next);
    if (next === 'precision') {
      // Precision Mode: zero continuous MediaPipe overhead, colour-assisted markers only
      visionRef.current?.stop();
      setInputMode('physical-sticks');
      setTrackingMode('color-assisted');
      setMicActive(false);
      micRef.current?.stop();
      setStatusMessage('Precision Mode: 2-colour marker tracking (MediaPipe disabled for minimal latency).');
    } else if (next === 'surface') {
      setInputMode('hands-only');
      setStatusMessage('Surface Mode: tap a mousepad/pad gently. Enable Mic + use headphones.');
      if (cameraStatus === 'active' && videoRef.current) {
        void visionRef.current?.initialize().then((ok) => {
          if (ok && videoRef.current) visionRef.current?.start(videoRef.current);
        });
      }
    } else {
      setInputMode('hands-only');
      setMicActive(false);
      micRef.current?.stop();
      if (cameraStatus === 'active' && videoRef.current) {
        void visionRef.current?.initialize().then((ok) => {
          if (ok && videoRef.current) visionRef.current?.start(videoRef.current);
        });
      }
    }
  };

  const handleExportInspectorJson = () => {
    const json = inspectorRef.current.exportJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `airdrums-strike-inspector-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSampleMarker = (id: 'left' | 'right') => {
    const vid = videoRef.current;
    const worker = stickWorkerRef.current;
    if (!vid || !worker || vid.readyState < 2) return;
    createImageBitmap(vid)
      .then((bm) => {
        worker.postMessage(
          {
            type: 'calibrate',
            bitmap: bm,
            id,
            roiCenter: { x: 0.5, y: 0.5 },
            targetWidth: 256,
            targetHeight: 144,
            otherProfile: id === 'left' ? markerProfiles.right : markerProfiles.left,
          },
          [bm],
        );
      })
      .catch(() => undefined);
  };

  const handleApplyPreset = (id: DrumLayoutPresetId) => {
    setPresetId(id);
    const base = createDrumLayoutPreset(id);
    setPads(leftHanded ? mirrorDrumLayout(base) : base);
  };

  const handleToggleRecording = () => {
    if (recording) {
      const dur = recordingStartMsRef.current
        ? Math.round(performance.now() - recordingStartMsRef.current)
        : 0;
      const rec: AirDrumsReplayRecord = {
        id: `ad-rep-${Date.now().toString(36)}`,
        createdAt: new Date().toISOString(),
        label: `Session (${recordedEventsRef.current.length} hits)`,
        exerciseId: tab === 'learn' ? activeGhostEx.id : null,
        bpm,
        durationMs: dur,
        events: [...recordedEventsRef.current],
        trackingInterruptions: trackingInterruptsRef.current,
      };
      saveReplay(rec);
      setReplays(loadReplays());
      recordingStartMsRef.current = null;
      recordedEventsRef.current = [];
      setRecording(false);
      setStatusMessage(`Saved event replay (${rec.events.length} hits — no video stored).`);
    } else {
      recordingStartMsRef.current = performance.now();
      recordedEventsRef.current = [];
      trackingInterruptsRef.current = 0;
      setRecording(true);
    }
  };

  const handlePlayReplay = (rec: AirDrumsReplayRecord) => {
    for (const tid of replayTimeoutsRef.current) window.clearTimeout(tid);
    replayTimeoutsRef.current = [];
    setStatusMessage(`Replaying ${rec.events.length} recorded hits…`);
    for (const ev of rec.events) {
      const tid = window.setTimeout(() => {
        dispatchStrikeRef.current(
          ev.padId,
          ev.pieceId,
          ev.articulation,
          ev.velocity,
          ev.stickId,
          ev.impactPoint,
          ev.localX,
          ev.localRadius,
          true,
        );
      }, ev.relativeMs);
      replayTimeoutsRef.current.push(tid);
    }
  };

  const cameraActive = cameraStatus === 'active';
  const latestReplayStats = replays[0]
    ? computeReplayAnalytics(replays[0].events, replays[0].trackingInterruptions)
    : null;

  return (
    <div
      ref={rootRef}
      data-testid="airdrums-workspace"
      className="relative flex h-full w-full flex-col overflow-hidden bg-[#0D0E12] text-[#F3F0E9]"
    >
      {/* Top Bar */}
      <header className="z-20 flex flex-wrap items-center justify-between gap-2 border-b border-[rgba(243,240,233,0.09)] bg-[#111318]/90 px-3 py-2 backdrop-blur-md sm:px-5">
        <div className="flex items-center gap-2.5">
          <Link
            to="/play"
            aria-label="Back to Instrument Explorer"
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[rgba(243,240,233,0.1)] bg-[#17191F] text-[#9599A5] hover:text-[#F3F0E9]"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <p className="text-[9.5px] font-semibold tracking-[0.16em] text-[#DDB77A] uppercase">
              AirStrings · Spatial Percussion
            </p>
            <h1 className="font-display text-2xl leading-none text-[#F3F0E9]">AirDrums</h1>
          </div>
        </div>

        {/* Center Tabs */}
        <nav className="flex rounded-xl border border-[rgba(243,240,233,0.1)] bg-[#17191F] p-0.5 text-[11px]">
          {(['play', 'learn', 'calibrate', 'customize'] as WorkspaceTab[]).map((t) => (
            <button
              key={t}
              type="button"
              data-testid={`airdrums-tab-${t}`}
              onClick={() => {
                setTab(t);
                if (t === 'calibrate') setShowOnboarding(false);
              }}
              className={`rounded-lg px-2.5 py-1 font-medium capitalize transition ${
                tab === t
                  ? 'bg-[#DDB77A]/20 text-[#DDB77A]'
                  : 'text-[#9599A5] hover:text-[#F3F0E9]'
              }`}
            >
              {t}
            </button>
          ))}
        </nav>

        {/* Right Status & Actions */}
        <div className="flex items-center gap-1.5 text-[11px]">
          <div className="hidden rounded-xl border border-[rgba(243,240,233,0.1)] bg-[#17191F] p-0.5 text-[10px] md:flex">
            {(['air', 'surface', 'precision'] as AirDrumsExperienceMode[]).map((m) => (
              <button
                key={m}
                type="button"
                data-testid={`airdrums-mode-${m}`}
                onClick={() => handleSwitchExperienceMode(m)}
                className={`rounded-lg px-2 py-1 font-medium capitalize transition ${
                  experienceMode === m
                    ? 'bg-[#72D9C2]/20 text-[#72D9C2]'
                    : 'text-[#9599A5] hover:text-[#F3F0E9]'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          {experienceMode === 'surface' && (
            <button
              type="button"
              data-testid="airdrums-mic-toggle"
              onClick={() => void handleToggleMic()}
              className={`inline-flex items-center gap-1 rounded-xl border px-2 py-1.5 font-medium ${
                micActive
                  ? 'border-[#72D9C2]/50 bg-[#72D9C2]/15 text-[#72D9C2]'
                  : 'border-[#E9A36B]/45 bg-[#E9A36B]/12 text-[#f2cfa8]'
              }`}
              title="Enable local microphone onset detection for Surface Mode (headphones recommended)"
            >
              {micActive ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{micActive ? 'Mic On' : 'Mic Off'}</span>
            </button>
          )}

          <button
            type="button"
            data-testid="airdrums-inspector-btn"
            onClick={() => setShowInspector((v) => !v)}
            aria-label="Toggle strike inspector"
            title="Open Strike Inspector & Benchmark Protocol"
            className={`rounded-xl border p-2 ${
              showInspector
                ? 'border-[#A995EF]/50 bg-[#A995EF]/15 text-[#A995EF]'
                : 'border-[rgba(243,240,233,0.1)] bg-[#17191F] text-[#9599A5]'
            }`}
          >
            <Bug className="h-3.5 w-3.5" />
          </button>
          <span
            className="hidden items-center gap-1.5 rounded-full border border-[rgba(243,240,233,0.1)] bg-[#17191F] px-2.5 py-1 font-mono text-[10px] lg:flex"
            title="Left & Right stick tracking confidence"
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{
                backgroundColor:
                  diag.leftConfidence > 0.3 ? markerProfiles.left.hexPreview : '#4d515c',
              }}
            />
            L
            <span
              className="ml-1 h-2 w-2 rounded-full"
              style={{
                backgroundColor:
                  diag.rightConfidence > 0.3 ? markerProfiles.right.hexPreview : '#4d515c',
              }}
            />
            R
          </span>

          <button
            type="button"
            data-testid="airdrums-cam-toggle"
            onClick={() =>
              cameraActive ? cameraRef.current?.stop() : void handleStartCamera()
            }
            className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 font-medium ${
              cameraActive
                ? 'border-[#E47878]/45 bg-[#E47878]/12 text-[#f3b6b6]'
                : 'border-[#DDB77A]/45 bg-[#DDB77A]/14 text-[#DDB77A]'
            }`}
          >
            {cameraActive ? <CameraOff className="h-3.5 w-3.5" /> : <Camera className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{cameraActive ? 'Stop Cam' : 'Start Cam'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowDiagnostics((v) => !v)}
            aria-label="Toggle diagnostics"
            className={`rounded-xl border p-2 ${
              showDiagnostics
                ? 'border-[#72D9C2]/50 bg-[#72D9C2]/15 text-[#72D9C2]'
                : 'border-[rgba(243,240,233,0.1)] bg-[#17191F] text-[#9599A5]'
            }`}
          >
            <Activity className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            data-testid="airdrums-settings-btn"
            onClick={() => setShowSettings((v) => !v)}
            aria-label="Toggle settings"
            className={`rounded-xl border p-2 ${
              showSettings
                ? 'border-[#DDB77A]/50 bg-[#DDB77A]/15 text-[#DDB77A]'
                : 'border-[rgba(243,240,233,0.1)] bg-[#17191F] text-[#9599A5]'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              if (!document.fullscreenElement) void rootRef.current?.requestFullscreen?.().catch(() => undefined);
              else void document.exitFullscreen?.().catch(() => undefined);
            }}
            aria-label="Toggle fullscreen"
            className="hidden rounded-xl border border-[rgba(243,240,233,0.1)] bg-[#17191F] p-2 text-[#9599A5] sm:inline-flex"
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </header>

      {/* Main Spatial Stage */}
      <div className="relative flex-1 overflow-hidden">
        {/* Mirrored Webcam Feed (100% opaque during calibration and by default) */}
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
          style={{
            transform: 'scaleX(-1)',
            opacity: cameraActive ? (tab === 'calibrate' ? 1 : cameraOpacity) : 0,
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(221,183,122,0.06)_0%,rgba(13,14,18,0.82)_75%)]"
          style={{
            opacity: cameraActive
              ? tab === 'calibrate'
                ? 0
                : theme === 'focus'
                  ? 0.92
                  : 0
              : 0.95,
          }}
        />

        {/* High-FPS Virtual Drum Kit & Stick Overlay */}
        <AirDrumsCanvas
          renderStateRef={renderStateRef}
          kitOpacity={kitOpacity}
          theme={theme}
          showStrikeLines={tab === 'calibrate' || presetId === 'beginner' || presetId === 'starter'}
          showDebugOverlay={showDebugOverlay}
          recoveryZoneScale={recoveryZoneScale}
          showHeatmap={showHeatmap}
          customizeMode={tab === 'customize'}
          selectedPadId={selectedPadId}
          leftColorHex={markerProfiles.left.hexPreview}
          rightColorHex={markerProfiles.right.hexPreview}
          onRenderTick={(nowMs) => latencyRef.current.recordRenderTick(nowMs)}
          calibrationRing={
            tab === 'calibrate' && inputMode === 'physical-sticks'
              ? { x: 0.5, y: 0.5, radiusNorm: 0.09, color: '#DDB77A' }
              : null
          }
          onSelectPad={setSelectedPadId}
          onMovePad={(padId, center) => {
            setPads((prev) =>
              prev.map((p) => (p.id === padId ? refreshPadGeometry({ ...p, center }) : p)),
            );
          }}
          onPadPointerHit={(pad, localX, localRadius) => {
            const art =
              pad.pieceId === 'snare' && localRadius > 0.84
                ? 'rimshot'
                : pad.pieceId === 'crash' || pad.pieceId === 'ride'
                  ? localRadius < 0.34
                    ? 'bell'
                    : localRadius > 0.78
                      ? 'edge'
                      : 'bow'
                  : pad.pieceId === 'hihat-closed' || pad.pieceId === 'hihat-open'
                    ? hiHatOpen
                      ? 'open'
                      : 'closed'
                    : localRadius > 0.65
                      ? 'edge'
                      : 'center';
            dispatchStrike(
              pad.id,
              pad.pieceId,
              art,
              0.84,
              'pointer',
              pad.center,
              localX,
              localRadius,
            );
          }}
        />

        {/* Status / Warning Toast */}
        {(cameraError || statusMessage || diag.recommendation) && (
          <div className="pointer-events-none absolute top-3 left-1/2 z-20 w-[min(92vw,34rem)] -translate-x-1/2 rounded-xl border border-[#E9A36B]/35 bg-[#15171D]/92 px-3.5 py-2 text-center text-xs text-[#f2cfa8] shadow-xl backdrop-blur-md">
            {cameraError || statusMessage || diag.recommendation}
          </div>
        )}

        {/* Initial Onboarding Overlay */}
        {showOnboarding && !cameraActive && tab === 'play' && (
          <div
            data-testid="airdrums-onboarding"
            className="pointer-events-auto absolute top-[28%] left-1/2 z-30 w-[min(92vw,29rem)] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-[rgba(243,240,233,0.14)] bg-[#15171D]/94 p-5 text-center shadow-2xl backdrop-blur-xl"
          >
            <p className="text-[10.5px] font-semibold tracking-[0.16em] text-[#DDB77A] uppercase">
              Spatial Percussion Studio
            </p>
            <h2 className="mt-1 font-display text-3xl text-[#F3F0E9]">Play drums in the air.</h2>
            <p className="mt-1.5 text-xs leading-relaxed text-[#9599A5]">
              Your two index fingertips act as drumsticks over the full-opacity mirrored camera feed — or switch to coloured tape sticks, Keyboard, or Mouse/Touch. All frames stay strictly local on your device.
            </p>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => void handleStartCamera()}
                className="rounded-xl bg-[#DDB77A] px-3 py-2 text-xs font-semibold text-[#0D0E12]"
              >
                Start Camera
              </button>
              <button
                type="button"
                data-testid="onboard-calibrate"
                onClick={() => {
                  setShowOnboarding(false);
                  setTab('calibrate');
                }}
                className="rounded-xl border border-[#DDB77A]/40 bg-[#DDB77A]/12 px-3 py-2 text-xs font-semibold text-[#DDB77A]"
              >
                Calibrate Sticks
              </button>
              <button
                type="button"
                onClick={() => {
                  handleSwitchInputMode('physical-sticks');
                  void handleStartCamera();
                }}
                className="rounded-xl border border-[rgba(243,240,233,0.14)] bg-[#20232B] px-3 py-2 text-xs text-[#F3F0E9]"
              >
                Use Tape Sticks
              </button>
              <button
                type="button"
                data-testid="onboard-keyboard"
                onClick={() => {
                  setShowOnboarding(false);
                  handleSwitchInputMode('keyboard');
                }}
                className="rounded-xl border border-[rgba(243,240,233,0.14)] bg-[#20232B] px-3 py-2 text-xs text-[#F3F0E9]"
              >
                Continue with Keyboard
              </button>
            </div>
            <button
              type="button"
              onClick={() => setShowInstructions((v) => !v)}
              className="mt-3 text-[11px] text-[#72D9C2] hover:underline"
            >
              {showInstructions ? 'Hide tracking instructions' : 'Open tracking instructions'}
            </button>
            {showInstructions && (
              <p className="mt-2 rounded-lg bg-[#0D0E12]/70 p-2.5 text-left text-[10.5px] leading-relaxed text-[#9599A5]">
                • Wrap a small matte band of distinct colour near each stick tip (avoid matching your shirt/background).<br />
                • Sit about arm&apos;s length back with even front lighting.<br />
                • Use gentle downward strokes in the air — never strike your screen or laptop.<br />
                • Use <strong>Space</strong> for Kick and hold <strong>Shift</strong> for open Hi-Hat.
              </p>
            )}
          </div>
        )}

        {/* Ghost Drummer Learning Panel */}
        {tab === 'learn' && (
          <div
            data-testid="ghost-drummer-panel"
            className="pointer-events-auto absolute top-4 left-4 z-20 w-[min(92vw,21rem)] rounded-2xl border border-[#DDB77A]/35 bg-[#15171D]/92 p-4 shadow-xl backdrop-blur-md"
          >
            <p className="text-[10px] font-semibold tracking-[0.14em] text-[#DDB77A] uppercase">
              Ghost Drummer · Learn
            </p>
            <select
              value={ghostExIdx}
              onChange={(e) => {
                const idx = Number(e.target.value);
                setGhostExIdx(idx);
                setBpm(GHOST_EXERCISES[idx]?.bpm ?? 84);
                setGhostRunning(false);
              }}
              className="mt-2 w-full rounded-lg border border-[rgba(243,240,233,0.12)] bg-[#0D0E12] px-2.5 py-1.5 text-xs text-[#F3F0E9]"
            >
              {GHOST_EXERCISES.map((ex, i) => (
                <option key={ex.id} value={i}>
                  {ex.title} ({ex.bpm} BPM)
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-[11px] text-[#9599A5]">{activeGhostEx.description}</p>
            <label className="mt-2.5 flex items-center justify-between gap-2 text-[10.5px] text-[#9599A5]">
              <span>Tempo: {bpm} BPM</span>
              <input
                type="range"
                min={40}
                max={160}
                step={2}
                value={bpm}
                onChange={(e) => setBpm(Number(e.target.value))}
                className="studio-slider w-28"
              />
            </label>
            <div className="mt-2.5 flex gap-1 text-[10.5px]">
              {(['demo', 'follow-along', 'wait'] as GhostModeKind[]).map((gm) => (
                <button
                  key={gm}
                  type="button"
                  onClick={() => setGhostMode(gm)}
                  className={`flex-1 rounded-lg border py-1 capitalize ${
                    ghostMode === gm
                      ? 'border-[#DDB77A]/55 bg-[#DDB77A]/16 text-[#DDB77A]'
                      : 'border-[rgba(243,240,233,0.1)] bg-[#0D0E12] text-[#9599A5]'
                  }`}
                >
                  {gm}
                </button>
              ))}
            </div>
            <div className="mt-3 flex items-center justify-between">
              <button
                type="button"
                data-testid="ghost-start-btn"
                onClick={() => setGhostRunning((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#DDB77A] px-3 py-1.5 text-xs font-semibold text-[#0D0E12]"
              >
                {ghostRunning ? <Square className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                {ghostRunning ? 'Stop Guide' : 'Start Guide'}
              </button>
              <span className="font-mono text-[10.5px] text-[#72D9C2]">
                {ghostSummary.correct} hits · {ghostSummary.extra} extra
              </span>
            </div>
          </div>
        )}

        {/* Customize Layout Panel */}
        {tab === 'customize' && (
          <div
            data-testid="airdrums-customize-panel"
            className="pointer-events-auto absolute top-4 left-4 z-20 w-[min(92vw,20rem)] space-y-3 rounded-2xl border border-[#72D9C2]/35 bg-[#15171D]/92 p-4 text-xs shadow-xl backdrop-blur-md"
          >
            <p className="text-[10px] font-semibold tracking-[0.14em] text-[#72D9C2] uppercase">
              Customize Layout
            </p>
            <p className="text-[11px] text-[#9599A5]">
              Drag pads directly on stage, toggle left-handed mirror, or use Place by Striking.
            </p>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                aria-pressed={leftHanded}
                onClick={() => {
                  setLeftHanded((v) => !v);
                  setPads((p) => mirrorDrumLayout(p));
                }}
                className={`rounded-lg border px-2.5 py-1 text-[11px] ${
                  leftHanded
                    ? 'border-[#72D9C2]/50 bg-[#72D9C2]/15 text-[#72D9C2]'
                    : 'border-[rgba(243,240,233,0.14)] bg-[#20232B] text-[#F3F0E9]'
                }`}
              >
                {leftHanded ? 'Left-Handed ✓' : 'Mirror L/R'}
              </button>
              <button
                type="button"
                onClick={() => {
                  saveCustomDrumLayout(pads);
                  setStatusMessage('Custom drum layout saved locally.');
                }}
                className="rounded-lg bg-[#72D9C2] px-2.5 py-1 text-[11px] font-semibold text-[#0D0E12]"
              >
                Save Layout
              </button>
              <button
                type="button"
                onClick={() => handleApplyPreset('acoustic')}
                className="rounded-lg border border-[rgba(243,240,233,0.14)] bg-[#20232B] px-2 py-1 text-[11px]"
              >
                <RotateCcw className="h-3 w-3" />
              </button>
            </div>
            {selectedPadId && (
              <button
                type="button"
                onClick={() => {
                  placeAggRef.current.reset();
                  setPlacingPadId(selectedPadId);
                  setStatusMessage('Perform 3 comfortable air strikes to place the selected drum.');
                }}
                className="w-full rounded-lg border border-[#DDB77A]/45 bg-[#DDB77A]/14 py-1.5 font-semibold text-[#DDB77A]"
              >
                Place Selected by Striking (3 hits)
              </button>
            )}
            {layoutWarnings.map((w, i) => (
              <p key={i} className="rounded bg-[#E9A36B]/15 px-2 py-1 text-[10.5px] text-[#f2cfa8]">
                {w}
              </p>
            ))}
          </div>
        )}

        {/* 7-Step Calibration Wizard */}
        <CalibrationWizard
          open={tab === 'calibrate'}
          cameraActive={cameraActive}
          leftProfile={markerProfiles.left}
          rightProfile={markerProfiles.right}
          lastLeftReport={lastLeftReport}
          lastRightReport={lastRightReport}
          testStrikeCount={calTestStrikes}
          onStartCamera={() => void handleStartCamera()}
          onSampleMarker={handleSampleMarker}
          onFinish={() => {
            const info = cameraRef.current?.getInfo();
            saveCalibration({
              schemaVersion: CALIBRATION_SCHEMA_VERSION,
              cameraWidth: info?.width ?? 1280,
              cameraHeight: info?.height ?? 720,
              facingMode: info?.facingMode ?? 'user',
              minVelocity: 0.42,
              strongVelocity: 2.6,
              typicalStrokeDistance: 0.14,
              reboundClearance: 0.045,
              noiseLevel: 0.01,
              restingLeft: null,
              restingRight: null,
              reachBounds: null,
              calibratedAt: new Date().toISOString(),
            });
            setTab('play');
            setStatusMessage('Calibration saved locally.');
          }}
          onResetCalibration={() => {
            resetCalibration();
            setCalTestStrikes(0);
            setStatusMessage('Calibration reset to defaults.');
          }}
          onSkip={() => setTab('play')}
          onClose={() => setTab('play')}
        />

        {/* Developer Strike Inspector & Benchmark Protocol */}
        <StrikeInspectorPanel
          open={showInspector}
          latency={latencySnap}
          recentEntries={inspectorEntries}
          rejectionCounts={rejectionCounts}
          lastRejection={lastRejection}
          lastAcceptedDrum={lastAcceptedDrum}
          onExportJson={handleExportInspectorJson}
          onClear={() => {
            inspectorRef.current.clear();
            latencyRef.current.reset();
            setInspectorEntries([]);
            setRejectionCounts({});
            setLastRejection(null);
            setLastAcceptedDrum(null);
          }}
          onClose={() => setShowInspector(false)}
        />

        {/* Diagnostics HUD */}
        {showDiagnostics && (
          <div
            data-testid="airdrums-diagnostics"
            className={`pointer-events-none absolute top-4 z-20 w-60 space-y-1 rounded-2xl border border-[#72D9C2]/30 bg-[#0D0E12]/90 p-3 font-mono text-[10.5px] text-[#F3F0E9] backdrop-blur-md transition-[right] ${
              showSettings ? 'right-[20.5rem]' : 'right-4'
            }`}
          >
            <p className="font-semibold text-[#72D9C2]">TRACKING DIAGNOSTICS</p>
            <p>Status: {diag.status}</p>
            <p>Mode: {diag.trackingMode}</p>
            <p>Worker: {diag.workerActive ? 'active' : 'unavailable'}</p>
            <p>
              Analysis: {diag.analysisWidth}×{diag.analysisHeight} ({diag.segmentationMs.toFixed(1)} ms)
            </p>
            <p>Filter: {diag.filteringMs.toFixed(2)} ms · Strike: {diag.strikeMs.toFixed(2)} ms</p>
            <p>Dispatch: {diag.dispatchMs.toFixed(2)} ms · Drop: {diag.droppedFrames}</p>
            <p>
              L: {(diag.leftConfidence * 100).toFixed(0)}% ({diag.leftMeasured ? 'MEAS' : 'VIRT'})
            </p>
            <p>
              R: {(diag.rightConfidence * 100).toFixed(0)}% ({diag.rightMeasured ? 'MEAS' : 'VIRT'})
            </p>
            <p className="text-[9.5px] text-[#9599A5]">
              Note: JS timings exclude physical camera exposure &amp; OS audio latency.
            </p>
          </div>
        )}

        {/* Contextual Right Settings Drawer (hidden by default) */}
        {showSettings && (
          <aside className="studio-scroll absolute inset-y-0 right-0 z-30 w-76 space-y-4 overflow-y-auto border-l border-[rgba(243,240,233,0.1)] bg-[#13151B]/96 p-4 text-xs backdrop-blur-xl">
            <h2 className="font-display text-2xl text-[#F3F0E9]">AirDrums Settings</h2>

            <label className="block space-y-1 text-[#9599A5]">
              <span>Input Mode</span>
              <select
                value={inputMode}
                onChange={(e) => handleSwitchInputMode(e.target.value as AirDrumsInputMode)}
                className="w-full rounded-lg border border-[rgba(243,240,233,0.12)] bg-[#0D0E12] px-2.5 py-1.5 text-[#F3F0E9]"
              >
                <option value="physical-sticks">Physical Sticks (Webcam)</option>
                <option value="hands-only">Hands Only (MediaPipe)</option>
                <option value="keyboard">Keyboard</option>
                <option value="pointer">Mouse / Touch</option>
              </select>
            </label>

            {inputMode === 'physical-sticks' && (
              <label className="block space-y-1 text-[#9599A5]">
                <span>Stick Tracker</span>
                <select
                  value={trackingMode}
                  onChange={(e) => handleSwitchTrackingMode(e.target.value as StickTrackingMode)}
                  className="w-full rounded-lg border border-[rgba(243,240,233,0.12)] bg-[#0D0E12] px-2.5 py-1.5 text-[#F3F0E9]"
                >
                  <option value="color-assisted">Colour-Assisted Tape (Recommended)</option>
                  <option value="markerless">Markerless Sticks (Experimental)</option>
                  <option value="virtual-extension">Virtual Stick Extension (Estimated)</option>
                </select>
              </label>
            )}

            <label className="block space-y-1 text-[#9599A5]">
              <span>Performance Preset</span>
              <select
                value={perfPreset}
                onChange={(e) => setPerfPreset(e.target.value as PerformancePreset)}
                className="w-full rounded-lg border border-[rgba(243,240,233,0.12)] bg-[#0D0E12] px-2.5 py-1.5 text-[#F3F0E9]"
              >
                <option value="compatibility">Compatibility (192×108)</option>
                <option value="balanced">Balanced (256×144)</option>
                <option value="high-performance">High Performance (320×180)</option>
                <option value="hd-640x360">Precision HD (640×360)</option>
                <option value="hd-640x480">Precision VGA (640×480)</option>
              </select>
            </label>

            <label className="block space-y-1 text-[#9599A5]">
              <span>Impact Filter (Strike Channel)</span>
              <select
                value={impactFilter}
                onChange={(e) => setImpactFilter(e.target.value as ImpactFilterKind)}
                className="w-full rounded-lg border border-[rgba(243,240,233,0.12)] bg-[#0D0E12] px-2.5 py-1.5 text-[#F3F0E9]"
              >
                <option value="alpha-beta">Alpha-Beta (Default Low-Lag)</option>
                <option value="raw">Raw Observation (Zero Filter Lag)</option>
                <option value="one-euro">One Euro (Adaptive High Cutoff)</option>
                <option value="kalman">Kalman Constant-Velocity</option>
              </select>
            </label>

            <label className="block space-y-1 text-[#9599A5]">
              <span>Strike Depth Offset: {strikeDepthOffset.toFixed(3)}</span>
              <input
                type="range"
                min={-0.06}
                max={0.06}
                step={0.005}
                value={strikeDepthOffset}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setStrikeDepthOffset(val);
                  setPads((prev) =>
                    prev.map((p) => refreshPadGeometry({ ...p, strikeDepthOffset: val })),
                  );
                }}
                className="studio-slider w-full"
              />
            </label>

            <label className="block space-y-1 text-[#9599A5]">
              <span>Recovery Zone Scale: {recoveryZoneScale.toFixed(2)}×</span>
              <input
                type="range"
                min={0.5}
                max={1.8}
                step={0.05}
                value={recoveryZoneScale}
                onChange={(e) => setRecoveryZoneScale(Number(e.target.value))}
                className="studio-slider w-full"
              />
            </label>

            {experienceMode === 'surface' && (
              <label className="block space-y-1 text-[#9599A5]">
                <span>Mic Offset: {micOffsetMs} ms</span>
                <input
                  type="range"
                  min={-40}
                  max={80}
                  step={2}
                  value={micOffsetMs}
                  onChange={(e) => setMicOffsetMs(Number(e.target.value))}
                  className="studio-slider w-full"
                />
              </label>
            )}

            <label className="block space-y-1 text-[#9599A5]">
              <span>Visual Theme</span>
              <select
                value={theme}
                onChange={(e) => setTheme(e.target.value as AirDrumsTheme)}
                className="w-full rounded-lg border border-[rgba(243,240,233,0.12)] bg-[#0D0E12] px-2.5 py-1.5 text-[#F3F0E9]"
              >
                <option value="studio">Studio (Acoustic)</option>
                <option value="neon">Neon Stage</option>
                <option value="minimal">Minimal</option>
                <option value="focus">Focus (Dim Camera)</option>
              </select>
            </label>

            <label className="block space-y-1 text-[#9599A5]">
              <span>Velocity Curve</span>
              <select
                value={velocityCurve}
                onChange={(e) => setVelocityCurve(e.target.value as VelocityCurveId)}
                className="w-full rounded-lg border border-[rgba(243,240,233,0.12)] bg-[#0D0E12] px-2.5 py-1.5 text-[#F3F0E9]"
              >
                <option value="soft">Soft</option>
                <option value="linear">Linear</option>
                <option value="expressive">Expressive</option>
                <option value="strong">Strong</option>
              </select>
            </label>

            <label className="block space-y-1 text-[#9599A5]">
              <span>Kit Scale</span>
              <input
                type="range"
                min={0.75}
                max={1.25}
                step={0.05}
                defaultValue={1}
                onChange={(e) =>
                  setPads(scaleAndShiftDrumLayout(createDrumLayoutPreset(presetId), Number(e.target.value), 0))
                }
                className="studio-slider w-full"
              />
            </label>

            <div className="space-y-2 border-t border-[rgba(243,240,233,0.08)] pt-3">
              <label className="flex items-center justify-between text-[#9599A5]">
                <span>Debug Hitboxes &amp; Channels</span>
                <input
                  type="checkbox"
                  checked={showDebugOverlay}
                  onChange={(e) => setShowDebugOverlay(e.target.checked)}
                />
              </label>
              <label className="flex items-center justify-between text-[#9599A5]">
                <span>Visual Prediction Vector</span>
                <input
                  type="checkbox"
                  checked={enablePrediction}
                  onChange={(e) => setEnablePrediction(e.target.checked)}
                />
              </label>
              <label className="flex items-center justify-between text-[#9599A5]">
                <span>Predictive Audio (Exp.)</span>
                <input
                  type="checkbox"
                  checked={enableSpeculativeAudio}
                  onChange={(e) => setEnableSpeculativeAudio(e.target.checked)}
                />
              </label>
              <label className="flex items-center justify-between text-[#9599A5]">
                <span>Show Hit Heatmap</span>
                <input
                  type="checkbox"
                  checked={showHeatmap}
                  onChange={(e) => setShowHeatmap(e.target.checked)}
                />
              </label>
              <label className="flex items-center justify-between text-[#9599A5]">
                <span>Auto Kick Accompaniment</span>
                <input
                  type="checkbox"
                  checked={autoKick}
                  onChange={(e) => setAutoKick(e.target.checked)}
                />
              </label>
              <label className="flex items-center justify-between text-[#9599A5]">
                <span>Hi-Hat Open Pedal</span>
                <input
                  type="checkbox"
                  checked={hiHatOpen}
                  onChange={(e) => setHiHatOpen(e.target.checked)}
                />
              </label>
            </div>

            {/* Event-Only Replay & Analytics */}
            <div className="space-y-2 border-t border-[rgba(243,240,233,0.08)] pt-3">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-[#F3F0E9]">Event Replays</h3>
                <button
                  type="button"
                  onClick={handleToggleRecording}
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-semibold ${
                    recording ? 'bg-[#E47878] text-[#0D0E12]' : 'bg-[#20232B] text-[#F3F0E9]'
                  }`}
                >
                  <CircleDot className="h-3 w-3" />
                  {recording ? 'Stop' : 'Rec'}
                </button>
              </div>
              {latestReplayStats && (
                <p className="font-mono text-[10px] text-[#72D9C2]">
                  Last: {latestReplayStats.totalHits} hits · L:{latestReplayStats.leftStickHits} R:
                  {latestReplayStats.rightStickHits}
                </p>
              )}
              {replays.slice(0, 3).map((rec) => (
                <div
                  key={rec.id}
                  className="flex items-center justify-between rounded-lg bg-[#0D0E12] px-2.5 py-1.5 text-[10.5px]"
                >
                  <span className="truncate">{rec.label}</span>
                  <button
                    type="button"
                    onClick={() => handlePlayReplay(rec)}
                    className="text-[#DDB77A] hover:underline"
                  >
                    Play
                  </button>
                </div>
              ))}
              {replays.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    deleteAllReplays();
                    setReplays([]);
                  }}
                  className="inline-flex items-center gap-1 text-[10.5px] text-[#E47878]"
                >
                  <Trash2 className="h-3 w-3" />
                  Delete Replays
                </button>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Bottom Control Bar */}
      <footer className="z-20 flex flex-wrap items-center justify-between gap-2 border-t border-[rgba(243,240,233,0.09)] bg-[#111318]/94 px-3 py-2 text-[11px] backdrop-blur-md sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Drum layout preset"
            data-testid="airdrums-preset-select"
            value={presetId}
            onChange={(e) => handleApplyPreset(e.target.value as DrumLayoutPresetId)}
            className="rounded-lg border border-[rgba(243,240,233,0.12)] bg-[#17191F] px-2 py-1 text-[#F3F0E9]"
          >
            <option value="starter">Starter (3 pads)</option>
            <option value="beginner">Beginner (4 pads)</option>
            <option value="compact">Compact</option>
            <option value="acoustic">Acoustic</option>
            <option value="rock">Rock</option>
            <option value="jazz">Jazz</option>
            <option value="electronic">Electronic</option>
          </select>

          <label className="hidden items-center gap-1.5 text-[#9599A5] sm:flex">
            <span>Kit</span>
            <input
              type="range"
              min={0.15}
              max={1}
              step={0.05}
              value={kitOpacity}
              onChange={(e) => setKitOpacity(Number(e.target.value))}
              className="studio-slider w-16"
            />
          </label>
          <label className="hidden items-center gap-1.5 text-[#9599A5] md:flex">
            <span>Cam</span>
            <input
              type="range"
              min={0.15}
              max={1}
              step={0.05}
              value={cameraOpacity}
              onChange={(e) => setCameraOpacity(Number(e.target.value))}
              className="studio-slider w-16"
            />
          </label>
          <label className="hidden items-center gap-1.5 text-[#9599A5] lg:flex">
            <span>Sens</span>
            <input
              type="range"
              min={0.5}
              max={1.8}
              step={0.05}
              value={sensitivity}
              onChange={(e) => setSensitivity(Number(e.target.value))}
              className="studio-slider w-16"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="airdrums-kick-pad"
            onPointerDown={() => {
              const kickPad = renderStateRef.current.pads.find((p) => p.pieceId === 'kick');
              dispatchStrike(
                kickPad?.id ?? 'kick',
                'kick',
                'center',
                0.92,
                'pointer',
                kickPad?.center ?? { x: 0.5, y: 0.84 },
                0,
                0.1,
              );
            }}
            className="rounded-lg bg-[#DDB77A] px-3 py-1 font-semibold text-[#0D0E12]"
          >
            Kick (Space)
          </button>

          <button
            type="button"
            onClick={() => setMetronomeOn((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 ${
              metronomeOn
                ? 'border-[#72D9C2]/50 bg-[#72D9C2]/15 text-[#72D9C2]'
                : 'border-[rgba(243,240,233,0.1)] bg-[#17191F] text-[#9599A5]'
            }`}
          >
            <Timer className="h-3 w-3" />
            {bpm}
          </button>

          <button
            type="button"
            onClick={() => setMuted((v) => !v)}
            aria-label="Toggle mute"
            className="rounded-lg border border-[rgba(243,240,233,0.1)] bg-[#17191F] p-1.5 text-[#9599A5]"
          >
            {muted ? <VolumeX className="h-3.5 w-3.5 text-[#E9A36B]" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>
          <input
            type="range"
            aria-label="Master volume"
            min={0}
            max={1}
            step={0.01}
            value={muted ? 0 : volume}
            onChange={(e) => setVolume(Number(e.target.value))}
            className="studio-slider hidden w-16 sm:block"
          />

          <span className="hidden font-mono text-[10px] text-[#72D9C2] xl:inline">
            {lastHitLabel}
          </span>

          <button
            type="button"
            onClick={() => {
              for (const tid of replayTimeoutsRef.current) window.clearTimeout(tid);
              replayTimeoutsRef.current = [];
              audioRef.current?.silence();
              SharedAudioHost.panic();
            }}
            className="rounded-lg border border-[rgba(243,240,233,0.12)] bg-[#17191F] px-2 py-1 text-[#9599A5] hover:text-[#f3b6b6]"
          >
            Silence
          </button>
        </div>
      </footer>
    </div>
  );
}
