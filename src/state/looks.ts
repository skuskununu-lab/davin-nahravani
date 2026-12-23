import type { Outfit, OutfitRequest } from '@/services/types';

/** Welche Angaben im Formular haben sich seit `before` geändert? */
export function changedSince(before: OutfitRequest | null, now: OutfitRequest): Partial<OutfitRequest> {
  const keys = Object.keys(now) as (keyof OutfitRequest)[];
  return before
    ? Object.fromEntries(keys.filter((k) => JSON.stringify(before[k]) !== JSON.stringify(now[k])).map((k) => [k, now[k]]))
    : {};
}

/**
 * Look 1 wird schon gezeigt, während Look 2 und 3 noch entstehen. Hat der Nutzer in der Zeit ein Teil getauscht,
 * bleibt sein Tausch, wenn das fertige Ergebnis kommt.
 */
export function keepEdits(shown: Outfit[], first: Outfit[], done: Outfit[]): Outfit[] {
  const ids = (o: Outfit) => o.items.map((p) => p.id).join('|');
  return done.map((o) => {
    const before = first.find((f) => f.id === o.id);
    const now = shown.find((s) => s.id === o.id);
    return before && now && ids(before) !== ids(now) ? now : o;
  });
}

/** „Ja, bis zu 10 % mehr“: schon gefundene Outfits mit dem neuen Höchstbetrag */
export function withRaisedBudget(outfits: Outfit[], raised: number): Outfit[] {
  return outfits.map((o) => ({
    ...o,
    request: { ...o.request, maxBudget: raised },
    budget: o.budget ? { ...o.budget, max: raised, ok: o.budget.total <= raised } : o.budget,
  }));
}
