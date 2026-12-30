/**
 * Verified educational Taal definitions for Indian Tabla learning.
 * - Teentaal: 16 beats (4+4+4+4), Sam on 1, Khali on 9.
 * - Dadra: 6 beats (3+3), Sam on 1, Khali on 4.
 * - Keharwa: 8 beats (4+4), Sam on 1, Khali on 5.
 * - Rupak: 7 beats (3+2+2), traditionally begins with Khali (tin tin na) on beat 1.
 */

export type TaalId = 'teentaal' | 'dadra' | 'keharwa' | 'rupak';

export interface TaalBeat {
  beat: number;
  bol: string;
  marker?: 'sam' | 'taali' | 'khali';
  vibhagStart?: boolean;
}

export interface TaalDefinition {
  id: TaalId;
  name: string;
  matras: number;
  vibhagPattern: string;
  note: string;
  beats: TaalBeat[];
}

export const TAALS: Record<TaalId, TaalDefinition> = {
  teentaal: {
    id: 'teentaal',
    name: 'Teentaal',
    matras: 16,
    vibhagPattern: '4 + 4 + 4 + 4',
    note: 'Sam (X) on beat 1 · Taali on 5 & 13 · Khali (0) on beat 9',
    beats: [
      { beat: 1, bol: 'Dha', marker: 'sam', vibhagStart: true },
      { beat: 2, bol: 'Dhin' },
      { beat: 3, bol: 'Dhin' },
      { beat: 4, bol: 'Dha' },
      { beat: 5, bol: 'Dha', marker: 'taali', vibhagStart: true },
      { beat: 6, bol: 'Dhin' },
      { beat: 7, bol: 'Dhin' },
      { beat: 8, bol: 'Dha' },
      { beat: 9, bol: 'Dha', marker: 'khali', vibhagStart: true },
      { beat: 10, bol: 'Tin' },
      { beat: 11, bol: 'Tin' },
      { beat: 12, bol: 'Ta' },
      { beat: 13, bol: 'Ta', marker: 'taali', vibhagStart: true },
      { beat: 14, bol: 'Dhin' },
      { beat: 15, bol: 'Dhin' },
      { beat: 16, bol: 'Dha' },
    ],
  },
  dadra: {
    id: 'dadra',
    name: 'Dadra',
    matras: 6,
    vibhagPattern: '3 + 3',
    note: 'Sam (X) on beat 1 · Khali (0) on beat 4',
    beats: [
      { beat: 1, bol: 'Dha', marker: 'sam', vibhagStart: true },
      { beat: 2, bol: 'Dhi' },
      { beat: 3, bol: 'Na' },
      { beat: 4, bol: 'Dha', marker: 'khali', vibhagStart: true },
      { beat: 5, bol: 'Ti' },
      { beat: 6, bol: 'Na' },
    ],
  },
  keharwa: {
    id: 'keharwa',
    name: 'Keharwa',
    matras: 8,
    vibhagPattern: '4 + 4',
    note: 'Sam (X) on beat 1 · Khali (0) on beat 5',
    beats: [
      { beat: 1, bol: 'Dha', marker: 'sam', vibhagStart: true },
      { beat: 2, bol: 'Ge' },
      { beat: 3, bol: 'Na' },
      { beat: 4, bol: 'Ti' },
      { beat: 5, bol: 'Na', marker: 'khali', vibhagStart: true },
      { beat: 6, bol: 'Ka' },
      { beat: 7, bol: 'Dhi' },
      { beat: 8, bol: 'Na' },
    ],
  },
  rupak: {
    id: 'rupak',
    name: 'Rupak',
    matras: 7,
    vibhagPattern: '3 + 2 + 2',
    note: 'Unique asymmetrical cycle traditionally marking beat 1 as Khali (0)',
    beats: [
      { beat: 1, bol: 'Tin', marker: 'khali', vibhagStart: true },
      { beat: 2, bol: 'Tin' },
      { beat: 3, bol: 'Na' },
      { beat: 4, bol: 'Dhin', marker: 'taali', vibhagStart: true },
      { beat: 5, bol: 'Na' },
      { beat: 6, bol: 'Dhin', marker: 'taali', vibhagStart: true },
      { beat: 7, bol: 'Na' },
    ],
  },
};

export const TAAL_LIST: readonly TaalDefinition[] = [
  TAALS.teentaal,
  TAALS.dadra,
  TAALS.keharwa,
  TAALS.rupak,
];
