/**
 * Davin 25.12.: „nur Outfits … mit den passenden Wünschen, die im Chat besprochen wurden“, „es darf halt einfach nicht
 * abbrechen“ und „die KI sieht es nicht, wenn man ein Outfit mit ihm bespricht“. Ohne KI-Aufruf.
 * @jest-environment node
 */
import { askStylist } from '@/services/ai';
import { buildUserText, finishPlan } from '@/services/ai/claude-stylist.server';
import { aiReply } from '@/services/ai/demo-stylist';
import type { OutfitPlan } from '@/services/ai/plan';
import { toShown } from '@/services/ai/shown';
import { meets, wishesIn } from '@/services/ai/wishes';
import { demoProvider } from '@/services/products';
import { outfitTotal } from '@/services/products/budget';
import { emptyDiag, fulfillOrNext } from '@/services/products/fulfill';
import { boughtIn, samePiece } from '@/services/products/samePiece';
import type { ProductProvider, ProductQuery } from '@/services/products/types';
import { COLORS } from '@/data/catalog';
import { fabricsInText } from '@/data/fabrics';
import { GARMENTS } from '@/data/garments';
import {
  defaultRequest,
  normalizeRequest,
  type GarmentType,
  type Outfit,
  type OutfitRequest,
  type Product,
} from '@/services/types';
import { nowFitting } from '@/services/wishlist';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

/** kurz: „outer jacket/biker leather black“ */
const read = (...said: string[]) =>
  wishesIn(said).map((w) =>
    [w.slot, [w.type, w.kind].filter(Boolean).join('/'), ...w.fabrics, ...w.colors, ...w.traits].filter(Boolean).join(' '),
  );

describe('Wünsche aus dem Chat lesen', () => {
  it.each([
    ['Ich möchte eine Lederjacke', ['outer jacket leather']],
    ['Ich hätte gerne eine Glattlederjacke, Budget 200 €', ['outer jacket leather']],
    [
      'Outfit mit einer schwarzen Bikerjacke aus Leder und weißen Sneakern',
      ['outer jacket/biker leather black', 'shoes sneakers white'],
    ],
    ['Mach mal eine Jacke aus Wildleder in Braun rein', ['outer jacket suede brown']],
    ['I want a brown leather jacket', ['outer jacket leather brown']],
    ['Jeansjacke bitte', ['outer jacket denim']],
    ['mit gestreiftem Hemd', ['top shirt striped']],
    ['Chelsea Boots und ein schwarzer Rollkragenpullover', ['shoes boots/chelsea', 'top sweater/turtleneck black']],
    ['rote Schuhe', ['shoes red']],
    ['Sneaker in Weiß', ['shoes sneakers white']],
    ['eine nicht so teure Lederjacke', ['outer jacket leather']],
    ['Lederjacke oder Jeansjacke', ['outer jacket leather']],
    ['Statt der Jeans lieber eine Stoffhose', ['bottom trousers/dress']],
    ['Wollmantel, am liebsten in Camel', ['outer coat wool camel']],
    ['da ist ja gar keine Lederjacke dabei', ['outer jacket leather']],
    ['Wo ist die Lederjacke?', ['outer jacket leather']],
    ['Kannst du mir eine Lederjacke raussuchen?', ['outer jacket leather']],
    ['eine Jacke mit großen Taschen', ['outer jacket']],
  ])('„%s“', (text, wishes) => expect(read(text)).toEqual(wishes));

  it.each([
    ['keine Lederjacke'],
    ['bitte ohne Mütze und Schal'],
    ['Outfit mit meiner Lederjacke'],
    ['Ich habe eine schwarze Lederjacke, was passt dazu?'],
    ['Passt eine Lederjacke dazu?'],
    ['die Jacke ist mir zu dunkel'],
    ['andere Schuhe bitte'],
    ['Etwas wärmer'],
    ['Ich mag Schwarz'],
    ['Was für ein Outfit für 20 Uhr im Restaurant?'],
    ['Punk Rock Style'],
    ['200 €'],
  ])('kein Wunsch: „%s“', (text) => expect(read(text)).toEqual([]));

  it('ein Wunsch gilt weiter, bis er geändert oder abgelehnt wird', () => {
    expect(read('Lederjacke', 'etwas günstiger', 'Budget 300 €')).toEqual(['outer jacket leather']);
    expect(read('Lederjacke', 'lieber in Braun')).toEqual(['outer jacket leather brown']);
    expect(read('schwarze Lederjacke', 'die Jacke lieber aus Wildleder')).toEqual(['outer jacket suede black']);
    expect(read('Lederjacke', 'auch aus Kunstleder')).toEqual(['outer jacket leather fauxleather']);
    expect(read('Lederjacke', 'dazu weiße Sneaker')).toEqual(['outer jacket leather', 'shoes sneakers white']);
    expect(read('Lederjacke', 'doch lieber einen Mantel')).toEqual(['outer coat']);
    expect(read('Lederjacke', 'doch keine Lederjacke')).toEqual([]);
    expect(read('Lederjacke', 'die Lederjacke gefällt mir nicht')).toEqual([]);
    expect(read('Lederjacke', 'die Jacke ist zu teuer')).toEqual(['outer jacket leather']);
    expect(read('Lederjacke', 'mach das Outfit in Schwarz')).toEqual(['outer jacket leather']);
    expect(read('schwarze Lederjacke', 'jetzt ganz was anderes')).toEqual([]);
  });
});

let n = 0;
const item = (type: GarmentType, name: string, price: number, color = 'black', brand = ''): Product =>
  ({
    id: `p${n++}`,
    slot: GARMENTS[type].slot,
    type,
    gender: 'men',
    name: { de: name, en: name },
    brand: brand || 'Marke',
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
  }) as Product;

/** Laden, der auf jede Suche alles dieser Art und Preisklasse zeigt, auch was gar nicht gewünscht war */
const shop = (stock: Product[]) => {
  const asked: ProductQuery[] = [];
  const provider: ProductProvider = {
    id: 'channel3',
    async search(q) {
      asked.push(q);
      return stock.filter((p) => p.type === q.type && (!q.maxPrice || p.price <= q.maxPrice) && p.price >= (q.minPrice ?? 0));
    },
    async pickPhotos(list) {
      return new Map(list.map((p) => [p.id, p.imageUrl ?? null]));
    },
  };
  return { asked, provider };
};
const three = (type: GarmentType, name: string, price: number, color?: string) =>
  ['Milano', 'Oslo', 'Porto'].map((model, i) => item(type, `${model} ${name}`, price + i, color, model));
const basics = () => [
  ...three('tshirt', 'White Cotton T-Shirt', 15, 'white'),
  ...three('jeans', 'Blue Jeans', 25, 'blue'),
  ...three('sneakers', 'White Sneakers', 30, 'white'),
  ...three('jacket', 'Black Nylon Jacket', 20),
  ...three('jacket', 'Black Faux Leather Jacket', 22),
];

const pieces = (outer?: string) => [
  ...(outer ? [{ type: 'jacket' as const, query: outer, maxPrice: 40 }] : []),
  { type: 'tshirt' as const, query: "men's white cotton t-shirt", maxPrice: null },
  { type: 'jeans' as const, query: "men's blue jeans", maxPrice: null },
  { type: 'sneakers' as const, query: "men's white sneakers", maxPrice: null },
];
/** die KI hat die Jacke einmal vergessen, einmal falsch und einmal richtig geplant */
const answer = {
  reply: 'Klar.',
  suggestions: [],
  outfits: ["men's black leather biker jacket", "men's black nylon jacket", undefined].map((outer, i) => ({
    title: `Look ${i}`,
    description: '',
    pieces: pieces(outer),
  })),
};
const base = (over: Partial<OutfitRequest> = {}) =>
  normalizeRequest({ ...defaultRequest(), gender: 'men', temperature: null, ...over });
async function plan(message: string, over: Partial<OutfitRequest> = {}, history: string[] = []) {
  const request = base(over);
  const body = { locale: 'de' as const, request, message, history: history.map((text) => ({ role: 'user' as const, text })) };
  const res = await finishPlan(answer as never, body, request, { ...demoProvider, defer: true }, 'gemini');
  return { plans: res.deferred!.plans, request: res.request };
}
const ctx = { locale: 'de' as const, generatedBy: 'gemini' as const, usePlanText: true, extraShoes: false };

describe('Gewünschtes Teil steckt in jedem Outfit', () => {
  it('im Plan: auch wenn die KI es vergessen oder aus anderem Stoff geplant hat', async () => {
    const { plans, request } = await plan('Ich möchte eine schwarze Lederjacke');
    const outer = plans.map((p) => p.pieces.find((x) => x.slot === 'outer')!);
    expect(outer.map((p) => p.query)).toEqual([
      "men's black leather biker jacket",
      "men's black leather jacket",
      "men's black leather jacket",
    ]);
    expect(outer.every((p) => p.must?.said === 'schwarze Lederjacke' && p.maxPrice === null)).toBe(true);
    // „Lederjacke“ macht Leder nicht zur Pflicht für Hose und Oberteil
    expect(request.fabrics).toEqual([]);
  });

  it('gilt in der nächsten Nachricht weiter und fällt erst weg, wenn die Person es sagt', async () => {
    const outer = async (message: string) =>
      (await plan(message, {}, ['Ich möchte eine schwarze Lederjacke'])).plans.filter((p) => p.pieces.some((x) => x.must)).length;
    expect(await outer('etwas günstiger')).toBe(3);
    expect(await outer('doch keine Lederjacke')).toBe(0);
  });

  it('kein Wunsch: der Plan bleibt genau, wie die KI ihn geschrieben hat', async () => {
    const { plans } = await plan('etwas wärmer');
    expect(plans.map((p) => p.pieces.map((x) => x.query))).toEqual(answer.outfits.map((o) => o.pieces.map((x) => x.query)));
  });

  it('im Outfit: nur echte Lederjacken, keine aus Nylon oder Kunstleder', async () => {
    const { plans, request } = await plan('Ich möchte eine schwarze Lederjacke', { maxBudget: 280 });
    const { provider } = shop([...basics(), ...three('jacket', 'Black Leather Jacket', 150)]);
    const looks = await fulfillOrNext(plans, { ...ctx, request, provider });
    expect(looks).toHaveLength(3);
    looks.forEach((o) => expect(o.items.find((p) => p.slot === 'outer')!.name.en).toMatch(/ Black Leather Jacket$/));
  });
});

describe('Was als Lederjacke zählt', () => {
  const [wish] = wishesIn(['Lederjacke']);
  it.each([
    ['Biker Leather Jacket', true],
    ['Jacke aus Lammleder', true],
    ['Suede Jacket', false],
    ['Leather Effect Jacket', false],
    ['Jacke in Leder-Optik', false],
    ['Jacke aus PU-Leder', false],
    ['Nylon Jacket', false],
  ])('%s: %s', (name, want) => expect(meets(item('jacket', name, 100), wish)).toBe(want));
  it('eine Kaschmirjacke mit Lederkante ist keine', () => {
    const bomber = (fabrics: Product['fabrics']) => ({ ...item('jacket', 'Bomber Jacket', 100), fabrics });
    expect(meets(bomber(['cashmere', 'leather']), wish)).toBe(false);
    expect(meets(bomber(['leather', 'polyester']), wish)).toBe(true);
  });
});

describe('Der Chat bricht nie ab', () => {
  it('Budget zu klein: das günstigste Outfit mit Lederjacke, als „über dem Budget“', async () => {
    const { plans, request } = await plan('Ich möchte eine schwarze Lederjacke', { maxBudget: 100 });
    const cheap = three('jacket', 'Black Leather Jacket', 150);
    const { provider } = shop([...basics(), ...cheap, item('jacket', 'Black Leather Jacket Couture', 3000)]);
    const looks = await fulfillOrNext(plans, { ...ctx, request, provider });
    expect(looks.length).toBeGreaterThan(0);
    looks.forEach((o) => {
      expect(cheap.map((p) => p.id)).toContain(o.items.find((p) => p.slot === 'outer')!.id);
      expect(o.budget).toMatchObject({ max: 100, ok: false });
    });
    const text = aiReply('Klar.', looks, request, 'de', plans);
    expect(text).toMatch(/^Klar\. Ein ganzes Outfit mit „schwarze Lederjacke“ für 100 € gibt es leider nicht\. Das günstigste/);
  });

  it('gibt es genau das nicht, kommt das ähnlichste, und das steht ehrlich dabei', async () => {
    const { plans, request } = await plan('Ich möchte eine schwarze Lederjacke');
    const { provider } = shop(basics());
    const looks = await fulfillOrNext(plans, { ...ctx, request, provider });
    expect(looks.length).toBeGreaterThan(0);
    const text = aiReply('Klar.', looks, request, 'de', plans);
    expect(text).toContain('Genau so habe ich „schwarze Lederjacke“ gerade nicht gefunden.');
    expect(text.includes('Kunstleder')).toBe(looks.some((o) => o.items.some((p) => p.fabrics.includes('fauxleather'))));
  });

  it('passt nichts: dieselbe Suche geht nur einmal raus, und was schon da ist, wird nicht neu gesucht', async () => {
    const { plans, request } = await plan('Ich möchte eine schwarze Lederjacke', { maxBudget: 100 });
    const { provider, asked } = shop([
      ...basics().filter((p) => p.slot !== 'top'),
      ...three('jacket', 'Black Leather Jacket', 40),
    ]);
    expect(await fulfillOrNext(plans, { ...ctx, request, provider })).toEqual([]);
    expect(new Set(asked.map((q) => JSON.stringify(q))).size).toBe(asked.length);
    expect(asked.length).toBeLessThanOrEqual(40);
    // teurer gesucht wird nur das fehlende Oberteil
    const dear = asked.filter((q) => (q.maxPrice ?? 0) > 100);
    expect(new Set(dear.map((q) => q.slot))).toEqual(new Set(['top']));
  });
});

describe('Die KI kennt das Outfit, über das gesprochen wird', () => {
  const tee = item('tshirt', 'Navy Cotton T-Shirt', 40, 'navy', 'Alpha');
  const jeans = item('jeans', 'Grey Straight Jeans', 90, 'grey', 'Beta');
  const loafers = item('loafers', 'Brown Suede Loafers', 120, 'brown', 'Gamma');
  const wool = item('jacket', 'Black Wool Jacket', 150, 'black', 'Delta');
  const look = (items: Product[], over: Partial<Outfit> = {}): Outfit => ({
    id: 'gezeigt',
    title: 'Ruhiger Look',
    description: '',
    items,
    createdAt: 1,
    generatedBy: 'gemini',
    request: base(),
    ...over,
  });
  const talked = look([tee, jeans, loafers], { options: { bottom: [item('jeans', 'Other Jeans', 80, 'blue')] } });
  type Asked = { type: GarmentType; query: string; maxPrice: number | null };
  const keep = (n: number, p: Product): Asked => ({ type: p.type, query: `s${n}`, maxPrice: null });
  const sneakers = (color: string): Asked => ({ type: 'sneakers', query: `men's ${color} sneakers`, maxPrice: null });
  async function ask(message: string, outfits: Asked[][], shown = [talked], over = {}, history: string[] = []) {
    const request = base(over);
    const said = history.map((text) => ({ role: 'user' as const, text }));
    const body = { locale: 'de' as const, request, message, history: said, shown: toShown(shown) };
    const out = { ...answer, outfits: outfits.map((list, i) => ({ title: `Look ${i}`, description: '', pieces: list })) };
    const res = await finishPlan(out as never, body, request, { ...demoProvider, defer: true }, 'gemini');
    return { plans: res.deferred!.plans, request: res.request, text: buildUserText(body, request) };
  }
  const others = ['white', 'black', 'blue'].map((c) => [keep(1, tee), keep(2, jeans), sneakers(c)]);

  it('im Auftrag stehen alle Teile mit Nummer, Farbe und Preis, aber keine Links oder Fotos', async () => {
    const { text } = await ask('Passt das zu einer Hochzeit?', []);
    expect(text).toContain('Look 1 "Ruhiger Look", 250 € together:');
    expect(text).toMatch(/s3: Brown Suede Loafers \| loafers \| .+ \| suede \| 120 €/);
    expect(text).not.toMatch(/https?:/);
  });

  it('ohne gezeigtes Outfit bleibt der Auftrag wie bisher', () => {
    const request = base();
    const body = { locale: 'de' as const, request, message: 'etwas wärmer' };
    expect(buildUserText({ ...body, shown: [] }, request)).toBe(buildUserText(body, request));
    expect(buildUserText(body, request)).toContain('Plan exactly 3 outfits now.');
  });

  it('„andere Schuhe“: Oberteil und Hose bleiben genau diese, die Schuhe sind in jedem Outfit neu', async () => {
    const { plans, request } = await ask('andere Schuhe bitte', others);
    const { provider, asked } = shop([
      loafers,
      ...three('sneakers', 'White Sneakers', 60, 'white'),
      ...three('sneakers', 'Black Sneakers', 60, 'black'),
      ...three('sneakers', 'Blue Sneakers', 60, 'blue'),
    ]);
    const looks = await fulfillOrNext(plans, { ...ctx, request, provider, shown: [talked] });
    expect(looks).toHaveLength(3);
    for (const o of looks) {
      expect(o.items).toEqual(expect.arrayContaining([tee, jeans]));
      expect(o.items.filter((p) => p.slot === 'shoes').map((p) => p.type)).toEqual(['sneakers']);
      // die Tausch-Liste der behaltenen Hose geht mit
      expect(o.options?.bottom).toEqual(talked.options!.bottom);
    }
    expect(new Set(looks.map((o) => o.items.find((p) => p.slot === 'shoes')!.id)).size).toBe(3);
    // für Behaltenes wird nicht gesucht
    expect(new Set(asked.map((q) => q.slot))).toEqual(new Set(['shoes']));
  });

  it('„andere Schuhe“ derselben Art: das gezeigte Paar kommt nicht noch einmal, außer es gibt nur das', async () => {
    const pair = (stock: Product[]) =>
      ask('andere Schuhe bitte', [
        [keep(1, tee), keep(2, jeans), { type: 'loafers', query: "men's brown loafers", maxPrice: null }],
      ])
        .then(({ plans, request }) => fulfillOrNext(plans, { ...ctx, request, provider: shop(stock).provider, shown: [talked] }))
        .then((looks) => looks[0]?.items.find((p) => p.slot === 'shoes')?.id);
    const other = item('loafers', 'Brown Leather Loafers', 130, 'brown', 'Epsilon');
    expect(await pair([loafers, other])).toBe(other.id);
    expect(await pair([loafers])).toBe(loafers.id);
  });

  it('das neue Teil gibt es nicht: genau das fehlt, auch wenn das gezeigte Outfit eins hat', async () => {
    const newTop = { type: 'shirt' as const, query: "men's blue linen shirt", maxPrice: null };
    const { plans, request } = await ask('anderes Oberteil', [[newTop, keep(2, jeans), keep(3, loafers)]]);
    const diag = emptyDiag();
    const looks = await fulfillOrNext(plans, { ...ctx, request, provider: shop(basics()).provider, shown: [talked], diag });
    expect([looks, diag.missing]).toEqual([[], ['top']]);
  });

  it('das Budget gilt für das ganze Outfit: neue Teile bekommen, was die behaltenen übrig lassen', async () => {
    const { plans, request } = await ask('andere Schuhe bitte', others, [talked], { maxBudget: 200 });
    const { provider } = shop([...three('sneakers', 'White Sneakers', 60, 'white'), ...three('sneakers', 'Black Sneakers', 110)]);
    const looks = await fulfillOrNext(plans, { ...ctx, request, provider, shown: [talked] });
    expect(looks.length).toBeGreaterThan(0);
    for (const o of looks) expect(outfitTotal(o.items)).toBeLessThanOrEqual(200);
  });

  it('neuer Wunsch ersetzt das behaltene Teil, ein alter nicht', async () => {
    const shown = [look([wool, tee, jeans, loafers])];
    const outfits = others.map((list) => [keep(1, wool), keep(2, tee), keep(3, jeans), list[2]]);
    const outer = (plans: OutfitPlan[]) => plans.map((p) => p.pieces.find((x) => x.slot === 'outer')!);
    const now = await ask('lieber mit Lederjacke', outfits, shown);
    expect(outer(now.plans).every((p) => !p.ownItemId && /leather/.test(p.query))).toBe(true);
    const later = await ask('andere Schuhe', outfits, shown, {}, ['Lederjacke']);
    expect(outer(later.plans).every((p) => p.ownItemId === wool.id)).toBe(true);
  });

  it('ausverkauft oder eine Nummer, die es nicht gibt: wird neu gesucht', async () => {
    const gone = [look([{ ...tee, soldOut: true }, jeans, loafers])];
    const { plans } = await ask('andere Schuhe', [[keep(1, tee), keep(9, jeans), sneakers('white')]], gone);
    expect(plans[0].pieces.slice(0, 2).every((p) => !p.ownItemId && p.query.length > 3 && !/^s\d/.test(p.query))).toBe(true);
  });

  it('nur eine Frage: die Antwort der KI steht da, ohne „nichts gefunden“', async () => {
    const reply = 'Ja, das passt zu einer Hochzeit im Sommer.';
    const request = base();
    const data = { mode: 'gemini', products: 'channel3', reply, request, outfits: [], suggestions: [] };
    const realFetch = global.fetch;
    global.fetch = (async () =>
      Response.json({ ...data, deferred: { plans: [], usePlanText: true, replyBase: reply } })) as typeof fetch;
    const body = { locale: 'de' as const, request, message: 'Passt das zu einer Hochzeit?', shown: toShown([talked]) };
    const res = await askStylist(body, undefined, undefined, undefined, [talked]).finally(() => (global.fetch = realFetch));
    expect([res.reply, res.notice, res.outfits]).toEqual([reply, undefined, []]);
  });

  it('nur etwas weglassen: dasselbe Outfit kommt einmal, nicht dreimal', async () => {
    const same = [1, 2, 3].map(() => [keep(1, tee), keep(2, jeans), keep(3, loafers)]);
    expect((await ask('ohne Schal', same)).plans).toHaveLength(1);
  });
});

describe('Budget reicht nicht: im Chat geht es weiter', () => {
  async function round(stock: Product[], maxBudget = 100, keep?: Outfit[]) {
    const request = base({ maxBudget });
    const { plans } = await plan('Ich möchte eine schwarze Lederjacke');
    const { provider } = shop(stock);
    const data = {
      mode: 'gemini',
      products: 'channel3',
      reply: 'Klar.',
      request,
      outfits: [],
      suggestions: ['Wärmer'],
    };
    const realFetch = global.fetch;
    global.fetch = (async (url: string, init?: { body?: string }) => {
      const body = JSON.parse(init?.body ?? '{}');
      if (String(url).includes('stylist'))
        return Response.json({ ...data, deferred: { plans, usePlanText: true, replyBase: 'Klar.' } });
      if (String(url).includes('search')) return Response.json({ products: await provider.search(body.query) });
      if (String(url).includes('photo-check'))
        return Response.json({ results: Object.fromEntries(body.products.map((p: Product) => [p.id, p.imageUrl])) });
      return new Response('', { status: 404 });
    }) as typeof fetch;
    const body = { locale: 'de' as const, request, message: 'Ich möchte eine schwarze Lederjacke' };
    return askStylist(body, undefined, undefined, undefined, undefined, keep).finally(() => (global.fetch = realFetch));
  }

  it('das nächstgünstige Outfit kommt, der Regler steht auf seinem Preis', async () => {
    const res = await round([...basics(), ...three('jacket', 'Black Leather Jacket', 150)]);
    const totals = res.outfits.map((o) => outfitTotal(o.items));
    expect(totals.length).toBeGreaterThan(0);
    expect(Math.min(...totals)).toBeGreaterThan(100);
    expect(res.tryBudget).toBe(Math.ceil(Math.min(...totals)));
    expect(res.reply).toMatch(/„schwarze Lederjacke“ für 100 € gibt es leider nicht/);
  });

  it('mit mehr Budget neu gesucht: das gezeigte Outfit bleibt, wenn es jetzt passt, und nichts liegt darüber', async () => {
    const stock = [...basics(), ...three('jacket', 'Black Leather Jacket', 150)];
    const { outfits: shown, tryBudget } = await round(stock);
    const cheapest = shown.reduce((a, b) => (outfitTotal(b.items) < outfitTotal(a.items) ? b : a));
    const again = await round(stock, tryBudget, nowFitting(shown, tryBudget!));
    expect(again.outfits[0]).toMatchObject({ id: cheapest.id, items: cheapest.items, budget: { max: tryBudget, ok: true } });
    expect(again.outfits.every((o) => o.budget!.ok)).toBe(true);
    // mehr gibt es für das Geld nicht: das steht ehrlich dabei, ohne „für … gibt es kein Outfit“
    expect(again.outfits).toHaveLength(1);
    expect([again.reply, again.tryBudget]).toEqual(['', undefined]);
    expect(again.notice).toContain('nur 1 Outfit');
  });

  it('… und es kommen neue dazu, ohne ein Teil doppelt', async () => {
    const stock = [...basics(), ...three('jacket', 'Black Leather Jacket', 150)];
    const { outfits: shown } = await round(stock);
    const { outfits, notice } = await round(stock, 260, nowFitting(shown, 260));
    expect(nowFitting(shown, 260)).toHaveLength(2);
    expect(outfits.map((o) => o.id).slice(0, 2)).toEqual(shown.map((o) => o.id).slice(0, 2));
    expect(outfits).toHaveLength(3);
    expect(notice).toBeUndefined();
    const all = boughtIn(outfits);
    expect(all.filter((p, i) => all.some((q, j) => j < i && samePiece(p, q)))).toEqual([]);
  });

  it('nichts Neues, weil die Suche nicht erreichbar ist: das Outfit bleibt, und genau das steht da', async () => {
    const { outfits: shown } = await round([...basics(), ...three('jacket', 'Black Leather Jacket', 150)]);
    const realFetch = global.fetch;
    const kept = nowFitting(shown, 260).slice(0, 1);
    const { plans } = await plan('Ich möchte eine schwarze Lederjacke');
    global.fetch = (async (url: string) =>
      String(url).includes('stylist')
        ? Response.json({
            mode: 'gemini',
            products: 'channel3',
            reply: '',
            outfits: [],
            request: base({ maxBudget: 260 }),
            deferred: { plans },
          })
        : new Response('', { status: 502 })) as typeof fetch;
    const res = await askStylist(
      { locale: 'de', request: base({ maxBudget: 260 }) },
      undefined,
      undefined,
      undefined,
      undefined,
      kept,
    ).finally(() => (global.fetch = realFetch));
    expect(res.outfits).toEqual(kept);
    expect(res.notice).toContain('nicht erreichbar');
  });

  it('gar nichts gefunden: nochmal versuchen, keine Sackgasse', async () => {
    const res = await round([]);
    expect(res.outfits).toEqual([]);
    expect(res.suggestions).toEqual(['Nochmal versuchen', 'Wärmer']);
  });

  it('ein Teil fehlt: genau das steht da, kein „höheres Budget“', async () => {
    const jackets = three('jacket', 'Black Leather Jacket', 30);
    const noTop = await round([...basics().filter((p) => p.slot !== 'top'), ...jackets]);
    const noJacket = await round(basics().filter((p) => p.slot !== 'outer'));
    expect(noTop.notice).toContain('gefehlt: Oberteil.');
    expect(noJacket.notice).toContain('gefehlt: „schwarze Lederjacke“.');
    for (const res of [noTop, noJacket]) expect([res.outfits, res.reply, res.tryBudget]).toEqual([[], '', undefined]);
    expect(`${noTop.notice}${noJacket.notice}`).not.toContain('Budget');
  });
});
