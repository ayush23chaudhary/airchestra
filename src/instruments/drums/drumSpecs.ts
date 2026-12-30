/** Pure Acoustic Drum Kit piece descriptors & hi-hat choke rules (DOM-free). */

export type DrumPieceId =
  | 'kick'
  | 'snare'
  | 'hihat-closed'
  | 'hihat-open'
  | 'tom-high'
  | 'tom-mid'
  | 'tom-floor'
  | 'crash'
  | 'ride'
  | 'rimshot';

export interface DrumPieceSpec {
  id: DrumPieceId;
  label: string;
  keyCode: string;
  keyLabel: string;
  defaultVolume: number;
}

export const DRUM_PIECES: readonly DrumPieceSpec[] = [
  { id: 'kick', label: 'Kick', keyCode: 'Space', keyLabel: 'Space', defaultVolume: 1.0 },
  { id: 'snare', label: 'Snare', keyCode: 'KeyF', keyLabel: 'F', defaultVolume: 0.9 },
  { id: 'hihat-closed', label: 'Closed HH', keyCode: 'KeyD', keyLabel: 'D', defaultVolume: 0.72 },
  { id: 'hihat-open', label: 'Open HH', keyCode: 'KeyE', keyLabel: 'E', defaultVolume: 0.7 },
  { id: 'tom-high', label: 'High Tom', keyCode: 'KeyS', keyLabel: 'S', defaultVolume: 0.82 },
  { id: 'tom-mid', label: 'Mid Tom', keyCode: 'KeyG', keyLabel: 'G', defaultVolume: 0.84 },
  { id: 'tom-floor', label: 'Floor Tom', keyCode: 'KeyH', keyLabel: 'H', defaultVolume: 0.88 },
  { id: 'crash', label: 'Crash', keyCode: 'KeyW', keyLabel: 'W', defaultVolume: 0.65 },
  { id: 'ride', label: 'Ride', keyCode: 'KeyR', keyLabel: 'R', defaultVolume: 0.62 },
  { id: 'rimshot', label: 'Rimshot', keyCode: 'KeyJ', keyLabel: 'J', defaultVolume: 0.78 },
];

/** Returns whether an incoming drum piece should choke an actively ringing open hi-hat. */
export function shouldChokeOpenHiHat(incoming: DrumPieceId): boolean {
  return incoming === 'hihat-closed';
}
