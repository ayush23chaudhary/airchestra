/**
 * Original built-in practice exercises ONLY.
 * Zero copyrighted melodies, songs, lyrics, or scraped material.
 */

import { notationResultToArrangement, parseNotation } from '@/music/notation/parser';
import type { MusicArrangement } from '@/music/timeline/types';

export const UNAVAILABLE_ARRANGEMENT_MESSAGE =
  'Playable arrangement unavailable. Import your notes, MIDI or an authorized recording to continue.';

export const EXAMPLE_SARGAM_SNIPPET = `title: Basic Alankar 1
tempo: 84
tonic: C4
Sa Re Ga Ma | Pa Dha Ni Sa' |
Sa' Ni Dha Pa | Ma Ga Re Sa`;

export const EXAMPLE_WESTERN_SNIPPET = `title: C Major Practice Pattern
tempo: 92
time: 4/4
C4 D4 E4 F4 | G4 A4 B4 C5 |
[C4 E4 G4]/2 R/2 [G4 B4 D5]/2 R/2 | C5/2 R/2`;

function buildExercise(
  id: string,
  system: 'sargam' | 'western',
  notation: string,
  instrumentId: 'harmonium' | 'harp',
  tags: string[],
): MusicArrangement {
  const parsed = parseNotation(notation, system);
  const arr = notationResultToArrangement(parsed, { id, instrumentId, artist: 'AirStrings Practice' });
  arr.source = {
    kind: 'exercise',
    originLabel: 'AirStrings Original Practice Material',
    license: 'Original exercise (no copyrighted melody)',
    originalInput: notation,
    artist: 'AirStrings Practice',
  };
  arr.tags = tags;
  arr.createdAt = '2026-01-01T00:00:00.000Z';
  arr.updatedAt = '2026-01-01T00:00:00.000Z';
  return arr;
}

export const ORIGINAL_EXERCISES: readonly MusicArrangement[] = [
  buildExercise(
    'ex-alankar-straight',
    'sargam',
    `title: Shuddha Alankar — Ascent & Descent
tempo: 80
tonic: C4
Sa Re Ga Ma | Pa Dha Ni Sa' |
Sa' Ni Dha Pa | Ma Ga Re Sa`,
    'harmonium',
    ['sargam', 'beginner', 'warmup'],
  ),
  buildExercise(
    'ex-alankar-triplets',
    'sargam',
    `title: Stepwise Three-Swara Pattern
tempo: 86
tonic: C4
Sa Re Ga Re Ga Ma | Ga Ma Pa Ma Pa Dha |
Pa Dha Ni Dha Ni Sa' | Sa' Ni Dha Ni Dha Pa |
Dha Pa Ma Pa Ma Ga | Ma Ga Re Ga Re Sa`,
    'harmonium',
    ['sargam', 'alankar', 'riyaz'],
  ),
  buildExercise(
    'ex-sa-pa-drone',
    'sargam',
    `title: Sustained Sa–Pa–Sa Breath Control
tempo: 64
tonic: C4
Sa:4 | Pa:4 | Sa':4 | Pa:4 | Sa:4`,
    'harmonium',
    ['sargam', 'vocal', 'long-tones'],
  ),
  buildExercise(
    'ex-harp-arpeggio',
    'western',
    `title: Open Arpeggio Study
tempo: 96
time: 4/4
C4/0.5 E4/0.5 G4/0.5 C5/0.5 G4/0.5 E4/0.5 C4 R/0.5 |
D4/0.5 F4/0.5 A4/0.5 D5/0.5 A4/0.5 F4/0.5 D4 R/0.5 |
[C4 E4 G4]/2 [G4 B4 D5]/2 | C4:2 R:2`,
    'harp',
    ['western', 'harp', 'arpeggio'],
  ),
  buildExercise(
    'ex-pentatonic-pulse',
    'western',
    `title: Major Pentatonic Pulse
tempo: 92
time: 4/4
C4 D4 E4 G4 | A4 G4 E4 D4 |
C4 E4 D4 G4 | E4 A4 G4 C5`,
    'harp',
    ['western', 'pentatonic', 'beginner'],
  ),
];
