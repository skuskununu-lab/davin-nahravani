/** Auswahl-Listen, die Startseite, Stil-Quiz und Einstellungen gemeinsam nutzen. */
import type { StyleId } from '@/services/types';

export const STYLES: StyleId[] = ['oldmoney', 'minimal', 'streetwear', 'smartcasual', 'classic', 'sporty', 'boho', 'avantgarde'];

/** Alters-Regler in 1-Jahres-Schritten: null = egal, 80 = 80+ */
export const AGE_STOPS: (number | null)[] = [null, ...range(14, 80, 1)];

/**
 * Budget-Regler fürs ganze Outfit (null = kein Limit).
 * Bis 300 € in 1-€-Schritten, darüber gröber; mit −/+ geht jeder Euro-Betrag.
 */
// bis 10.000 € (Davin 21.12.: „mach bis 10.000, nicht bis 5.000“), danach „Kein Limit“
export const BUDGET_STOPS: (number | null)[] = [
  ...range(20, 300, 1),
  ...range(305, 1000, 5),
  ...range(1025, 5000, 25),
  ...range(5100, 10000, 100),
  null,
];

function range(from: number, to: number, step: number): number[] {
  const out: number[] = [];
  for (let v = from; v <= to; v += step) out.push(v);
  return out;
}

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
