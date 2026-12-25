/**
 * Merkliste (Davin 20.12.): Teile merken, und „3 Outfits damit“ setzt das gemerkte Teil wieder als echtes Shop-Teil ein.
 */
import type { Outfit, Product } from '@/services/types';
import { defaultRequest } from '@/services/types';
import {
  MIN_REST_BUDGET,
  nowFitting,
  restBudget,
  restoreOwnAndWished,
  togglePick,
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
});

it('mehrere Teile antippen: je Bereich eins, nochmal antippen nimmt es wieder heraus', () => {
  const list = [product('jacke', 'outer', 90), product('schuh1', 'shoes', 80), product('schuh2', 'shoes', 70)];
  const pick = (...ids: string[]) =>
    ids.reduce<string[]>(
      (picked, id) =>
        togglePick(
          picked,
          list.find((p) => p.id === id)!,
          list,
        ),
      [],
    );
  expect(pick('jacke', 'schuh1')).toEqual(['jacke', 'schuh1']);
  expect(pick('jacke', 'schuh1', 'schuh2')).toEqual(['jacke', 'schuh2']);
  expect(pick('jacke', 'schuh1', 'jacke')).toEqual(['schuh1']);
});

it('sind alle Teile vorgegeben, kommt dasselbe Outfit nur einmal', () => {
  const wished = [product('t', 'top', 70), product('h', 'bottom', 60), product('s', 'shoes', 90)];
  const same = (id: string): Outfit => ({
    id,
    title: id,
    description: '',
    items: wished.map((p) => ({ ...p, source: 'own' as const })),
    createdAt: 0,
    request: defaultRequest(),
    generatedBy: 'gemini',
  });
  expect(restoreOwnAndWished([same('a'), same('b'), same('c')], [], wished).map((o) => o.id)).toEqual(['a']);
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

describe('mehr Budget: welche gezeigten Outfits bleiben (Mac-Prüfung 25.12.)', () => {
  const over = (id: string, price: number, max = 100): Outfit =>
    ({
      id,
      items: [product(id, 'top', price)],
      request: { ...defaultRequest(), maxBudget: max },
      budget: { max, total: price, ok: price <= max },
    }) as unknown as Outfit;

  it('nur die, die jetzt ins Budget passen, mit dem neuen Budget', () => {
    const [kept, ...more] = nowFitting([over('a', 163.77), over('b', 110.56)], 111);
    expect(more).toEqual([]);
    expect([kept.id, kept.budget, kept.request.maxBudget]).toEqual(['b', { max: 111, total: 110.56, ok: true }, 111]);
  });

  it('weit unter dem neuen Budget, vorher schon im Budget oder mehr als zwei: neu suchen', () => {
    expect(nowFitting([over('a', 110)], 400)).toEqual([]);
    expect(nowFitting([over('a', 90)], 111)).toEqual([]);
    expect(
      nowFitting(
        ['a', 'b', 'c'].map((id) => over(id, 110)),
        120,
      ).map((o) => o.id),
    ).toEqual(['a', 'b']);
  });
});
