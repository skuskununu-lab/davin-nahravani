/**
 * Davin 26.12.: „Wurde gerade nur ein Pullover angezeigt, obwohl das Wetter Winter ist.“ Bei Kälte und Regen gehört zu
 * jedem Outfit eine Jacke, im Sommer nicht. Ohne KI-Aufruf.
 */
import { askStylist } from '@/services/ai';
import { finishPlan } from '@/services/ai/claude-stylist.server';
import { needsJacket } from '@/services/ai/engine';
import { trendPlan } from '@/services/ai/plan';
import { toShown } from '@/services/ai/shown';
import { buildClosetOutfits } from '@/services/closet';
import { liveDailyOutfit } from '@/services/daily';
import { demoProvider } from '@/services/products';
import { outfitTotal } from '@/services/products/budget';
import { emptyDiag, fulfillInBudget } from '@/services/products/fulfill';
import type { ProductProvider, ProductQuery } from '@/services/products/types';
import { seasonTemperature } from '@/services/weather';
import { COLORS } from '@/data/catalog';
import { fabricsInText } from '@/data/fabrics';
import { GARMENTS } from '@/data/garments';
import { TRENDS } from '@/data/trends';
import {
  defaultRequest,
  normalizeRequest,
  type StyleId,
  type GarmentType,
  type Outfit,
  type OutfitRequest,
  type Product,
  type WardrobeItem,
} from '@/services/types';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/utils/keyedImage', () => ({
  keyedImageUri: async () => 'data:image/png;base64,AA',
  isUncuttable: () => false,
  isCropped: () => false,
}));

const base = (over: Partial<OutfitRequest> = {}) => normalizeRequest({ ...defaultRequest(), gender: 'men', ...over });
const hasOuter = (list: { slot: string }[]) => list.some((p) => p.slot === 'outer');

describe('Wetter ohne Standort', () => {
  it('die Jahreszeit zählt', () => {
    const at = (month: number) => seasonTemperature(new Date(2026, month - 1, 15));
    expect([12, 1, 2, 4, 7, 10].map(at)).toEqual([5, 4, 5, 12, 21, 12]);
  });

  it('eine Jacke muss sein bei Kälte und bei Regen, solange es nicht warm ist', () => {
    const at = (temperature: number | null, rain = false, over = {}) => needsJacket(base({ temperature, rain, ...over }));
    expect([at(-5), at(5), at(14), at(16, true)]).toEqual([true, true, true, true]);
    expect([at(16), at(24), at(26, true), at(null)]).toEqual([false, false, false, false]);
    expect(at(0, false, { exclude: ['jacket', 'coat', 'blazer'] })).toBe(false);
  });
});

type Asked = { type: GarmentType; query: string; maxPrice: number | null };
const piece = (type: GarmentType, query: string): Asked => ({ type, query: `men's ${query}`, maxPrice: null });
const casual = [piece('hoodie', 'grey hoodie'), piece('jeans', 'blue jeans'), piece('sneakers', 'white sneakers')];
const smart = [
  piece('sweater', 'navy merino sweater'),
  piece('trousers', 'grey wool trousers'),
  piece('loafers', 'brown loafers'),
];
/** die KI hat zweimal die Jacke vergessen */
const forgot = [casual, smart, [...smart, piece('coat', 'camel wool coat')]];

async function plan(over: Partial<OutfitRequest>, extra: object = {}, outfits = forgot, answer: object = {}) {
  const request = base(over);
  const out = {
    reply: '',
    suggestions: [],
    outfits: outfits.map((pieces, i) => ({ title: `Look ${i}`, description: '', pieces })),
    ...answer,
  };
  const res = await finishPlan(
    out as never,
    { locale: 'de', request, ...extra },
    request,
    { ...demoProvider, defer: true },
    'gemini',
  );
  const { plans } = res.deferred!;
  return { plans, request: res.request, outer: plans.map((p) => p.pieces.find((x) => x.slot === 'outer')?.query) };
}

describe('Plan der KI', () => {
  it('vergessene Jacke kommt dazu, passend zum Look und zum Wetter; die geplante bleibt', async () => {
    const camel = "men's camel wool coat";
    expect((await plan({ temperature: 3 })).outer).toEqual(["men's warm padded jacket", "men's warm wool coat", camel]);
    expect((await plan({ temperature: 13, rain: true })).outer).toEqual(["men's rain jacket", "men's trench coat", camel]);
  });

  it('im Sommer nicht, auch nicht bei Regen', async () => {
    expect((await plan({ temperature: 27 }, {}, [casual])).outer).toEqual([undefined]);
    expect((await plan({ temperature: 27, rain: true }, {}, [casual])).outer).toEqual([undefined]);
  });

  it('nicht gegen den Willen der Person', async () => {
    const none = [undefined, undefined];
    const two = [casual, smart];
    expect((await plan({ temperature: 3 }, { message: 'ohne Jacke bitte' }, two)).outer).toEqual(none);
    expect((await plan({ temperature: 3, extra: 'ich will keine Jacke' }, {}, two)).outer).toEqual(none);
    expect((await plan({ temperature: 3, exclude: ['coat', 'jacket', 'blazer'] }, {}, two)).outer).toEqual(none);
    expect((await plan({ temperature: 3, exclude: ['coat'] }, {}, two)).outer).toEqual(Array(2).fill("men's warm padded jacket"));
  });

  it('„andere Schuhe“ zu einem gezeigten Outfit: es kommt nichts dazu', async () => {
    const top = item('sweater', 'Navy Sweater', 40, 'navy');
    const shown = {
      id: 'a',
      title: 'A',
      description: '',
      items: [top],
      createdAt: 1,
      generatedBy: 'gemini',
      request: base(),
    } as Outfit;
    const kept = [{ ...piece('sweater', ''), query: 's1' }, casual[1], casual[2]];
    const { outer } = await plan({ temperature: 3 }, { message: 'andere Schuhe', shown: toShown([shown]) }, [kept]);
    expect(outer).toEqual([undefined]);
  });

  it('im Chat vergisst die App das Wetter nicht, wenn die KI keins nennt', async () => {
    const said = (temperature: number | null) => ({ updatedRequest: { ...base({ temperature }), priceLevel: null } });
    expect((await plan({ temperature: 3 }, { message: 'etwas schicker' }, forgot, said(null))).request.temperature).toBe(3);
    expect((await plan({ temperature: 20 }, { message: 'für den Winter' }, forgot, said(0))).request.temperature).toBe(0);
  });
});

it('Plan ohne KI (Outfit des Tages): in jedem Stil eine warme Jacke im Winter, keine dicke im Frühling', () => {
  for (const style of Object.keys(TRENDS) as StyleId[])
    for (let seed = 0; seed < 25; seed++) {
      const texts = (over: Partial<OutfitRequest>) =>
        trendPlan(base({ styles: [style], ...over }), { locale: 'de', seed }).map(
          (p) => p.pieces.find((x) => x.slot === 'outer')?.query,
        );
      texts({ temperature: 2 }).forEach((t) =>
        expect(t).toMatch(
          /Wollmantel|Mantel|Gesteppte|Wachsjacke|Puffer|Bomber|Steppjacke|Winterjacke|Lammfell|Wildleder|Lederjacke|Asymmetrische/,
        ),
      );
      texts({ temperature: 2 }).forEach((t) => expect(t).not.toMatch(/Blazer|Trench|Denim|Overshirt|Windbreaker|Strickjacke/));
      texts({ temperature: 15 }).forEach((t) => expect(t).not.toMatch(/Winterjacke|Lammfell|Puffer/));
      expect(texts({ temperature: 24 }).some(Boolean)).toBe(false);
    }
});

let n = 0;
function item(type: GarmentType, name: string, price: number, color = 'black', brand = 'Marke'): Product {
  return {
    id: `p${n++}`,
    slot: GARMENTS[type].slot,
    type,
    gender: 'men',
    name: { de: name, en: name },
    brand,
    colorHex: COLORS[color].hex,
    colorName: COLORS[color].name,
    fabrics: fabricsInText(name),
    warmth: 3,
    formality: 3,
    styles: [],
    occasions: [],
    tier: 'mid',
    price,
    currency: 'EUR',
    shop: 'shop.example',
    source: 'channel3',
    url: 'https://shop.example/x',
    imageUrl: `https://img.example/${n}.jpg`,
  } as Product;
}
const models = (count: number, type: GarmentType, name: string, price: number, color?: string) =>
  ['Milano', 'Oslo', 'Porto', 'Lyon', 'Turin'].slice(0, count).map((m, i) => item(type, `${m} ${name}`, price + i, color, m));
const basics = () => [
  ...models(4, 'sweater', 'Navy Merino Sweater', 40, 'navy'),
  ...models(4, 'trousers', 'Grey Wool Trousers', 50, 'grey'),
  ...models(4, 'loafers', 'Brown Loafers', 60, 'brown'),
];
/** Laden; `noPhoto`: diese Teile haben kein Foto, das die Prüfung durchlässt */
function shop(stock: Product[], noPhoto: (p: Product) => boolean = () => false) {
  const asked: ProductQuery[] = [];
  const provider: ProductProvider = {
    id: 'channel3',
    async search(q) {
      asked.push(q);
      const right = stock.filter(
        (p) => p.type === q.type && (!q.maxPrice || p.price <= q.maxPrice) && p.price >= (q.minPrice ?? 0),
      );
      // „warm wool coat“ findet nur Mäntel aus Wolle, „coat“ alle
      return right.filter((p) => p.slot !== 'outer' || !/wool/.test(q.text ?? '') || /Wool/.test(p.name.en));
    },
    async pickPhotos(list) {
      return new Map(list.map((p) => [p.id, noPhoto(p) ? null : (p.imageUrl ?? null)]));
    },
  };
  return { asked, provider };
}
const looksOf = async (stock: Product[], over: Partial<OutfitRequest> = {}, noPhoto?: (p: Product) => boolean) => {
  const { plans, request } = await plan({ temperature: 2, ...over }, {}, [smart, smart, smart]);
  const { provider, asked } = shop(stock, noPhoto);
  const diag = emptyDiag();
  const looks = await fulfillInBudget(plans, {
    request,
    provider,
    diag,
    locale: 'de',
    generatedBy: 'gemini',
    usePlanText: true,
    extraShoes: false,
  });
  return { looks, asked, diag };
};

describe('Outfits im Winter', () => {
  it('drei Outfits, jedes mit einer eigenen Jacke', async () => {
    const { looks } = await looksOf([...basics(), ...models(4, 'coat', 'Wool Coat', 120)]);
    expect(looks).toHaveLength(3);
    expect(new Set(looks.map((o) => o.items.find((p) => p.slot === 'outer')?.id)).size).toBe(3);
  });

  it('die gefundenen Mäntel haben kein gutes Foto: es wird nachgesucht, trotzdem drei Outfits mit Mantel', async () => {
    const stock = [...basics(), ...models(4, 'coat', 'Wool Coat', 120), ...models(4, 'coat', 'Down Coat', 130, 'navy')];
    const { looks, asked } = await looksOf(stock, {}, (p) => /Wool Coat/.test(p.name.en));
    expect(looks).toHaveLength(3);
    looks.forEach((o) => expect(o.items.find((p) => p.slot === 'outer')?.name.en).toMatch(/Down Coat/));
    expect(asked.length).toBeLessThanOrEqual(12);
  });

  it('nur ein Mantel zu haben: lieber ein Outfit mit als drei, von denen zwei keinen haben', async () => {
    const { looks, diag } = await looksOf([...basics(), ...models(1, 'coat', 'Wool Coat', 120)]);
    expect(looks.map((o) => hasOuter(o.items))).toEqual([true]);
    expect(diag.fewPieces).toBe(true);
  });

  it('gar kein Mantel zu haben: Outfits ohne, statt gar keins', async () => {
    const { looks, diag, asked } = await looksOf(basics());
    expect(looks.map((o) => hasOuter(o.items))).toEqual([false, false, false]);
    expect(diag.fewPieces).toBeUndefined();
    expect(new Set(asked.map((q) => JSON.stringify(q))).size).toBe(asked.length);
  });

  it('das Budget gilt weiter, auch mit Mantel', async () => {
    const stock = [...basics(), ...models(4, 'coat', 'Wool Coat', 90)];
    const { looks } = await looksOf(stock, { maxBudget: 300 });
    expect(looks).toHaveLength(3);
    looks.forEach((o) => expect([hasOuter(o.items), outfitTotal(o.items) <= 300]).toEqual([true, true]));
    // Mantel nur zu teuer: ohne ihn, nie über dem Budget
    const dear = await looksOf([...basics(), ...models(4, 'coat', 'Wool Coat', 900)], { maxBudget: 200 });
    dear.looks.forEach((o) => expect(outfitTotal(o.items)).toBeLessThanOrEqual(200));
    expect(dear.looks.length).toBeGreaterThan(0);
  });

  it('im Sommer wird keine Jacke gesucht', async () => {
    const { looks, asked } = await looksOf([...basics(), ...models(4, 'coat', 'Wool Coat', 120)], { temperature: 26 });
    expect(looks).toHaveLength(3);
    expect(hasOuter(asked)).toBe(false);
  });
});

describe('Die App sagt es dazu', () => {
  const realFetch = global.fetch;
  afterEach(() => (global.fetch = realFetch));
  const round = async (stock: Product[]) => {
    const { plans, request } = await plan({ temperature: 2 }, {}, [smart, smart, smart]);
    const { provider } = shop(stock);
    const data = { mode: 'gemini', products: 'channel3', reply: '', request, outfits: [], suggestions: [] };
    global.fetch = (async (url: string, init?: { body?: string }) => {
      const body = JSON.parse(init?.body ?? '{}');
      if (String(url).includes('stylist'))
        return Response.json({ ...data, deferred: { plans, usePlanText: true, replyBase: '' } });
      if (String(url).includes('search')) return Response.json({ products: await provider.search(body.query) });
      if (String(url).includes('photo-check'))
        return Response.json({ results: Object.fromEntries(body.products.map((p: Product) => [p.id, p.imageUrl])) });
      return new Response('', { status: 404 });
    }) as typeof fetch;
    return askStylist({ locale: 'de', request });
  };
  it('keine Jacke gefunden: steht ehrlich da; mit Jacke steht nichts da', async () => {
    const without = await round(basics());
    expect(without.outfits.length).toBeGreaterThan(0);
    expect(without.notice).toMatch(/^Eine passende Jacke habe ich dafür gerade nicht gefunden\./);
    expect((await round([...basics(), ...models(4, 'coat', 'Wool Coat', 120)])).notice).toBeUndefined();
  });

  const daily = (products: Product[], day: string) => {
    const { provider } = shop(products);
    global.fetch = (async (url: string, init?: { body?: string }) => {
      const body = JSON.parse(init?.body ?? '{}');
      if (String(url).includes('search')) return Response.json({ products: await provider.search(body.query) });
      if (String(url).includes('photo-check'))
        return Response.json({ results: Object.fromEntries(body.products.map((p: Product) => [p.id, p.imageUrl])) });
      return Response.json({ outfits: [] });
    }) as typeof fetch;
    const temperature = seasonTemperature(new Date(2026, 11, 26));
    return liveDailyOutfit(base({ temperature, styles: ['oldmoney'] }), 'de', day);
  };
  it('Outfit des Tages im Winter: mit Jacke; gibt es gar keine, kommt es trotzdem', async () => {
    const without = await daily(basics(), '2026-12-25');
    expect(without!.items.map((p) => p.slot)).toEqual(expect.arrayContaining(['top', 'bottom', 'shoes']));
    const coats = [...models(4, 'coat', 'Wollmantel Wool', 120), ...models(4, 'jacket', 'Winterjacke', 120)];
    expect(hasOuter((await daily([...basics(), ...coats], '2026-12-26'))!.items)).toBe(true);
  });

  it('Outfits aus dem Schrank: vergisst die KI die eigene Winterjacke, kommt sie dazu', async () => {
    const own = [
      item('sweater', 'Pullover', 0, 'navy'),
      item('jeans', 'Jeans', 0, 'blue'),
      item('boots', 'Stiefel', 0),
      item('coat', 'Mantel', 0),
    ].map((p) => ({ ...p, source: 'own' }) as unknown as WardrobeItem);
    global.fetch = (async () =>
      Response.json({ outfits: [{ itemIds: ['i1', 'i2', 'i3'], title: 'KI', why: 'x' }] })) as typeof fetch;
    const first = async (over: Partial<OutfitRequest>) =>
      (await buildClosetOutfits(own, base(over), { locale: 'de', seed: 1 })).outfits.find((o) => o.title === 'KI')!.items;
    expect(hasOuter(await first({ temperature: 2 }))).toBe(true);
    expect(hasOuter(await first({ temperature: 24 }))).toBe(false);
    expect(hasOuter(await first({ temperature: 2, note: 'heute ohne Jacke' }))).toBe(false);
  });
});
