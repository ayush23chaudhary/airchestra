import {
  DEFAULT_VISION_THRESHOLDS,
  MODEL_ASSET_PATH,
  WASM_BASE_PATH,
} from '@/config/defaults';
import type {
  HandLandmark,
  HandTrackingFrame,
  VisionExecutionMode,
  VisionStatus,
  VisionThresholds,
} from '@/types';
import { RollingWindow } from '@/utils/math';

export interface VisionDiagnostics {
  status: VisionStatus;
  mode: VisionExecutionMode;
  cameraFps: number;
  inferenceFps: number;
  inferenceDurationMs: number;
  droppedFrames: number;
  error: string | null;
}

type FrameListener = (frame: HandTrackingFrame) => void;
type StatusListener = (status: VisionStatus, mode: VisionExecutionMode, error: string | null) => void;

type VideoWithRVFC = HTMLVideoElement & {
  requestVideoFrameCallback?: (callback: (now: number, metadata: VideoFrameCallbackMetadata) => void) => number;
  cancelVideoFrameCallback?: (handle: number) => void;
};

interface WorkerResultMessage {
  type: 'ready' | 'error' | 'result' | 'result-error';
  mode?: VisionExecutionMode;
  message?: string;
  frame?: HandTrackingFrame;
}

/**
 * Vision engine managing MediaPipe HandLandmarker with:
 * - Dedicated Web Worker execution (GPU -> CPU delegate fallback).
 * - Documented throttled main-thread fallback if workers are unavailable.
 * - Latest-frame processing (max 1 in-flight inference, stale frames dropped).
 * - requestVideoFrameCallback scheduling with rAF fallback.
 * - Proper ImageBitmap transfer and cleanup.
 */
export class VisionEngine {
  private worker: Worker | null = null;
  private mainLandmarker: {
    detectForVideo: (
      video: HTMLVideoElement,
      ts: number,
    ) => {
      landmarks?: HandLandmark[][];
      handednesses?: Array<Array<{ categoryName?: string; score?: number }>>;
    };
    close: () => void;
  } | null = null;

  private status: VisionStatus = 'idle';
  private mode: VisionExecutionMode = 'none';
  private error: string | null = null;
  private thresholds: VisionThresholds = { ...DEFAULT_VISION_THRESHOLDS };

  private video: VideoWithRVFC | null = null;
  private running = false;
  private inFlight = false;
  private pendingFrame: { bitmap: ImageBitmap; timestamp: number } | null = null;
  private rvfcHandle: number | null = null;
  private rafHandle: number | null = null;

  private lastVideoTime = -1;
  private lastSubmittedTimestamp = 0;
  private lastMainThreadDetectMs = 0;

  private readonly cameraFrameWindow = new RollingWindow(30);
  private readonly inferenceFrameWindow = new RollingWindow(30);
  private readonly inferenceDurationWindow = new RollingWindow(30);
  private lastCameraFrameAt: number | null = null;
  private lastInferenceAt: number | null = null;
  private droppedFrames = 0;

  private readonly frameListeners = new Set<FrameListener>();
  private readonly statusListeners = new Set<StatusListener>();
  private initPromise: Promise<boolean> | null = null;

  onFrame(listener: FrameListener): () => void {
    this.frameListeners.add(listener);
    return () => this.frameListeners.delete(listener);
  }

  onStatusChange(listener: StatusListener): () => void {
    this.statusListeners.add(listener);
    listener(this.status, this.mode, this.error);
    return () => this.statusListeners.delete(listener);
  }

  getDiagnostics(): VisionDiagnostics {
    const avgCamDt = this.cameraFrameWindow.average;
    const avgInfDt = this.inferenceFrameWindow.average;
    return {
      status: this.status,
      mode: this.mode,
      cameraFps: avgCamDt > 0 ? 1000 / avgCamDt : 0,
      inferenceFps: avgInfDt > 0 ? 1000 / avgInfDt : 0,
      inferenceDurationMs: this.inferenceDurationWindow.average,
      droppedFrames: this.droppedFrames,
      error: this.error,
    };
  }

  async initialize(): Promise<boolean> {
    if (this.mode !== 'none' && (this.worker || this.mainLandmarker)) {
      return true;
    }
    if (this.initPromise) {
      return this.initPromise;
    }

    this.setStatus('loading', 'none', null);
    this.initPromise = this.doInitialize().finally(() => {
      this.initPromise = null;
    });
    return this.initPromise;
  }

  private async doInitialize(): Promise<boolean> {
    // 1. Prefer dedicated Web Worker with createImageBitmap support.
    if (typeof Worker !== 'undefined' && typeof createImageBitmap === 'function') {
      const workerOk = await this.tryInitWorker();
      if (workerOk) return true;
    }

    // 2. Fallback to main-thread MediaPipe inference (throttled).
    return this.tryInitMainThread();
  }

  private tryInitWorker(): Promise<boolean> {
    return new Promise((resolve) => {
      let settled = false;
      try {
        const worker = new Worker(new URL('../../workers/vision.worker.ts', import.meta.url), {
          type: 'module',
        });

        const timeout = window.setTimeout(() => {
          if (!settled) {
            settled = true;
            worker.terminate();
            resolve(false);
          }
        }, 12_000);

        worker.onmessage = (event: MessageEvent<WorkerResultMessage>) => {
          const msg = event.data;
          if (msg.type === 'ready' && !settled) {
            settled = true;
            window.clearTimeout(timeout);
            this.worker = worker;
            this.setStatus('ready', msg.mode ?? 'worker-cpu', null);
            resolve(true);
            return;
          }
          if (msg.type === 'error' && !settled) {
            settled = true;
            window.clearTimeout(timeout);
            worker.terminate();
            resolve(false);
            return;
          }
          if (msg.type === 'result' && msg.frame) {
            this.inFlight = false;
            this.recordInferenceTiming(msg.frame.inferenceMs);
            this.setStatus(msg.frame.detected ? 'tracking' : 'no-hand', this.mode, null);
            for (const listener of this.frameListeners) {
              listener(msg.frame);
            }
            this.flushPendingFrame();
            return;
          }
          if (msg.type === 'result-error') {
            this.inFlight = false;
            this.flushPendingFrame();
          }
        };

        worker.onerror = () => {
          if (!settled) {
            settled = true;
            window.clearTimeout(timeout);
            worker.terminate();
            resolve(false);
          } else {
            this.inFlight = false;
          }
        };

        worker.postMessage({
          type: 'init',
          wasmBasePath: WASM_BASE_PATH,
          modelAssetPath: MODEL_ASSET_PATH,
          thresholds: this.thresholds,
        });
      } catch {
        resolve(false);
      }
    });
  }

  private async tryInitMainThread(): Promise<boolean> {
    try {
      const mp = await import('@mediapipe/tasks-vision');
      const vision = await mp.FilesetResolver.forVisionTasks(WASM_BASE_PATH);
      let delegate: 'GPU' | 'CPU' = 'GPU';
      try {
        this.mainLandmarker = await mp.HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: MODEL_ASSET_PATH,
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numHands: 2,
          minHandDetectionConfidence: this.thresholds.minHandDetectionConfidence,
          minHandPresenceConfidence: this.thresholds.minHandPresenceConfidence,
          minTrackingConfidence: this.thresholds.minTrackingConfidence,
        });
      } catch {
        delegate = 'CPU';
        this.mainLandmarker = await mp.HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: MODEL_ASSET_PATH,
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          numHands: 2,
          minHandDetectionConfidence: this.thresholds.minHandDetectionConfidence,
          minHandPresenceConfidence: this.thresholds.minHandPresenceConfidence,
          minTrackingConfidence: this.thresholds.minTrackingConfidence,
        });
      }
      this.setStatus('ready', delegate === 'GPU' ? 'main-gpu' : 'main-cpu', null);
      return true;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to initialize hand tracking engine.';
      this.setStatus('error', 'none', message);
      return false;
    }
  }

  start(video: HTMLVideoElement): void {
    this.video = video as VideoWithRVFC;
    if (this.running) return;
    this.running = true;
    this.lastVideoTime = -1;
    this.droppedFrames = 0;
    this.cameraFrameWindow.reset();
    this.inferenceFrameWindow.reset();
    this.inferenceDurationWindow.reset();
    this.lastCameraFrameAt = null;
    this.lastInferenceAt = null;
    this.scheduleNextFrame();
  }

  private flushPendingFrame(): void {
    if (!this.running || !this.worker || this.inFlight || !this.pendingFrame) return;
    const next = this.pendingFrame;
    this.pendingFrame = null;
    this.inFlight = true;
    this.lastSubmittedTimestamp = next.timestamp;
    this.worker.postMessage({ type: 'detect', bitmap: next.bitmap, timestamp: next.timestamp }, [
      next.bitmap,
    ]);
  }

  stop(): void {
    this.running = false;
    this.inFlight = false;
    if (this.pendingFrame) {
      this.pendingFrame.bitmap.close();
      this.pendingFrame = null;
    }
    if (this.video && this.rvfcHandle !== null && this.video.cancelVideoFrameCallback) {
      this.video.cancelVideoFrameCallback(this.rvfcHandle);
      this.rvfcHandle = null;
    }
    if (this.rafHandle !== null) {
      cancelAnimationFrame(this.rafHandle);
      this.rafHandle = null;
    }
    if (this.mode !== 'none' && this.status !== 'error') {
      this.setStatus('ready', this.mode, null);
    }
  }

  private scheduleNextFrame(): void {
    if (!this.running || !this.video) return;

    if (typeof this.video.requestVideoFrameCallback === 'function') {
      this.rvfcHandle = this.video.requestVideoFrameCallback((now) => {
        this.rvfcHandle = null;
        this.onVideoFrame(now);
        this.scheduleNextFrame();
      });
    } else {
      this.rafHandle = requestAnimationFrame((now) => {
        this.rafHandle = null;
        this.onVideoFrame(now);
        this.scheduleNextFrame();
      });
    }
  }

  private onVideoFrame(now: number): void {
    const video = this.video;
    if (!this.running || !video || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
      return;
    }

    // Avoid processing duplicate video frames.
    if (video.currentTime === this.lastVideoTime) {
      return;
    }
    this.lastVideoTime = video.currentTime;

    if (this.lastCameraFrameAt !== null) {
      const dt = now - this.lastCameraFrameAt;
      if (dt > 0 && dt < 1000) this.cameraFrameWindow.push(dt);
    }
    this.lastCameraFrameAt = now;

    // Monotonic timestamp for MediaPipe VIDEO mode.
    const timestamp = now > this.lastSubmittedTimestamp ? now : this.lastSubmittedTimestamp + 0.01;

    // Worker path with 1 active in-flight + 1 replaceable pending latest frame.
    if (this.worker) {
      if (this.inFlight) {
        this.droppedFrames += 1;
        createImageBitmap(video)
          .then((bitmap) => {
            if (!this.running || !this.worker) {
              bitmap.close();
              return;
            }
            if (this.pendingFrame) {
              this.pendingFrame.bitmap.close();
            }
            const ts =
              timestamp > this.lastSubmittedTimestamp
                ? timestamp
                : this.lastSubmittedTimestamp + 0.01;
            this.pendingFrame = { bitmap, timestamp: ts };
            if (!this.inFlight) this.flushPendingFrame();
          })
          .catch(() => undefined);
        return;
      }
      this.inFlight = true;
      this.lastSubmittedTimestamp = timestamp;
      createImageBitmap(video)
        .then((bitmap) => {
          if (!this.running || !this.worker) {
            bitmap.close();
            this.inFlight = false;
            return;
          }
          this.worker.postMessage({ type: 'detect', bitmap, timestamp }, [bitmap]);
        })
        .catch(() => {
          this.inFlight = false;
          this.flushPendingFrame();
        });
      return;
    }

    // Main-thread fallback (throttled to ~25 Hz max to protect UI & rendering).
    if (this.mainLandmarker) {
      if (now - this.lastMainThreadDetectMs < 38) {
        this.droppedFrames += 1;
        return;
      }
      this.lastMainThreadDetectMs = now;
      this.lastSubmittedTimestamp = timestamp;

      const t0 = performance.now();
      const results = this.mainLandmarker.detectForVideo(video, timestamp);
      const inferenceMs = performance.now() - t0;
      this.recordInferenceTiming(inferenceMs);

      const allHands = results.landmarks ?? [];
      const detectedHands: NonNullable<HandTrackingFrame['hands']> = [];
      for (let i = 0; i < allHands.length; i++) {
        const lmList = allHands[i];
        if (!lmList || lmList.length < 21) continue;
        const cat = results.handednesses?.[i]?.[0];
        const rawName = (cat?.categoryName ?? '').toLowerCase();
        const handedness = rawName === 'left' || rawName === 'right' ? rawName : 'unknown';
        detectedHands.push({
          landmarks: lmList,
          handedness,
          handednessConfidence: typeof cat?.score === 'number' ? cat.score : 0.5,
        });
      }
      const primary = detectedHands[0];
      const frame: HandTrackingFrame = {
        detected: detectedHands.length > 0,
        indexTip: primary ? { x: primary.landmarks[8]!.x, y: primary.landmarks[8]!.y } : null,
        landmarks: primary ? primary.landmarks : null,
        handedness: primary ? primary.handedness : null,
        hands: detectedHands,
        timestamp,
        inferenceMs,
      };

      this.setStatus(frame.detected ? 'tracking' : 'no-hand', this.mode, null);
      for (const listener of this.frameListeners) {
        listener(frame);
      }
    }
  }

  private recordInferenceTiming(durationMs: number): void {
    const now = performance.now();
    if (this.lastInferenceAt !== null) {
      const dt = now - this.lastInferenceAt;
      if (dt > 0 && dt < 1000) this.inferenceFrameWindow.push(dt);
    }
    this.lastInferenceAt = now;
    this.inferenceDurationWindow.push(durationMs);
  }

  private setStatus(status: VisionStatus, mode: VisionExecutionMode, error: string | null): void {
    const changed = status !== this.status || mode !== this.mode || error !== this.error;
    this.status = status;
    this.mode = mode;
    this.error = error;
    if (changed) {
      for (const listener of this.statusListeners) {
        listener(status, mode, error);
      }
    }
  }

  dispose(): void {
    this.stop();
    if (this.worker) {
      try {
        this.worker.postMessage({ type: 'dispose' });
      } catch {
        // Ignore if worker already terminated.
      }
      this.worker.terminate();
      this.worker = null;
    }
    if (this.mainLandmarker) {
      this.mainLandmarker.close();
      this.mainLandmarker = null;
    }
    this.frameListeners.clear();
    this.statusListeners.clear();
    this.video = null;
    this.mode = 'none';
    this.status = 'idle';
  }
}
