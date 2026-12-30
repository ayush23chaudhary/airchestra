import type { DetectedHandRaw, Handedness } from '@/engines/tracking/HandIdentityTracker';
import type { HandLandmark } from '@/types';

/**
 * Generates a realistic 21-landmark synthetic hand centered at (cx, cy) with configurable
 * palm scale and thumb-index pinch ratio (`pinchRatio`).
 */
export function buildSyntheticHand(
  cx: number,
  cy: number,
  options: {
    handedness?: Handedness;
    confidence?: number;
    palmScale?: number;
    pinchRatio?: number;
  } = {},
): DetectedHandRaw {
  const handedness = options.handedness ?? 'right';
  const confidence = options.confidence ?? 0.95;
  const s = options.palmScale ?? 0.14;
  const pinchRatio = options.pinchRatio ?? 0.7;

  // Initialize all 21 landmarks around palm center
  const landmarks: HandLandmark[] = Array.from({ length: 21 }, () => ({ x: cx, y: cy, z: 0 }));

  // Key stable palm landmarks scaled proportionally to `s`:
  landmarks[0] = { x: cx, y: cy + s * 0.65, z: 0 }; // wrist
  landmarks[5] = { x: cx - s * 0.42, y: cy - s * 0.25, z: 0 }; // index MCP
  landmarks[9] = { x: cx, y: cy - s * 0.35, z: 0 }; // middle MCP
  landmarks[17] = { x: cx + s * 0.48, y: cy - s * 0.2, z: 0 }; // pinky MCP

  // Approximate exact scale factor so computePalmScale ≈ s
  const pinchDist = pinchRatio * s;
  landmarks[4] = { x: cx - pinchDist * 0.5, y: cy - s * 0.72, z: 0 }; // thumb tip
  landmarks[8] = { x: cx + pinchDist * 0.5, y: cy - s * 0.72, z: 0 }; // index tip
  landmarks[12] = { x: cx, y: cy - s * 0.95, z: 0 };
  landmarks[16] = { x: cx + s * 0.22, y: cy - s * 0.9, z: 0 };
  landmarks[20] = { x: cx + s * 0.42, y: cy - s * 0.75, z: 0 };

  return {
    landmarks,
    handedness,
    handednessConfidence: confidence,
  };
}
