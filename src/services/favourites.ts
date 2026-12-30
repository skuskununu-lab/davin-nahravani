/**
 * Ganze Outfits als Favorit (Davin 22.12.): dasselbe Outfit nie doppelt, und die Liste bleibt klein genug, dass das
 * Handy sie immer wieder lesen kann (Android liest einen Eintrag nur bis ca. 2 MB, siehe storage.ts).
 */
import { tryOnKey } from '@/services/tryon/tryonCache';
import type { Outfit } from '@/services/types';

/** Shop-Suche liefert bis zu ca. 90 Teile pro Outfit → pro Bereich genug zum Tauschen behalten */
const KEEP_OPTIONS = { shoes: 40, other: 12 };
/** nur die neuesten Favoriten behalten ihre Tausch-Liste; bei älteren sucht „Tauschen“ sie neu (swapOptions.ts) */
export const FULL_FAVOURITES = 12;

/** derselbe Favorit = gleiche ID oder genau dieselben Teile */
export function findFavourite(saved: Outfit[], outfit: Outfit): Outfit | undefined {
  const key = tryOnKey(outfit);
  return saved.find((o) => o.id === outfit.id) ?? saved.find((o) => tryOnKey(o) === key);
}

export function addFavourite(saved: Outfit[], outfit: Outfit, now = Date.now()): Outfit[] {
  return findFavourite(saved, outfit) ? saved : [{ ...outfit, savedAt: now }, ...saved];
}

function slimOutfit(outfit: Outfit): Outfit {
  if (!outfit.options) return outfit;
  const options = Object.fromEntries(
    Object.entries(outfit.options).map(([slot, list]) => [
      slot,
      (list ?? []).slice(0, slot === 'shoes' ? KEEP_OPTIONS.shoes : KEEP_OPTIONS.other),
    ]),
  ) as Outfit['options'];
  return { ...outfit, options };
}

/** so werden die Favoriten auf dem Handy abgelegt: alle Teile, Links, Bilder und Texte immer vollständig */
export function favouritesToStore(saved: Outfit[]): Outfit[] {
  return saved.map((o, i) => (i < FULL_FAVOURITES ? slimOutfit(o) : { ...o, options: undefined }));
}
