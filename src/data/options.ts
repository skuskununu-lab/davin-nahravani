/** Auswahl-Listen, die Startseite, Stil-Quiz und Einstellungen gemeinsam nutzen. */
import { SHOE_SIZES, type StyleId } from '@/services/types';

export const STYLES: StyleId[] = ['oldmoney', 'minimal', 'streetwear', 'smartcasual', 'classic', 'sporty', 'boho', 'avantgarde'];
/** die 5 Richtungen auf der Startseite (Davin 22.12.), alles andere beschreibt man selbst */
export const HOME_STYLES: StyleId[] = ['oldmoney', 'streetwear', 'minimal', 'smartcasual', 'sporty'];

/** Alters-Regler in 1-Jahres-Schritten: null = egal, 80 = 80+ */
export const AGE_STOPS: (number | null)[] = [null, ...range(14, 80, 1)];

/**
 * Budget-Regler fürs ganze Outfit (null = kein Limit).
 * Bis 300 € in 1-€-Schritten, darüber gröber; mit −/+ geht bis 10.000 € jeder Euro-Betrag.
 */
// bis 500.000 € (Davin 22.12.; vorher 10.000 €), danach „Kein Limit“
export const BUDGET_STOPS: (number | null)[] = [
  ...range(20, 300, 1),
  ...range(305, 1000, 5),
  ...range(1025, 5000, 25),
  ...range(5100, 10000, 100),
  ...range(10500, 20000, 500),
  ...range(21000, 50000, 1000),
  ...range(52500, 100000, 2500),
  ...range(110000, 500000, 10000),
  null,
];

/** −/+ am Budget-Regler: bis 10.000 € genau 1 €, darüber größere Schritte (sonst tippt man ewig) */
export function budgetFineStep(value: number | null, dir: 1 | -1): number {
  const v = value ?? 500000;
  // beim Runtergehen zählt der Bereich darunter (von 10.000 € runter wieder in 1-€-Schritten)
  const above = (limit: number) => (dir > 0 ? v >= limit : v > limit);
  return above(100000) ? 5000 : above(50000) ? 1000 : above(10000) ? 100 : 1;
}

function range(from: number, to: number, step: number): number[] {
  const out: number[] = [];
  for (let v = from; v <= to; v += step) out.push(v);
  return out;
}

/** Größen-Regler: Index in CLOTHING_SIZES, null = egal */
export const SIZE_STOPS = [null, 0, 1, 2, 3, 4, 5, 6];
export const SHOE_STOPS: (number | null)[] = [null, ...SHOE_SIZES];

/** Farben zum Antippen (Quiz, Einstellungen, Formular), nach Farbton geordnet */
export const PREF_COLORS = [
  'black',
  'charcoal',
  'grey',
  'white',
  'cream',
  'beige',
  'khaki',
  'camel',
  'brown',
  'navy',
  'blue',
  'denim',
  'sky',
  'teal',
  'green',
  'olive',
  'sage',
  'yellow',
  'orange',
  'coral',
  'red',
  'burgundy',
  'pink',
  'rose',
  'purple',
];
