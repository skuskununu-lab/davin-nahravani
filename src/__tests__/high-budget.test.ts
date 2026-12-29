/** Sehr hohe Budgets (Davin 28.12.: „ja“ zu passend teureren Teilen bei 18.000 bis 27.000 €) */
import { GARMENTS } from '@/data/garments';
import { slotAim } from '@/services/products/budget';
import { emptyDiag, fulfillPlans, normalizePieces } from '@/services/products/fulfill';
import { wrongKind } from '@/services/products/pieceKind';
import { priceFloorStep, priceStep, searchMax, searchMin, type ProductQuery } from '@/services/products/types';
import { normalizeRequest, type GarmentType, type Product, type Slot } from '@/services/types';

const LOOK: GarmentType[] = ['coat', 'sweater', 'trousers', 'loafers'];
const CLOTHES: Slot[] = ['outer', 'top', 'bottom', 'shoes'];
const piece = (type: GarmentType, query = `men's ${type}`) => ({ slot: GARMENTS[type].slot, type, query, maxPrice: null });
const plan = (types: GarmentType[], look = 0) => ({
  title: `Look ${look}`,
  description: '',
  pieces: types.map((type) => piece(type, `men's ${type} ${look}`)),
});
const request = (maxBudget: number) => normalizeRequest({ gender: 'men', maxBudget, temperature: 5 });
const pricesOf = (maxBudget: number, types: GarmentType[]) => normalizePieces(plan(types), { request: request(maxBudget) });

const item = (id: string, type: GarmentType, price: number): Product =>
  ({
    id,
    type,
    slot: GARMENTS[type].slot,
    price,
    gender: 'men',
    name: { de: `${type} ${id}`, en: `${type} ${id}` },
    colorName: { de: 'Schwarz', en: 'Black' },
    colorHex: '#222222',
    fabrics: [],
    styles: [],
    occasions: [],
    brand: `Prada Mx${id.replace(/\d/g, (d) => 'abcdefghij'[+d]).replace(/[^a-z]/gi, '')}x`,
    source: 'live',
    tier: 'luxury',
    url: `https://shop.example/p/${id}`,
    imageUrl: `https://shop.example/${id}.jpg`,
  }) as unknown as Product;

/** drei Outfits; `prices` sagt, was es im Katalog gibt. Jedes Foto besteht die Prüfung */
async function run(maxBudget: number, looks: GarmentType[][], prices: Partial<Record<GarmentType, number[]>>) {
  const asked: ProductQuery[] = [];
  const provider = {
    id: 'channel3' as const,
    search: async (q: ProductQuery) => {
      asked.push(q);
      const found = (prices[q.type!] ?? []).map((v, i) => item(`${q.type}${i}`, q.type!, v));
      return found.filter((p) => p.price >= (searchMin(q) ?? 0) && p.price <= (searchMax(q) ?? Infinity));
    },
    pickPhotos: async (list: Product[]) => new Map(list.map((p) => [p.id, `geprueft-${p.id}`])),
  };
  const out = await fulfillPlans(looks.map(plan), {
    request: request(maxBudget),
    provider: provider as never,
    locale: 'de',
    generatedBy: 'gemini',
    diag: emptyDiag(),
    onOutfit: () => undefined,
  });
  return { asked, out };
}
const three = (...extra: GarmentType[]) => [0, 1, 2].map(() => [...LOOK, ...extra]);
const REST = {
  sweater: [2100, 2400, 2900, 3300, 3900, 4600],
  trousers: [1050, 1500, 1900, 2100],
  loafers: [1600, 1900, 2300, 2600],
};

describe('Mindestpreise über 15.000 €', () => {
  const budgets = [15500, 16000, 18000, 20000, 27000, 30000, 50000, 100000, 500000];
  test.each(budgets)('%i €: alle Teile zusammen mindestens 70 %% vom Budget, mit und ohne Uhr', (max) => {
    [LOOK, [...LOOK, 'watch'], ['sweater', 'trousers', 'loafers', 'watch'], ['watch']].forEach((types) => {
      const pieces = pricesOf(max, types as GarmentType[]);
      const lowest = pieces.reduce((sum, p) => sum + searchMin(p)!, 0);
      expect(lowest).toBeGreaterThanOrEqual(max * 0.7);
      expect(lowest).toBeLessThanOrEqual(max * 0.85);
      pieces.forEach((p) => {
        expect(p.maxPrice!).toBeGreaterThan(p.minPrice!);
        expect(p.maxPrice!).toBeLessThanOrEqual(max);
      });
      // kosten alle ungefähr den Wunschpreis, liegt das Outfit knapp unter dem Budget
      const aim = pieces.reduce((sum, p) => sum + p.aimPrice!, 0);
      expect(aim).toBeGreaterThan(max * 0.85);
      expect(aim).toBeLessThanOrEqual(max);
    });
  });
  test('die Beispiele aus dem Vorschlag', () => {
    const low = (max: number, ...extra: GarmentType[]) => pricesOf(max, [...LOOK, ...extra]).map((p) => p.minPrice);
    expect(low(18000)).toEqual([8500, 2000, 1000, 1500]);
    expect(low(27000)).toEqual([13500, 3000, 1000, 1500]);
    expect(low(18000, 'watch')).toEqual([6000, 2000, 1000, 1500, 2208]);
    expect(low(27000, 'watch')).toEqual([6000, 2000, 1000, 1500, 8832]);
  });
  test('mit Uhr verteilt sich das Geld für die Kleidung wie ohne Uhr bei 15.000 €', () => {
    const aims = pricesOf(27000, [...LOOK, 'watch'])
      .slice(0, 4)
      .map((p) => p.aimPrice);
    expect(aims).toEqual(CLOTHES.map((s) => slotAim(s, CLOTHES, { maxBudget: 15000 })));
    expect(aims).toEqual([6716, 2760, 2024, 2300]);
  });
  test('bis 15.000 € bleibt alles, wie es war', () => {
    [300, 3000, 10000, 15000].forEach((max) =>
      pricesOf(max, [...LOOK, 'watch']).forEach((p) => {
        expect(p.exactPrice).toBeUndefined();
        expect(searchMin(p)).toBe(p.minPrice ? priceFloorStep(p.minPrice) : null);
        expect(searchMax(p)).toBe(priceStep(p.maxPrice!));
      }),
    );
    expect(pricesOf(10000, [...LOOK, 'watch'])[0]).toMatchObject({ aimPrice: 2831, maxPrice: 4615 });
  });
});

describe('Suche über 15.000 €', () => {
  test('genug teure Mäntel und Uhren: drei Outfits nah am Budget, für die Uhr nur eine Suche', async () => {
    const coat = [6100, 6600, 7200, 7900, 8800, 9600];
    const { asked, out } = await run(18000, three('watch'), { ...REST, coat, watch: [2300, 2600, 2900, 3300, 3800, 4200] });
    expect(out).toHaveLength(3);
    out.forEach((o) => expect(o.budget).toMatchObject({ ok: true }));
    out.forEach((o) => expect(o.budget!.total).toBeGreaterThanOrEqual(18000 * 0.7));
    expect(asked.filter((q) => q.type === 'watch')).toHaveLength(1);
    expect(asked.filter((q) => q.type === 'coat').every((q) => q.minPrice === 6000)).toBe(true);
  });
  test('kaum teure Mäntel: die App sucht ab dem halben Mindestpreis nach und findet trotzdem drei Outfits', async () => {
    const { asked, out } = await run(18000, three(), { ...REST, coat: [8700, 7300, 6900, 6400] });
    expect(asked.filter((q) => q.type === 'coat').map((q) => q.minPrice)).toContain(4250);
    expect(out).toHaveLength(3);
    out.forEach((o) => expect(o.budget!.total).toBeGreaterThanOrEqual(18000 * 0.7));
  });
  test('plant die KI nur in einem Outfit eine Uhr, bekommen alle drei Preise mit Uhr', async () => {
    const coat = [6100, 6600, 7200, 7900];
    const looks = [[...LOOK, 'watch'], LOOK, LOOK] as GarmentType[][];
    const { asked, out } = await run(27000, looks, { ...REST, coat, watch: [9000, 9900, 11000, 12500] });
    expect(asked.filter((q) => q.type === 'coat').map((q) => q.minPrice)).not.toContain(13500);
    expect(out.map((o) => o.items.filter((p) => p.type === 'watch').length)).toEqual([1, 1, 1]);
  });
});

test('gemeinsame Nachsuche: jedes Teil zeigt genau das geprüfte Foto, und keins wird zweimal geprüft', async () => {
  // die geplanten Mäntel bestehen die Foto-Prüfung nicht: alle drei Outfits holen sich Ersatz aus derselben Suche
  const checked: string[] = [];
  const provider = {
    id: 'channel3' as const,
    search: async (q: ProductQuery) => {
      if (q.type !== 'coat') return [0, 1, 2, 3].map((i) => item(`${q.type}${i}`, q.type!, 80 + i));
      const planned = /coat \d$/.test(q.text!);
      return Array.from({ length: planned ? 3 : 12 }, (_, i) => item(`${planned ? 'alt' : 'neu'}${i}`, 'coat', 150 + i));
    },
    pickPhotos: async (list: Product[]) => {
      checked.push(...list.map((p) => p.id));
      return new Map(list.map((p) => [p.id, /^(?:alt\d|neu[0-3])$/.test(p.id) ? null : `geprueft-${p.id}`]));
    },
  };
  const out = await fulfillPlans(
    [0, 1, 2].map((look) => plan(LOOK, look)),
    {
      request: request(500),
      provider: provider as never,
      locale: 'de',
      generatedBy: 'gemini',
    },
  );
  const items = out.flatMap((o) => o.items);
  expect(items.filter((p) => p.type === 'coat').length).toBeGreaterThan(1);
  items.forEach((p) => expect(p.imageUrl).toBe(`geprueft-${p.id}`));
  expect(new Set(checked).size).toBe(checked.length);
});

describe('ein Outfit passt nur im Preis, nicht im Stil (Davin 29.12.)', () => {
  const PRICE = { coat: 130, sweater: 130, trousers: 90, loafers: 90 } as Record<string, number>;
  const NAME = { coat: 'Wool Coat', trousers: 'Checked Suit Trousers', loafers: 'Leather Loafers' } as Record<string, string>;
  const named = (p: Product, name: string, brand: string) => ({ ...p, brand, name: { de: name, en: name } });
  /** vom geplanten Pullover gibt es zwei schöne und einen Tarn-Hoodie, die einfachere Suche zeigt zuerst sechs am Model */
  const outfits = async (looks: number, onOutfit?: () => void) => {
    const simpler: ProductQuery[] = [];
    const provider = {
      id: 'channel3' as const,
      search: async (q: ProductQuery) => {
        const all = ['Alfa', 'Bravo', 'Charlie'].map((brand, i) =>
          named(item(`${q.type}${i}`, q.type!, (PRICE[q.type!] ?? 130) + i), NAME[q.type!] ?? 'Wool Sweater', brand),
        );
        if (/ \d$/.test(q.text!))
          return q.type === 'sweater' ? [...all.slice(0, 2), named(all[2], 'Camouflage Jogging Hoodie', 'Charlie')] : all;
        simpler.push(q);
        if (q.type !== 'sweater') return all;
        const more = 'abcdef'.split('').map((id) => item(`amModel${id}`, 'sweater', 135));
        return [...more, item('neu', 'sweater', 140)];
      },
      pickPhotos: async (list: Product[]) => new Map(list.map((p) => [p.id, /^amModel/.test(p.id) ? null : `geprueft-${p.id}`])),
    };
    const out = await fulfillPlans(
      Array.from({ length: looks }, (_, look) => plan(LOOK, look)),
      { request: request(500), provider: provider as never, locale: 'de', generatedBy: 'gemini', onOutfit },
    );
    return { out, simpler };
  };

  test('zwei stehen, das dritte fehlt: einmal nachsuchen, dann sind es drei, keins über dem Budget', async () => {
    const { out, simpler } = await outfits(3, () => undefined);
    // nur der Pullover wird noch einmal gesucht, so teuer, wie es das Budget zulässt
    expect(simpler.at(-1)).toMatchObject({ type: 'sweater', maxPrice: 186 });
    expect(out).toHaveLength(3);
    expect(out.flatMap((o) => o.items.map((p) => p.id))).toEqual(expect.arrayContaining(['sweater0', 'sweater1', 'neu']));
    out.forEach((o) => expect(o.items.reduce((sum, p) => sum + p.price, 0)).toBeLessThanOrEqual(500));
  });
  test('ein einzelnes Outfit (z. B. Outfit des Tages) sucht nicht unnötig nach', async () => {
    const { out, simpler } = await outfits(1);
    expect(out).toHaveLength(1);
    expect(simpler).toHaveLength(0);
  });
});

describe('falsche Treffer', () => {
  const wrong = (type: GarmentType, name: string) => wrongKind({ slot: GARMENTS[type].slot, type, name: { de: name, en: name } });
  test.each(['Leather Handbag', 'Suede Tote', 'Crossbodybag aus Leder', 'Evening Clutch', 'Lederrucksack'])(
    'keine Tasche bei den Schuhen: %s',
    (name) => expect(wrong('loafers', name)).toBe(true),
  );
  test.each(['Baguette Leather Loafers', 'Horsebit Loafer', 'Penny Loafer mit Tasche am Schaft'])(
    'ein Schuh bleibt: %s',
    (name) => expect(wrong('loafers', name)).toBe(false),
  );
  test.each([
    'Datejust 41 Aftermarket Diamond Dial',
    'Customized Royal Oak',
    'Submariner Iced Out',
    'Rolex umgebaut',
    'Seiko Mod',
  ])('keine umgebaute Uhr: %s', (name) => expect(wrong('watch', name)).toBe(true));
  test.each(['Tank Must Automatik', 'Speedmaster Moonwatch, Mod. 310.30', 'Reverso Classic'])(
    'eine echte Uhr bleibt: %s',
    (name) => expect(wrong('watch', name)).toBe(false),
  );
});
