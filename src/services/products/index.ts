import { CATALOG, COLORS } from '@/data/catalog';
import { fitsAudience } from '@/services/ai/intent';
import type { FabricId, Product } from '@/services/types';

import type { ProductProvider, ProductQuery } from './types';

export type { ProductProvider, ProductQuery } from './types';
export { ProductSourceError } from './types';

const FABRIC_WORDS: Record<FabricId, string[]> = {
  cotton: ['baumwolle', 'cotton'],
  linen: ['leinen', 'linen'],
  wool: ['wolle', 'woll', 'wool'],
  cashmere: ['kaschmir', 'cashmere'],
  silk: ['seide', 'silk'],
  denim: ['denim', 'jeans'],
  leather: ['leder', 'leather'],
  technical: ['funktion', 'technical', 'nylon', 'regen'],
  suede: ['wildleder', 'veloursleder', 'suede'],
};

function words(text?: string): string[] {
  return (text ?? '')
    .toLowerCase()
    .split(/[^a-zäöüß0-9]+/i)
    .filter((w) => w.length > 2);
}

/** Wie gut passt ein Demo-Produkt zu einem Suchtext? */
export function demoTextScore(p: Product, text?: string): number {
  const ws = words(text);
  if (!ws.length) return 0;
  const color = [p.colorName.de, p.colorName.en].join(' ').toLowerCase();
  const name = [p.name.de, p.name.en].join(' ').toLowerCase();
  let s = 0;
  ws.forEach((w) => {
    if (color.includes(w)) s += 3;
    if (name.includes(w)) s += 2;
    p.fabrics.forEach((f) => {
      if (FABRIC_WORDS[f].some((fw) => w.includes(fw))) s += 2;
    });
  });
  // Farbe im Text genannt, aber das Teil hat eine andere → leicht abwerten
  const mentionsColor = Object.values(COLORS).some((c) =>
    ws.some((w) => w === c.name.de.toLowerCase() || w === c.name.en.toLowerCase() || w === c.id),
  );
  if (mentionsColor && !ws.some((w) => color.includes(w))) s -= 1;
  return s;
}

/** Demo-Quelle: durchsucht den erfundenen Katalog. Hält Geschlecht und Preis streng ein. */
export const demoProvider: ProductProvider = {
  id: 'demo',
  async search(query: ProductQuery) {
    return CATALOG.filter(
      (p) =>
        p.slot === query.slot &&
        fitsAudience(p, query.gender) &&
        (!query.maxPrice || p.price <= query.maxPrice),
    )
      .map((p) => {
        let s = demoTextScore(p, query.text);
        if (query.type) s += p.type === query.type ? 6 : 0;
        if (query.tier) s += p.tier === query.tier ? 1.5 : 0;
        if (query.styles?.length) s += p.styles.filter((st) => query.styles!.includes(st)).length * 0.8;
        if (query.maxPrice) s += (p.price / query.maxPrice) * 1.5; // Budget gut ausnutzen
        return { p, s };
      })
      .sort((a, b) => b.s - a.s)
      .slice(0, query.limit ?? 12)
      .map((x) => x.p);
  },
};

export function getProductSync(id: string): Product | undefined {
  return CATALOG.find((p) => p.id === id);
}
