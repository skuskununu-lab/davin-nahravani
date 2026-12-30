/**
 * Davin 26.12.: „Wurde gerade nur ein Pullover angezeigt, obwohl das Wetter Winter ist.“ Bei Kälte und Regen gehört zu
 * jedem Outfit eine Jacke, im Sommer nicht. Ohne KI-Aufruf.
 */
import { askStylist } from '@/services/ai';
import { finishPlan } from '@/services/ai/claude-stylist.server';
import { needsJacket, tooThin } from '@/services/ai/engine';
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
/** diese Fotos lassen sich nicht freistellen (z. B. mit Model auf der Straße) */
const mockUncuttable = new Set<string>();
jest.mock('@/utils/keyedImage', () => ({
  keyedImageUri: async (url: string) => (mockUncuttable.has(url) ? null : 'data:image/png;base64,AA'),
  isUncuttable: (url: string) => mockUncuttable.has(url),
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

  it('zu dünn für die Kälte: nur nach Art und Name', () => {
    const thin = (temperature: number, names: string[], type: GarmentType = 'jacket', rain = false) =>
      names.filter((name) => tooThin(type, name, base({ temperature, rain })));
    const light = [
      'Harrington Jacket',
      'Alpine Fleece Shirt Jacket | Ink',
      'Harehill Birtles Gilet',
      'Steppweste mit Kapuze',
      'Jeansjacke hellblau',
      'Button Down Denim Overshirt',
      'Softshell jacket',
      'Leichte Regenjacke',
    ];
    const warm = [
      'Down Jacket',
      'Steppjacke schwarz',
      'Fleece Lined Bomber Jacket',
      'Borg Varsity Jacket',
      'Denim Jacket with Sherpa Collar',
      'Lammfelljacke braun',
      'Lightweight Puffer Jacket',
      'Black Leather Jacket',
      'Western Pursuit Jacket',
    ];
    expect(thin(5, [...light, ...warm])).toEqual(light);
    expect(thin(2, ['Wool Rich Trench Coat', 'Light Weight Wool Mantel', 'Trenchcoat beige'], 'coat')).toEqual([
      'Trenchcoat beige',
    ]);
    expect(thin(5, ['Navy Jacket', 'Quilted Blazer'], 'blazer')).toEqual(['Navy Jacket']);
    // bei 12 °C und Regen reicht eine dünne Jacke, eine Weste nicht; im Sommer ist alles recht
    expect(thin(12, [...light, ...warm], 'jacket', true)).toEqual(['Harehill Birtles Gilet', 'Steppweste mit Kapuze']);
    expect(thin(24, light)).toEqual([]);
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

  it('eine zu dünne Jacke der KI wird warm, in derselben Farbe, außer die Person nennt selbst eine', async () => {
    const looks = [
      [...casual, piece('jacket', 'navy harrington jacket')],
      [...smart, piece('blazer', 'grey wool blazer')],
      [...casual, piece('jacket', 'black puffer vest')],
      [...casual, piece('jacket', 'brown shearling lined denim jacket')],
    ];
    const lined = "men's brown shearling lined denim jacket";
    expect((await plan({ temperature: 5 }, {}, looks)).outer).toEqual([
      "men's navy warm padded jacket",
      "men's grey warm wool coat",
      "men's black warm padded jacket",
      lined,
    ]);
    const as = looks.map((l) => l[3].query);
    expect((await plan({ temperature: 12 }, {}, looks)).outer).toEqual([as[0], as[1], "men's black bomber jacket", lined]);
    expect((await plan({ temperature: 5, styleText: 'mit Jeansjacke' }, {}, looks)).outer).toEqual(as);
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

  it('das dritte Outfit geht nur mit günstigeren Teilen: auch die werden angesehen', async () => {
    const dear = ['Rom', 'Wien', 'Prag', 'Bern', 'Riga', 'Kiel'].map((m) =>
      item('sweater', `${m} Navy Merino Sweater`, 80, 'navy', m),
    );
    const stock = [
      ...dear,
      ...models(3, 'sweater', 'Merino Pullover', 45),
      ...models(4, 'trousers', 'Grey Wool Trousers', 60, 'grey'),
      ...models(4, 'loafers', 'Brown Loafers', 60, 'brown'),
      ...models(4, 'coat', 'Wool Coat', 110),
    ];
    const { looks } = await looksOf(stock, { maxBudget: 300 });
    expect(looks).toHaveLength(3);
    looks.forEach((o) => expect([hasOuter(o.items), outfitTotal(o.items) <= 300]).toEqual([true, true]));
  });

  it('keine Weste und keine dünne Jacke, auch wenn der Shop sie zuerst nennt', async () => {
    const coats = [...models(4, 'coat', 'Trench Coat Wool', 120), ...models(4, 'coat', 'Wool Coat', 120)];
    const thin = [...models(4, 'coat', 'Wool Gilet', 100), ...models(4, 'coat', 'Wool Fleece Shirt Jacket', 100)];
    const outers = (list: Outfit[]) => list.map((o) => o.items.find((p) => p.slot === 'outer')?.name.en ?? '');
    const { looks } = await looksOf([...basics(), ...thin, ...coats]);
    expect(outers(looks).filter((name) => /Coat/.test(name))).toHaveLength(3);
    // gibt es nur zu dünne, kommt das Outfit ohne (die App sagt es dazu)
    expect(outers((await looksOf([...basics(), ...thin])).looks)).toEqual(['', '', '']);
  });

  it('kein warmer Mantel mehr zu haben: eine warme Jacke geht auch', async () => {
    const stock = [...basics(), ...models(1, 'coat', 'Wool Coat', 120), ...models(4, 'jacket', 'Padded Jacket', 120, 'navy')];
    const { looks } = await looksOf(stock);
    expect(looks.map((o) => hasOuter(o.items))).toEqual([true, true, true]);
  });

  it('zu wenige Jacken gefunden: nachgesucht wird sofort, nicht erst nach allen Foto-Prüfungen', async () => {
    const stock = [...basics(), ...models(1, 'coat', 'Wool Coat', 120), ...models(4, 'coat', 'Down Coat', 130, 'navy')];
    const { plans, request } = await plan({ temperature: 2 }, {}, [smart, smart, smart]);
    const { provider, asked } = shop(stock);
    const events: string[] = [];
    const slow: ProductProvider = {
      ...provider,
      search: (q) => (events.push(`Suche ${q.slot}`), provider.search(q)),
      async pickPhotos(list, onPart) {
        await new Promise((r) => setTimeout(r, 20));
        events.push('Fotos fertig');
        return provider.pickPhotos!(list, onPart);
      },
    };
    const looks = await fulfillInBudget(plans, {
      request,
      provider: slow,
      diag: emptyDiag(),
      locale: 'de',
      generatedBy: 'gemini',
      usePlanText: true,
      onOutfit: () => {},
    });
    expect(looks.map((o) => hasOuter(o.items))).toEqual([true, true, true]);
    expect(events.lastIndexOf('Suche outer')).toBeLessThan(events.indexOf('Fotos fertig'));
    // und keine Suche zweimal
    expect(new Set(asked.map((q) => JSON.stringify(q))).size).toBe(asked.length);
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
  const round = async (stock: Product[], over: Partial<OutfitRequest> = {}) => {
    const { plans, request } = await plan({ temperature: 2, ...over }, {}, [smart, smart, smart]);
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

  it('weitere Outfits lägen über dem Budget: auch das steht da', async () => {
    const stock = [
      ...models(1, 'sweater', 'Navy Merino Sweater', 45, 'navy'),
      ...models(4, 'sweater', 'Navy Cashmere Sweater', 80, 'navy'),
      ...models(4, 'trousers', 'Grey Wool Trousers', 60, 'grey'),
      ...models(4, 'loafers', 'Brown Loafers', 60, 'brown'),
      ...models(4, 'coat', 'Wool Coat', 110),
    ];
    const res = await round(stock, { maxBudget: 300 });
    expect(res.outfits.map((o) => outfitTotal(o.items) <= 300)).toEqual([true]);
    expect(res.notice).toMatch(
      /^Diesmal ist es nur 1 Outfit\. Für mehr verschiedene Outfits reicht dein Budget von 300\s€ gerade nicht\./,
    );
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

  it('Outfit des Tages: lässt sich das Foto der einzigen geprüften Jacke nicht freistellen, kommt eine andere', async () => {
    const coats = [...models(4, 'coat', 'Wollmantel Wool', 120), ...models(4, 'jacket', 'Winterjacke', 120)];
    // von Mantel und Jacke je zwei Fotos mit Model: genau die, die zuerst geprüft werden
    [0, 1, 4, 5].forEach((i) => mockUncuttable.add(coats[i].imageUrl!));
    const look = await daily([...basics(), ...coats], '2026-12-27');
    expect(hasOuter(look!.items)).toBe(true);
    expect(look!.items.some((p) => mockUncuttable.has(p.imageUrl!))).toBe(false);
    mockUncuttable.clear();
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
