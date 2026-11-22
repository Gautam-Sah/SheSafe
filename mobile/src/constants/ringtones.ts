import classicRingtone from '../../assets/ringtones/classic.wav';
import digitalRingtone from '../../assets/ringtones/digital.wav';
import softRingtone from '../../assets/ringtones/soft.wav';

export type RingtoneId = 'classic' | 'digital' | 'soft';

export interface Ringtone {
  id: RingtoneId;
  name: string;
  description: string;
  source: number;
}

export const RINGTONES: Ringtone[] = [
  {
    id: 'classic',
    name: 'Classic ring',
    description: 'A familiar double ring.',
    source: classicRingtone,
  },
  {
    id: 'digital',
    name: 'Digital tones',
    description: 'Bright, modern beeps.',
    source: digitalRingtone,
  },
  {
    id: 'soft',
    name: 'Soft chime',
    description: 'A gentle, low-key melody.',
    source: softRingtone,
  },
];

export function getRingtone(id: RingtoneId): Ringtone {
  return RINGTONES.find((ringtone) => ringtone.id === id) ?? RINGTONES[0]!;
}
