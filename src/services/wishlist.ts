/**
 * Merkliste für einzelne Teile (Davin 20.12.): reine Hilfsfunktionen (getestet).
 * „3 Outfits damit“ schickt das Teil wie ein eigenes Teil an den Stylisten (ohne Foto, kostet nichts extra)
 * und setzt es danach wieder als echtes Shop-Teil ein (Foto, Link, Preis).
 */
import type { OwnItemPayload } from '@/services/ai/protocol';
import { BUDGET_LOWEST } from '@/services/products/budget';
import type { Outfit, Product } from '@/services/types';

/** Teil auf der Merkliste: das ganze Produkt (Foto, Shop-Link, Preis) + wann gemerkt */
export type WishItem = Product & { wishedAt: number };

export const MAX_WISHES = 200;

/** Hinweis an die KI: dieses Teil ist ein Shop-Teil, das der Nutzer kaufen möchte (noch nicht gekauft) */
export const WISH_NOTE =
  "Shop piece from the user's wishlist (not bought yet). Build the outfit around exactly this piece; do not replace it.";

/** Teil merken oder wieder entfernen; neueste zuerst, ohne weitere Shop-Fotos (spart Platz) */
export function toggleWishList(list: WishItem[], product: Product, now = Date.now()): WishItem[] {
  if (list.some((w) => w.id === product.id)) return list.filter((w) => w.id !== product.id);
  const { gallery: _gallery, ...rest } = product;
  return [{ ...rest, wishedAt: now }, ...list].slice(0, MAX_WISHES);
}

export function wishPayload(p: Product): OwnItemPayload {
  const { imageUrl: _img, gallery: _gallery, cutout: _cutout, ...rest } = p as Product & { cutout?: string };
  return { ...rest, note: WISH_NOTE };
}

/** Kleinster Rest fürs übrige Outfit, wenn das gemerkte Teil fast das ganze Budget braucht */
export const MIN_REST_BUDGET = 30;

/** Teile für ein Outfit antippen: je Bereich eins, ein zweites Paar Schuhe ersetzt das erste */
export function togglePick(ids: string[], item: Product, list: Product[]): string[] {
  if (ids.includes(item.id)) return ids.filter((id) => id !== item.id);
  return [...ids.filter((id) => list.find((w) => w.id === id)?.slot !== item.slot), item.id];
}

/**
 * Budget für die übrigen Teile: Der Stylist zählt das gemerkte Teil nicht mit (wie eigene Kleidung),
 * es kostet aber Geld. Also bekommt er nur den Rest, damit das ganze Outfit im Budget bleibt.
 */
export function restBudget(max: number | null | undefined, wished: Product[]): number | null {
  if (!max) return max ?? null;
  const rest = max - wished.reduce((sum, p) => sum + p.price, 0);
  return Math.max(MIN_REST_BUDGET, Math.floor(rest));
}

/** Gesamtpreis/Budget neu rechnen (wie beim Tauschen) – eigene Teile zählen nicht mit */
export function withBudget(o: Outfit): Outfit {
  const total = o.items.filter((p) => p.source !== 'own').reduce((sum, p) => sum + p.price, 0);
  return o.request.maxBudget ? { ...o, budget: { max: o.request.maxBudget, total, ok: total <= o.request.maxBudget } } : o;
}

/** so viele Outfits bleiben beim Neu-Suchen höchstens stehen: gefragt war nach neuen, also kommt mindestens eins dazu */
const MOST_KEPT = 2;

/**
 * „Mit 111 € neu suchen“ (Mac-Prüfung 25.12.): Lag ein gezeigtes Outfit über dem alten Budget und passt es ins neue,
 * bleibt es stehen. Vorher war es weg, und das neue kostete manchmal mehr.
 */
export function nowFitting(outfits: Outfit[], maxBudget: number): Outfit[] {
  return outfits
    .filter((o) => o.budget && !o.budget.ok)
    .map((o) => withBudget({ ...o, request: { ...o.request, maxBudget } }))
    .filter(({ budget }) => budget!.ok && budget!.total >= maxBudget * BUDGET_LOWEST)
    .slice(0, MOST_KEPT);
}

/**
 * Eigene Teile bekommen ihr Foto vom Handy zurück, gemerkte Teile werden wieder echte Shop-Teile.
 * maxBudget: das echte Budget aus dem Formular (der Stylist hat nur den Rest bekommen).
 */
export function restoreOwnAndWished(
  outfits: Outfit[],
  wardrobe: Product[],
  wished: Product[],
  maxBudget?: number | null,
): Outfit[] {
  const seen = new Set<string>();
  const restored = outfits.map((o) => {
    const items = o.items.map((p) =>
      p.source === 'own' ? (wardrobe.find((w) => w.id === p.id) ?? wished.find((w) => w.id === p.id) ?? p) : p,
    );
    if (!wished.some((w) => items.some((p) => p.id === w.id))) return { ...o, items };
    const request = maxBudget === undefined ? o.request : { ...o.request, maxBudget };
    return withBudget({ ...o, items, request });
  });
  if (!wished.length) return restored;
  // sind alle Teile vorgegeben, wären alle drei Outfits gleich: jedes nur einmal
  return restored.filter((o) => {
    const key = o.items
      .map((p) => p.id)
      .sort()
      .join('|');
    return !seen.has(key) && seen.add(key);
  });
}
