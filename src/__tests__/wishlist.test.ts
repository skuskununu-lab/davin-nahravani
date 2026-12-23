/**
 * Merkliste (Davin 20.12.): Teile merken, und „3 Outfits damit“ setzt das gemerkte Teil wieder als echtes Shop-Teil ein.
 */
import type { Outfit, Product } from '@/services/types';
import { defaultRequest } from '@/services/types';
import {
  fitsBudget,
  MIN_REST_BUDGET,
  restBudget,
  restoreOwnAndWished,
  toggleWishList,
  WISH_NOTE,
  wishPayload,
} from '@/services/wishlist';

const product = (id: string, slot: Product['slot'], price: number, extra: Partial<Product> = {}): Product => ({
  id,
  name: { de: `Teil ${id}`, en: `Piece ${id}` },
  brand: 'B',
  slot,
  type: slot === 'shoes' ? 'loafers' : slot === 'bottom' ? 'trousers' : 'sweater',
  gender: 'men',
  colorName: { de: 'Blau', en: 'Blue' },
  colorHex: '#334455',
  fabrics: [],
  warmth: 3,
  formality: 3,
  styles: [],
  occasions: [],
  price,
  currency: 'EUR',
  tier: 'mid',
  shop: 'shop.de',
  url: `https://shop.de/${id}`,
  source: 'channel3',
  imageUrl: `https://img/${id}.jpg`,
  photoOk: true,
  ...extra,
});

it('merkt Teile (neueste zuerst) und nimmt sie beim zweiten Tippen wieder herunter', () => {
  const a = product('a', 'top', 50, { gallery: ['x', 'y'] });
  const b = product('b', 'shoes', 90);
  let list = toggleWishList([], a, 1);
  list = toggleWishList(list, b, 2);
  expect(list.map((w) => w.id)).toEqual(['b', 'a']);
  expect(list[1].gallery).toBeUndefined();
  expect(list[1].url).toBe('https://shop.de/a');
  expect(list[1].imageUrl).toBe('https://img/a.jpg');
  expect(toggleWishList(list, a).map((w) => w.id)).toEqual(['b']);
});

it('schickt das Teil ohne Foto, aber mit Hinweis an den Stylisten', () => {
  const p = wishPayload(product('a', 'top', 50));
  expect(p).not.toHaveProperty('imageUrl');
  expect(p.note).toBe(WISH_NOTE);
  expect(p.id).toBe('a');
});

it('setzt das gemerkte Teil wieder als Shop-Teil ein und rechnet den Preis neu', () => {
  const wished = product('w', 'top', 120);
  const own = { ...wished, source: 'own' as const, imageUrl: undefined };
  const outfit: Outfit = {
    id: 'o1',
    title: 'T',
    description: '',
    items: [own, product('h', 'bottom', 60), product('s', 'shoes', 80)],
    createdAt: 0,
    request: { ...defaultRequest(), maxBudget: 250 },
    generatedBy: 'gemini',
    budget: { max: 250, total: 140, ok: true },
  };
  const [o] = restoreOwnAndWished([outfit], [], [wished]);
  const top = o.items.find((p) => p.id === 'w')!;
  expect(top.source).toBe('channel3');
  expect(top.imageUrl).toBe('https://img/w.jpg');
  expect(o.budget).toEqual({ max: 250, total: 260, ok: false });
  // ohne gemerkte Teile bleibt alles, wie es war
  expect(restoreOwnAndWished([outfit], [], [])[0]).toEqual(outfit);
});

it('gibt dem Stylisten nur den Rest des Budgets, damit das ganze Outfit darin bleibt', () => {
  const pants = product('p', 'bottom', 120);
  expect(restBudget(300, [pants])).toBe(180);
  expect(restBudget(130, [pants])).toBe(MIN_REST_BUDGET); // Teil braucht fast alles
  expect(restBudget(null, [pants])).toBeNull(); // kein Limit bleibt kein Limit
  expect(restBudget(undefined, [pants])).toBeNull();
  // 120 € Hose: bei 130 € Budget läge jedes Outfit darüber → gar nicht erst bauen
  expect([130, 150, null].map((max) => fitsBudget(max, pants))).toEqual([false, true, true]);
});

it('zeigt danach wieder das echte Budget aus dem Formular, nicht den Rest', () => {
  const wished = product('w', 'bottom', 120);
  const outfit: Outfit = {
    id: 'o1',
    title: 'T',
    description: '',
    items: [{ ...wished, source: 'own' as const, imageUrl: undefined }, product('t', 'top', 70), product('s', 'shoes', 90)],
    createdAt: 0,
    request: { ...defaultRequest(), maxBudget: 180 }, // so hat der Stylist gerechnet (300 − 120)
    generatedBy: 'gemini',
    budget: { max: 180, total: 160, ok: true },
  };
  const [o] = restoreOwnAndWished([outfit], [], [wished], 300);
  expect(o.request.maxBudget).toBe(300);
  expect(o.budget).toEqual({ max: 300, total: 280, ok: true });
});
