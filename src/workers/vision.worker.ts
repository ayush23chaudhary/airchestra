/// <reference lib="webworker" />

import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import type { VisionThresholds } from '@/types';

interface InitMessage {
  type: 'init';
  wasmBasePath: string;
  modelAssetPath: string;
  thresholds: VisionThresholds;
}

interface DetectMessage {
  type: 'detect';
  bitmap: ImageBitmap;
  timestamp: number;
}

interface UpdateThresholdsMessage {
  type: 'thresholds';
  thresholds: VisionThresholds;
}

interface DisposeMessage {
  type: 'dispose';
}

type WorkerInboundMessage = InitMessage | DetectMessage | UpdateThresholdsMessage | DisposeMessage;

let handLandmarker: HandLandmarker | null = null;
let lastTimestamp = 0;

function ensureMonotonicTimestamp(ts: number): number {
  const next = ts > lastTimestamp ? ts : lastTimestamp + 0.01;
  lastTimestamp = next;
  return next;
}

async function initializeLandmarker(msg: InitMessage): Promise<void> {
  try {
    const vision = await FilesetResolver.forVisionTasks(msg.wasmBasePath);

    // Attempt GPU delegate first; fall back cleanly to CPU inside the worker.
    let delegate: 'GPU' | 'CPU' = 'GPU';
    try {
      handLandmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: msg.modelAssetPath,
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: msg.thresholds.minHandDetectionConfidence,
        minHandPresenceConfidence: msg.thresholds.minHandPresenceConfidence,
        minTrackingConfidence: msg.thresholds.minTrackingConfidence,
      });
    } catch {
      delegate = 'CPU';
      handLandmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: msg.modelAssetPath,
          delegate: 'CPU',
        },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: msg.thresholds.minHandDetectionConfidence,
        minHandPresenceConfidence: msg.thresholds.minHandPresenceConfidence,
        minTrackingConfidence: msg.thresholds.minTrackingConfidence,
      });
    }

    self.postMessage({
      type: 'ready',
      mode: delegate === 'GPU' ? 'worker-gpu' : 'worker-cpu',
    });
  } catch (err) {
    self.postMessage({
      type: 'error',
      message: err instanceof Error ? err.message : 'Failed to initialize HandLandmarker in worker.',
    });
  }
}

self.onmessage = async (event: MessageEvent<WorkerInboundMessage>) => {
  const msg = event.data;

  switch (msg.type) {
    case 'init': {
      await initializeLandmarker(msg);
      break;
    }

    case 'detect': {
      const bitmap = msg.bitmap;
      if (!handLandmarker) {
        bitmap.close();
        return;
      }

      const startMs = performance.now();
      try {
        const ts = ensureMonotonicTimestamp(msg.timestamp);
        const results = handLandmarker.detectForVideo(bitmap, ts);
        const inferenceMs = performance.now() - startMs;

        const detectedHands = [];
        const allLandmarks = results.landmarks ?? [];
        for (let i = 0; i < allLandmarks.length; i++) {
          const lmList = allLandmarks[i];
          if (!lmList || lmList.length < 21) continue;
          const cat = results.handednesses?.[i]?.[0];
          const rawName = (cat?.categoryName ?? '').toLowerCase();
          const handedness = rawName === 'left' || rawName === 'right' ? rawName : 'unknown';
          detectedHands.push({
            landmarks: lmList.map((lm) => ({ x: lm.x, y: lm.y, z: lm.z })),
            handedness,
            handednessConfidence: typeof cat?.score === 'number' ? cat.score : 0.5,
          });
        }

        const primary = detectedHands[0];
        self.postMessage({
          type: 'result',
          frame: {
            detected: detectedHands.length > 0,
            indexTip: primary ? { x: primary.landmarks[8]!.x, y: primary.landmarks[8]!.y } : null,
            landmarks: primary ? primary.landmarks : null,
            handedness: primary ? primary.handedness : null,
            hands: detectedHands,
            timestamp: msg.timestamp,
            inferenceMs,
          },
        });
      } catch (err) {
        self.postMessage({
          type: 'result-error',
          message: err instanceof Error ? err.message : 'Inference error',
        });
      } finally {
        // Always release transferable ImageBitmap memory immediately.
        bitmap.close();
      }
      break;
    }

    case 'thresholds': {
      if (handLandmarker) {
        try {
          await handLandmarker.setOptions({
            minHandDetectionConfidence: msg.thresholds.minHandDetectionConfidence,
            minHandPresenceConfidence: msg.thresholds.minHandPresenceConfidence,
            minTrackingConfidence: msg.thresholds.minTrackingConfidence,
          });
        } catch {
          // Ignore non-fatal option update errors.
        }
      }
      break;
    }

    case 'dispose': {
      if (handLandmarker) {
        handLandmarker.close();
        handLandmarker = null;
      }
      lastTimestamp = 0;
      self.close();
      break;
    }
  }
};
