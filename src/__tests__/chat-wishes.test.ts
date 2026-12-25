/**
 * Davin 25.12.: „nur Outfits … mit den passenden Wünschen, die im Chat besprochen wurden“, „es darf halt einfach nicht
 * abbrechen“ und „die KI sieht es nicht, wenn man ein Outfit mit ihm bespricht“. Ohne KI-Aufruf.
 * @jest-environment node
 */
import { finishPlan } from '@/services/ai/claude-stylist.server';
import { aiReply } from '@/services/ai/demo-stylist';
import { meets, wishesIn } from '@/services/ai/wishes';
import { demoProvider } from '@/services/products';
import { fulfillOrNext } from '@/services/products/fulfill';
import type { ProductProvider, ProductQuery } from '@/services/products/types';
import { COLORS } from '@/data/catalog';
import { fabricsInText } from '@/data/fabrics';
import { GARMENTS } from '@/data/garments';
import { defaultRequest, normalizeRequest, type GarmentType, type OutfitRequest, type Product } from '@/services/types';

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
});
