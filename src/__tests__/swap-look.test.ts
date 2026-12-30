/**
 * Davin 25.12., Phase 8: „Alternativen müssen zum gesamten Outfit passen, den gewünschten Stil erhalten, farblich
 * harmonieren …“ und das Lernen: erst wenn sich etwas wiederholt.
 */
import { GARMENTS } from '@/data/garments';
import { alternativesFor } from '@/services/ai/engine';
import type { ProductProvider, ProductQuery } from '@/services/products/types';
import { searchSwapOptions } from '@/services/swapOptions';
import { learnFromSave, learnFromSwap, topPreferences } from '@/services/taste';
import { defaultRequest, emptyTaste, type GarmentType, type Outfit, type OutfitRequest, type Product } from '@/services/types';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const COLOR: Record<string, string> = {
  black: '#111111',
  grey: '#8A8A8A',
  red: '#C62828',
  green: '#2E7D32',
  brown: '#5B3A26',
  beige: '#D9C7A3',
};
const piece = (type: GarmentType, color: string, name: string, more: Partial<Product> = {}): Product =>
  ({
    id: `${color} ${name}`,
    slot: GARMENTS[type].slot,
    type,
    name: { de: `${color} ${name}`, en: `${color} ${name}` },
    brand: name,
    price: 100,
    currency: 'EUR',
    gender: 'men',
    source: 'channel3',
    photoOk: true,
    colorHex: COLOR[color],
    colorIds: [color],
    fabrics: [],
    styles: [],
    tier: 'mid',
    formality: 3,
    warmth: 3,
    ...more,
  }) as Product;
const look = (items: Product[], options: Product[], plan: Outfit['plan'], request: Partial<OutfitRequest> = {}): Outfit =>
  ({
    id: 'o',
    items,
    options: { [options[0].slot]: options },
    plan,
    request: { ...defaultRequest(), gender: 'men', ...request },
  }) as Outfit;
const ids = (list: Product[]) => list.map((p) => p.id);

const chinos = piece('trousers', 'grey', 'pleated wool trousers');
const knit = piece('sweater', 'beige', 'cashmere sweater');
const loafers = piece('loafers', 'brown', 'suede loafers');
const PLAN = {
  top: { type: 'sweater', query: "men's beige cashmere sweater" },
  bottom: { type: 'trousers', query: "men's grey pleated wool trousers" },
  shoes: { type: 'loafers', query: "men's brown suede loafers" },
} as const;

describe('Tauschen mit Blick auf das ganze Outfit', () => {
  it('Hose tauschen: der geplante Stil zuerst, die Reihenfolge des Shops zählt kaum', () => {
    const jogger = piece('trousers', 'grey', 'jogging sweatpants');
    const cargo = piece('trousers', 'green', 'cargo trousers');
    const wool = piece('trousers', 'grey', 'wool trousers with pleats');
    const list = alternativesFor(chinos, look([knit, chinos, loafers], [jogger, cargo, wool], PLAN));
    expect(list[0]).toBe(wool);
  });

  it('was sich mit einem anderen Teil beißt, wird gar nicht angeboten', () => {
    const top = piece('sweater', 'red', 'wool sweater');
    const items = [top, chinos, loafers];
    const plan = { ...PLAN, top: { type: 'sweater', query: "men's red wool sweater" } } as const;
    const list = alternativesFor(
      chinos,
      look(items, [piece('trousers', 'green', 'wool trousers'), piece('trousers', 'black', 'wool trousers')], plan),
    );
    expect(ids(list)).toEqual(['black wool trousers']);
  });

  it('ein mutiger Stil aus dem Plan bleibt erhalten', () => {
    const jeans = piece('jeans', 'black', 'skinny jeans');
    const jacket = piece('jacket', 'black', 'studded leather jacket');
    const plan = {
      outer: { type: 'jacket', query: "men's black studded leather jacket" },
      bottom: { type: 'jeans', query: "men's black skinny jeans" },
    } as const;
    const list = alternativesFor(
      jacket,
      look(
        [jacket, jeans],
        [piece('jacket', 'black', 'cotton jacket'), piece('jacket', 'black', 'leather jacket with studs')],
        plan,
      ),
    );
    expect(list[0].id).toBe('black leather jacket with studs');
  });

  it('Budget, No-Go-Farbe und ausverkaufte Teile bleiben hart; ähnliche Preisklasse zuerst', () => {
    const same = piece('trousers', 'black', 'wool trousers one', { price: 110 });
    const cheap = piece('trousers', 'black', 'wool trousers two', { price: 15 });
    const options = [
      cheap,
      same,
      piece('trousers', 'black', 'wool trousers three', { price: 400 }),
      piece('trousers', 'brown', 'wool trousers four'),
      piece('trousers', 'black', 'wool trousers five', { soldOut: true }),
    ];
    const outfit = look([knit, chinos, loafers], options, PLAN, {
      maxBudget: 350,
      preferences: { avoidColors: ['brown'] } as OutfitRequest['preferences'],
    });
    expect(ids(alternativesFor(chinos, outfit))).toEqual([same.id, cheap.id]);
  });

  it('nachgeladene Auswahl: gleiche Zahl Suchen, aber im geplanten Stil', async () => {
    const asked: ProductQuery[] = [];
    const provider = {
      id: 'channel3',
      search: async (q: ProductQuery) => (
        asked.push(q),
        ['one', 'two', 'three', 'four'].map((n) => piece('loafers', 'black', `suede loafers ${n}`))
      ),
    };
    const outfit = look([knit, chinos, loafers], [loafers], PLAN);
    await searchSwapOptions(outfit, loafers, provider as unknown as ProductProvider);
    expect(asked.map((q) => q.text)).toEqual(["men's suede loafers"]);
  });
});

describe('Lernen erst, wenn sich etwas wiederholt', () => {
  const swap = (t = emptyTaste()) => learnFromSwap(t, piece('trousers', 'green', 'a'), piece('trousers', 'black', 'b'));
  it('ein Tausch sagt noch nichts, zweimal dasselbe schon', () => {
    const once = topPreferences(swap());
    expect(once.avoidColors).toEqual([]);
    expect(once.colors).toEqual([]);
    expect(once.brands).toEqual([]);
    const twice = topPreferences(swap(swap()));
    expect(twice.avoidColors).toEqual(['green']);
    expect(twice.colors).toEqual(['black']);
  });
  it('bewusst Gespeichertes zählt weiter sofort', () => {
    expect(topPreferences(learnFromSave(emptyTaste(), [knit]))).toMatchObject({
      colors: ['beige'],
      brands: ['cashmere sweater'],
      types: ['sweater'],
    });
  });
});
