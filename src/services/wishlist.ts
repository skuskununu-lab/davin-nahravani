/**
 * Merkliste für einzelne Teile (Davin 20.12.): reine Hilfsfunktionen (getestet).
 * „3 Outfits damit“ schickt das Teil wie ein eigenes Teil an den Stylisten (ohne Foto, kostet nichts extra)
 * und setzt es danach wieder als echtes Shop-Teil ein (Foto, Link, Preis).
 */
import type { OwnItemPayload } from '@/services/ai/protocol';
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
  const { imageUrl: _img, gallery: _gallery, ...rest } = p;
  return { ...rest, note: WISH_NOTE };
}

/** Gesamtpreis/Budget neu rechnen (wie beim Tauschen) – eigene Teile zählen nicht mit */
export function withBudget(o: Outfit): Outfit {
  const total = o.items.filter((p) => p.source !== 'own').reduce((sum, p) => sum + p.price, 0);
  return o.request.maxBudget ? { ...o, budget: { max: o.request.maxBudget, total, ok: total <= o.request.maxBudget } } : o;
}

/** Eigene Teile bekommen ihr Foto vom Handy zurück, gemerkte Teile werden wieder echte Shop-Teile. */
export function restoreOwnAndWished(outfits: Outfit[], wardrobe: Product[], wished: Product[]): Outfit[] {
  return outfits.map((o) => {
    const items = o.items.map((p) =>
      p.source === 'own' ? (wardrobe.find((w) => w.id === p.id) ?? wished.find((w) => w.id === p.id) ?? p) : p,
    );
    const next = { ...o, items };
    return wished.some((w) => items.some((p) => p.id === w.id)) ? withBudget(next) : next;
  });
}
