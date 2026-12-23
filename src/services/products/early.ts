/**
 * Suchen schon starten, während die KI noch am nächsten Outfit schreibt (Davin 23.12., Tempo).
 * Es sind genau die Suchen, die fulfillPlans danach ohnehin braucht: gleiche Frage = gleiche Antwort,
 * jede läuft nur einmal, keine kommt dazu.
 */
import type { Product } from '@/services/types';

import { priceFloorStep, priceStep, type ProductProvider, type ProductQuery } from './types';

/** wie fulfillPlans: höchstens so viele Suchen gleichzeitig */
const PARALLEL = 6;

/** Channel3 bekommt nur die Preisstufe; genau gefiltert wird danach je Teil → gleiche Stufe = dieselbe Suche */
const topPrice = (q: ProductQuery) => (q.maxPrice ? (priceStep(q.maxPrice) ?? q.maxPrice) : null);
const keyOf = (q: ProductQuery) =>
  [
    q.gender,
    q.slot,
    q.type,
    (q.text ?? '').trim().toLowerCase().replace(/\s+/g, ' '),
    topPrice(q),
    q.minPrice ? priceFloorStep(q.minPrice) : null,
  ].join('|');

export function earlySearches(provider: ProductProvider): {
  provider: ProductProvider;
  start: (queries: ProductQuery[]) => void;
} {
  const known = new Map<string, Promise<Product[]>>();
  const waiting: (() => void)[] = [];
  let running = 0;
  const next = () => {
    if (running < PARALLEL) waiting.shift()?.();
  };
  return {
    provider: { ...provider, search: (q) => known.get(keyOf(q)) ?? provider.search(q) },
    start(queries) {
      queries.forEach((q) => {
        if (known.has(keyOf(q))) return;
        const found = new Promise<Product[]>((resolve) =>
          waiting.push(() => {
            running++;
            const search = provider.search({ ...q, maxPrice: topPrice(q) }).finally(() => {
              running--;
              next();
            });
            resolve(search);
          }),
        );
        // scheitert sie, erfährt es fulfillPlans wie bei jeder anderen Suche
        found.catch(() => {});
        known.set(keyOf(q), found);
        next();
      });
    },
  };
}
