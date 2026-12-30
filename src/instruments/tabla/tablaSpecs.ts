/** Pure Indian Tabla bol preset descriptors (DOM-free). */

export type TablaBolId = 'ge' | 'ke' | 'na' | 'tin' | 'tun' | 'te' | 'dha' | 'dhin';

export interface TablaBolSpec {
  id: TablaBolId;
  label: string;
  drum: 'bayan' | 'dayan' | 'both';
  keyCode: string;
  keyLabel: string;
  hint: string;
}

export const TABLA_BOLS: readonly TablaBolSpec[] = [
  { id: 'ge', label: 'Ge', drum: 'bayan', keyCode: 'KeyA', keyLabel: 'A', hint: 'Open Bayan bass' },
  { id: 'ke', label: 'Ke', drum: 'bayan', keyCode: 'KeyS', keyLabel: 'S', hint: 'Muted Bayan slap' },
  { id: 'na', label: 'Na', drum: 'dayan', keyCode: 'KeyD', keyLabel: 'D', hint: 'Dayan edge ring' },
  { id: 'tin', label: 'Tin', drum: 'dayan', keyCode: 'KeyF', keyLabel: 'F', hint: 'Dayan inner resonant' },
  { id: 'tun', label: 'Tun', drum: 'dayan', keyCode: 'KeyG', keyLabel: 'G', hint: 'Dayan open syahi' },
  { id: 'te', label: 'Te', drum: 'dayan', keyCode: 'KeyH', keyLabel: 'H', hint: 'Muted Dayan stroke' },
  { id: 'dha', label: 'Dha', drum: 'both', keyCode: 'KeyJ', keyLabel: 'J', hint: 'Composite Ge + Na' },
  { id: 'dhin', label: 'Dhin', drum: 'both', keyCode: 'KeyK', keyLabel: 'K', hint: 'Composite Ge + Tin' },
];
