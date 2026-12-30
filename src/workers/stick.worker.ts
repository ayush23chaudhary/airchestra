/// <reference lib="webworker" />

/**
 * Dedicated Web Worker for AirDrums pixel-level stick tracking.
 * Runs downscaled RGB->HSV colour segmentation, marker calibration sampling,
 * and experimental markerless edge-ray estimation off the main rendering & audio threads.
 * Guarantees ImageBitmap cleanup in every branch.
 */

import {
  calibrateMarkerPatch,
  ColorStickSegmenter,
  DEFAULT_MARKER_PROFILES,
} from '@/instruments/drums/air/colorSegmentation';
import { MarkerlessStickDetector } from '@/instruments/drums/air/markerlessDetector';
import type { MarkerColorProfile, StickTrackingMode } from '@/instruments/drums/air/types';
import type { Vector2 } from '@/types';

interface ProcessFrameMsg {
  type: 'process';
  bitmap: ImageBitmap;
  timestamp: number;
  mode: StickTrackingMode;
  targetWidth: number;
  targetHeight: number;
  mirror: boolean;
  leftProfile: MarkerColorProfile;
  rightProfile: MarkerColorProfile;
  prevLeft: Vector2 | null;
  prevRight: Vector2 | null;
  prevVelLeft: Vector2 | null;
  prevVelRight: Vector2 | null;
  roiRadiusNorm?: number;
  handGripLeft?: Vector2 | null;
  handGripRight?: Vector2 | null;
  prevDirLeft?: Vector2 | null;
  prevDirRight?: Vector2 | null;
  dtSec: number;
}

interface CalibrateMsg {
  type: 'calibrate';
  bitmap: ImageBitmap;
  id: 'left' | 'right';
  roiCenter: Vector2;
  targetWidth: number;
  targetHeight: number;
  otherProfile?: MarkerColorProfile;
}

interface ResetMsg {
  type: 'reset';
}

type InboundMsg = ProcessFrameMsg | CalibrateMsg | ResetMsg;

const segmenter = new ColorStickSegmenter();
const markerlessLeft = new MarkerlessStickDetector();
const markerlessRight = new MarkerlessStickDetector();

let canvas: OffscreenCanvas | null = null;
let ctx: OffscreenCanvasRenderingContext2D | null = null;

function extractRgba(bitmap: ImageBitmap, tw: number, th: number): { data: Uint8ClampedArray; w: number; h: number } | null {
  const w = Math.max(64, Math.min(480, Math.round(tw)));
  const h = Math.max(48, Math.min(360, Math.round(th)));
  if (!canvas || canvas.width !== w || canvas.height !== h) {
    canvas = new OffscreenCanvas(w, h);
    ctx = canvas.getContext('2d', { willReadFrequently: true });
  }
  if (!ctx) return null;
  ctx.drawImage(bitmap, 0, 0, w, h);
  const img = ctx.getImageData(0, 0, w, h);
  return { data: img.data, w, h };
}

self.onmessage = (ev: MessageEvent<InboundMsg>) => {
  const msg = ev.data;
  if (msg.type === 'reset') {
    markerlessLeft.reset();
    markerlessRight.reset();
    return;
  }

  if (msg.type === 'calibrate') {
    const bm = msg.bitmap;
    try {
      const frame = extractRgba(bm, msg.targetWidth, msg.targetHeight);
      if (!frame) {
        self.postMessage({ type: 'calibration-error', message: 'OffscreenCanvas 2D unavailable.' });
        return;
      }
      const report = calibrateMarkerPatch(
        frame.data,
        frame.w,
        frame.h,
        msg.id,
        msg.roiCenter,
        0.06,
        msg.otherProfile,
      );
      self.postMessage({ type: 'calibration-result', report });
    } catch (err) {
      self.postMessage({
        type: 'calibration-error',
        message: err instanceof Error ? err.message : 'Marker calibration failed.',
      });
    } finally {
      bm.close();
    }
    return;
  }

  if (msg.type === 'process') {
    const bm = msg.bitmap;
    const t0 = performance.now();
    try {
      const frame = extractRgba(bm, msg.targetWidth, msg.targetHeight);
      if (!frame) {
        self.postMessage({ type: 'result-error', message: 'OffscreenCanvas 2D unavailable.' });
        return;
      }

      if (msg.mode === 'markerless') {
        const resL = msg.handGripLeft
          ? markerlessLeft.detectFromGrip(frame.data, frame.w, frame.h, msg.handGripLeft, {
              prevDirection: msg.prevDirLeft,
              mirror: msg.mirror,
            })
          : { candidate: null, cluttered: false, lowLight: false, warning: null };
        const resR = msg.handGripRight
          ? markerlessRight.detectFromGrip(frame.data, frame.w, frame.h, msg.handGripRight, {
              prevDirection: msg.prevDirRight,
              mirror: msg.mirror,
            })
          : { candidate: null, cluttered: false, lowLight: false, warning: null };
        const segMs = performance.now() - t0;
        self.postMessage({
          type: 'result',
          timestamp: msg.timestamp,
          mode: 'markerless',
          left: resL.candidate
            ? {
                tip: resL.candidate.tip,
                grip: resL.candidate.grip,
                direction: resL.candidate.direction,
                length: resL.candidate.lengthNorm,
                confidence: resL.candidate.confidence,
                measured: false,
              }
            : null,
          right: resR.candidate
            ? {
                tip: resR.candidate.tip,
                grip: resR.candidate.grip,
                direction: resR.candidate.direction,
                length: resR.candidate.lengthNorm,
                confidence: resR.candidate.confidence,
                measured: false,
              }
            : null,
          lowLight: resL.lowLight || resR.lowLight,
          backgroundConflict: resL.cluttered || resR.cluttered,
          warning: resL.warning || resR.warning,
          segmentationMs: segMs,
          analysisWidth: frame.w,
          analysisHeight: frame.h,
        });
        return;
      }

      // Default: Colour-assisted HSV segmentation
      const res = segmenter.detect(
        frame.data,
        frame.w,
        frame.h,
        msg.leftProfile ?? DEFAULT_MARKER_PROFILES.left,
        msg.rightProfile ?? DEFAULT_MARKER_PROFILES.right,
        {
          prevLeft: msg.prevLeft,
          prevRight: msg.prevRight,
          prevVelLeft: msg.prevVelLeft,
          prevVelRight: msg.prevVelRight,
          roiRadiusNorm: msg.roiRadiusNorm,
          dtSec: msg.dtSec,
          mirror: msg.mirror,
        },
      );
      const segMs = performance.now() - t0;
      self.postMessage({
        type: 'result',
        timestamp: msg.timestamp,
        mode: 'color-assisted',
        left: res.left
          ? {
              tip: res.left.centroid,
              grip: null,
              direction: { x: 0, y: -1 },
              length: null,
              confidence: res.left.totalScore,
              measured: true,
            }
          : null,
        right: res.right
          ? {
              tip: res.right.centroid,
              grip: null,
              direction: { x: 0, y: -1 },
              length: null,
              confidence: res.right.totalScore,
              measured: true,
            }
          : null,
        lowLight: res.lowLight,
        backgroundConflict: res.backgroundConflict,
        warning: res.lowLight
          ? 'Low lighting detected — add light for crisper stick tracking.'
          : res.backgroundConflict
            ? 'Background contains matching tape colours — consider recalibrating.'
            : null,
        segmentationMs: segMs,
        analysisWidth: frame.w,
        analysisHeight: frame.h,
      });
    } catch (err) {
      self.postMessage({
        type: 'result-error',
        message: err instanceof Error ? err.message : 'Frame processing error.',
      });
    } finally {
      bm.close();
    }
  }
};
