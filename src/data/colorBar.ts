/**
 * Farbleiste beim Kleidungs-Scan (Davin 26.12., Phase 4): alle Farben der App in einem fließenden Verlauf, dazu Silber und
 * Gold. `id` ist die Farbe aus catalog.ts, mit der die App rechnet (No-Go-Farben, Harmonie).
 */
import type { Localized } from '@/services/types';

import { COLORS } from './catalog';
import { nearestColorId } from './colorId';

export interface BarColor {
  key: string;
  id: string;
  hex: string;
  name: Localized;
}

const metal = (key: string, hex: string, de: string, en: string): BarColor => ({
  key,
  id: nearestColorId(hex),
  hex,
  name: { de, en },
});
const SILVER = metal('silver', '#BDC1C6', 'Silber', 'Silver');
const GOLD = metal('gold', '#C6A14A', 'Gold', 'Gold');

const of = (id: string): BarColor => ({ key: id, id, hex: COLORS[id].hex, name: COLORS[id].name });

export const COLOR_BAR: BarColor[] = [
  ...['white', 'cream', 'beige', 'khaki', 'camel'].map(of),
  GOLD,
  ...['yellow', 'orange', 'coral', 'red', 'burgundy', 'brown', 'olive', 'sage', 'green', 'teal'].map(of),
  ...['sky', 'denim', 'blue', 'navy', 'purple', 'pink', 'rose'].map(of),
  SILVER,
  ...['grey', 'charcoal', 'black'].map(of),
];

export const barColor = (key: string): BarColor | undefined => COLOR_BAR.find((c) => c.key === key);

/** Glänzt das Teil wie Metall, heißt Grau Silber und ein gelblicher Ton Gold */
export function metalOf(id: string): BarColor | undefined {
  if (id === 'grey' || id === 'white') return SILVER;
  return ['yellow', 'camel', 'beige', 'khaki'].includes(id) ? GOLD : undefined;
}
