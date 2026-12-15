/** Auswahl-Listen, die Startseite, Stil-Quiz und Einstellungen gemeinsam nutzen. */
import type { StyleId } from '@/services/types';

export const STYLES: StyleId[] = ['oldmoney', 'minimal', 'streetwear', 'smartcasual', 'classic', 'sporty', 'boho', 'avantgarde'];

/** Alters-Regler: null = egal */
export const AGE_STOPS = [null, 16, 18, 20, 22, 25, 28, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80];

/** Größen-Regler: Index in CLOTHING_SIZES, null = egal */
export const SIZE_STOPS = [null, 0, 1, 2, 3, 4, 5, 6];

/** Farben, die man in Quiz und Einstellungen als Lieblingsfarben wählen kann */
export const PREF_COLORS = [
  'black',
  'white',
  'cream',
  'camel',
  'brown',
  'grey',
  'charcoal',
  'navy',
  'denim',
  'sky',
  'olive',
  'sage',
  'burgundy',
  'coral',
  'rose',
  'khaki',
];
