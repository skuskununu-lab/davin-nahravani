/**
 * Ganze Outfits als Ergebnis (Davin 23.12.: „2 Paar Schuhe in einem Fit und der Pullover fehlt auch“).
 * Der Ersatz-Shop liefert bei jeder Suche auch falsche Teile, und die Foto-Prüfung lässt alles durch – genau so ist
 * der Fehler live passiert. Geprüft wird mit dem, was ein Teil WIRKLICH ist (kind), nicht mit dem Bereich im Outfit.
 */
import { liveDailyOutfit, rememberForDaily } from '@/services/daily';
import { channel3Provider } from '@/services/products/channel3.server';
import { alternativesFor } from '@/services/ai/engine';
import { forgetFresh } from '@/services/products/fresh';
import { fulfillPlans } from '@/services/products/fulfill';
import { wrongKind } from '@/services/products/pieceKind';
import { remoteProvider } from '@/services/products/remote';
import { substituteFor } from '@/services/products/substitute';
import { resetSubrequests } from '@/services/subrequests.server';
import { searchSwapOptions } from '@/services/swapOptions';
import { defaultRequest, type Outfit, type Product } from '@/services/types';
import AsyncStorage from '@react-native-async-storage/async-storage';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
/** Teile (Ende der Foto-Adresse), deren Foto sich nicht freistellen lässt */
const mockUncuttable = new Set<string>();
const mockBad = (url: string) => [...mockUncuttable].some((id) => url.endsWith(id));
/** Schuhe, die schon auf dem Shop-Foto abgeschnitten sind */
const mockCropped = new Set<string>();
jest.mock('@/utils/keyedImage', () => ({
  keyedImageUri: async (url: string) => (mockBad(url) ? null : 'data:image/png;base64,AA'),
  isUncuttable: (url: string) => mockBad(url),
  isCropped: (url: string) => [...mockCropped].some((id) => url.endsWith(id)),
}));

type Kind = 'top' | 'bottom' | 'shoes' | 'outer' | 'dress' | 'bag';
const PATH: Record<Kind, string[]> = {
  top: ['clothing', 'shirts-tops', 'sweaters-2'],
  bottom: ['clothing', 'pants'],
  shoes: ['shoes', 'slippers'],
  outer: ['clothing', 'outerwear', 'coats-jackets'],
  dress: ['clothing', 'dresses'],
  bag: ['handbags-wallets-cases', 'handbags'],
};
const COLOR: Partial<Record<Kind, string>> = { top: '#F3EBDD', bottom: '#4C6C92', shoes: '#6B4A2E', outer: '#C19A6B' };

const kinds = new Map<string, Kind>();
let soldOut = new Set<string>();
let nextId = 0;
const raw = (kind: Kind, title: string, id = `${kind}${nextId++}`, withCategory = true) => {
  kinds.set(`c3-${id}`, kind);
  return {
    id,
    title,
    // jedes Test-Teil hat eine eigene Marke, sonst gilt es als dasselbe Teil (samePiece.ts)
    brands: [{ id: 'b', name: `Mx${id.replace(/\d/g, (d) => 'abcdefghij'[+d])}x` }],
    images: [{ url: `https://cdn.trychannel3.com/${id}`, is_main_image: true, shot_type: 'hero' }],
    offers: [
      { url: `https://shop.example/${id}`, domain: 'shop', price: { price: 40, currency: 'EUR' }, availability: 'InStock' },
    ],
    gender: 'male',
    colors: [{ hex: COLOR[kind] ?? '#111111', percentage: 1 }],
    ...(withCategory
      ? {
          category: {
            slug: PATH[kind].at(-1),
            title: '',
            path: ['apparel-accessories', ...PATH[kind]].map((slug) => ({ slug, title: '' })),
          },
        }
      : {}),
  };
};

/** was der Shop zu einem Suchtext liefert; falsche Teile stehen immer vorne */
let shop: (text: string) => ReturnType<typeof raw>[];
const wanted = (text: string): Kind =>
  /hose|jeans|chino/i.test(text)
    ? 'bottom'
    : /sneaker|loafer|boots|stiefel|schuh/i.test(text)
      ? 'shoes'
      : /mantel|jacke|blazer|overshirt|windbreaker/i.test(text) && !/strickjacke/i.test(text)
        ? 'outer'
        : 'top';
const NAMES: Record<string, string> = {
  top: 'Kaschmir Pullover',
  bottom: 'Gerade Hose',
  shoes: 'Loafer Leder',
  outer: 'Wollmantel',
};
const right = (text: string) => Array.from({ length: 6 }, (_, i) => raw(wanted(text), `${NAMES[wanted(text)]} ${i}`));

let calls: Record<string, number>;
let photoChecked: string[];
let freshDown: boolean;
let freshPrice: number;
let freshCategory: Map<string, string[]>;
beforeEach(async () => {
  await AsyncStorage.clear();
  forgetFresh();
  calls = { search: 0, fresh: 0 };
  soldOut = new Set();
  mockUncuttable.clear();
  mockCropped.clear();
  photoChecked = [];
  freshDown = false;
  freshPrice = 40;
  freshCategory = new Map();
  shop = (text) => [
    raw(
      wanted(text) === 'shoes' ? 'top' : 'shoes',
      wanted(text) === 'shoes' ? 'Strickpullover Wolle' : 'Canal Suede Slip-On Shoes',
    ),
    ...right(text),
  ];
  const source = channel3Provider({
    apiKey: 'k',
    sharedCache: false,
    fetchImpl: (async (_url: string, init: RequestInit) =>
      new Response(JSON.stringify({ products: shop(JSON.parse(String(init.body)).query) }))) as never,
  });
  global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}'));
    if (url === '/api/search') {
      calls.search++;
      resetSubrequests(); // jede Suche ist eine eigene Server-Anfrage
      return new Response(JSON.stringify({ products: await source.search(body.query) }));
    }
    if (url === '/api/photo-check') {
      photoChecked.push(...(body.products as Product[]).map((p) => p.id));
      return new Response(
        JSON.stringify({ results: Object.fromEntries((body.products as Product[]).map((p) => [p.id, p.imageUrl])) }),
      );
    }
    if (url === '/api/fresh') {
      calls.fresh++;
      if (freshDown) return new Response('', { status: 500 });
      const at = Date.now();
      return new Response(
        JSON.stringify({
          items: (body.ids as string[]).map((id) =>
            soldOut.has(id)
              ? { id, status: 'soldout', checkedAt: at }
              : {
                  id,
                  status: 'ok',
                  price: freshPrice,
                  category: freshCategory.get(id),
                  currency: 'EUR',
                  url: `https://shop.example/${id}`,
                  shop: 'shop',
                  shopCount: 1,
                  checkedAt: at,
                },
          ),
        }),
      );
    }
    return new Response(JSON.stringify({ outfits: [] }));
  }) as never;
});

/** was wirklich im Outfit liegt */
const really = (o: Outfit) => o.items.map((p) => kinds.get(p.id)).sort();
const whole = (o: Outfit) => {
  const have = really(o);
  const count = (k: Kind) => have.filter((x) => x === k).length;
  expect({ shoes: count('shoes'), top: count('top'), bottom: count('bottom') }).toEqual({ shoes: 1, top: 1, bottom: 1 });
  o.items.forEach((p) => expect(`${p.slot}: ${kinds.get(p.id)}`).toBe(`${p.slot}: ${p.slot}`));
};

const request = { ...defaultRequest(), gender: 'men' as const };
const DAY = '2026-12-23';
const plan = (c: string) => ({
  title: '',
  description: '',
  pieces: [
    { slot: 'top' as const, type: 'sweater' as const, query: `Herren Pullover ${c}`, maxPrice: null },
    { slot: 'bottom' as const, type: 'trousers' as const, query: `Herren Hose ${c}`, maxPrice: null },
    { slot: 'shoes' as const, type: 'loafers' as const, query: `Herren Loafer ${c}`, maxPrice: null },
  ],
});
const make = (onOutfit?: (o: Outfit[]) => void) =>
  fulfillPlans(['creme', 'navy', 'grau'].map(plan), {
    request,
    provider: remoteProvider(),
    locale: 'de',
    generatedBy: 'gemini',
    onOutfit,
  });

/** Outfit, wie es eine ältere Fassung gespeichert hat */
const stored = (id: string, pieces: [Product['slot'], Kind, string][]): Outfit => ({
  id,
  title: id,
  description: '',
  createdAt: 0,
  generatedBy: 'demo',
  request,
  items: pieces.map(([slot, kind, name], i) => {
    const pid = `c3-${id}${i}`;
    kinds.set(pid, kind);
    return {
      id: pid,
      name: { de: name, en: name },
      brand: 'B',
      slot,
      type: { top: 'sweater', bottom: 'trousers', shoes: 'loafers', outer: 'coat' }[slot as string] as Product['type'],
      gender: 'men',
      colorName: { de: 'x', en: 'x' },
      colorHex: COLOR[slot as Kind] ?? '#111111',
      fabrics: [],
      warmth: 3,
      formality: 3,
      styles: [],
      occasions: [],
      price: 40,
      currency: 'EUR',
      tier: 'budget',
      shop: 'shop',
      url: `https://shop.example/${pid}`,
      source: 'channel3',
      imageUrl: `https://cdn.trychannel3.com/${pid}`,
      photoOk: true,
    } as Product;
  }),
});
// genau das Outfit aus Davins Bildschirmfoto vom 23.12.
const DAVIN: [Product['slot'], Kind, string][] = [
  ['outer', 'outer', 'Suede Caban Jacket'],
  ['top', 'shoes', 'Canal Suede Slip-On Shoes'],
  ['bottom', 'bottom', 'Pleat-detail tapered trousers'],
  ['shoes', 'shoes', 'Tabi County Chelsea Boots'],
];
const GOOD: [Product['slot'], Kind, string][] = [
  ['top', 'top', 'Zopfstrickpullover'],
  ['bottom', 'bottom', 'Straight Hose'],
  ['shoes', 'shoes', 'Chelsea Boots Wildleder'],
];
const dailyKey = `ob.daily.v5.${DAY}.men`;
const save = (outfit: Outfit, built: boolean | number = false) => AsyncStorage.setItem(dailyKey, JSON.stringify({ ctx: 'x', outfit, built }));

describe('falsche Teile in der Suche', () => {
  const wrongFirst = (first: (text: string) => ReturnType<typeof raw>[]) => {
    shop = (text) => [...first(text), ...right(text)];
  };
  const all: [string, (text: string) => ReturnType<typeof raw>[]][] = [
    [
      'nur am Namen zu erkennen (Shop nennt keine Kategorie)',
      (t) =>
        wanted(t) === 'shoes'
          ? [raw('top', 'Strickpullover', undefined, false)]
          : [
              raw('shoes', 'Canal Suede Slip-On Shoes', undefined, false),
              raw('shoes', 'Wildleder Mokassins', undefined, false),
              raw('dress', 'Strickkleid', undefined, false),
            ],
    ],
    [
      'nur an der Kategorie zu erkennen (Name sagt nichts)',
      (t) =>
        (['shoes', 'top', 'bottom', 'outer', 'dress', 'bag'] as Kind[])
          .filter((k) => k !== wanted(t))
          .map((k) => raw(k, 'Canal Suede')),
    ],
  ];
  it.each(all)('neue Outfits, %s', async (_name, first) => {
    wrongFirst(first);
    const early: Outfit[][] = [];
    const looks = await make((o) => early.push(o));
    expect(looks).toHaveLength(3);
    [...looks, ...early.flat()].forEach(whole);
  });
  it.each(all)('Outfit des Tages, %s', async (_name, first) => {
    wrongFirst(first);
    const o = await liveDailyOutfit(request, 'de', DAY);
    expect(o).not.toBeNull();
    whole(o!);
  });
  it('gibt es bei der Pullover-Suche nur Schuhe, kommt gar kein Outfit statt eines falschen', async () => {
    shop = (t) => (wanted(t) === 'top' ? [raw('shoes', 'Canal Suede Slip-On Shoes')] : right(t));
    expect(await make()).toEqual([]);
    expect(await liveDailyOutfit(request, 'de', DAY)).toBeNull();
  });
  it('Tauschen: in der Pullover-Liste steht nie ein Schuh, auch nicht aus älteren Outfits', async () => {
    const o = stored('alt', GOOD);
    const found = await searchSwapOptions(o, o.items[0], remoteProvider());
    expect(found.length).toBeGreaterThan(0);
    found.forEach((p) => expect(kinds.get(p.id)).toBe('top'));
    const old = stored('liste', [
      ['top', 'shoes', 'Canal Suede Slip-On Shoes'],
      ['top', 'top', 'Merino Pullover'],
    ]).items;
    expect(alternativesFor(o.items[0], { ...o, options: { top: old } }).map((p) => kinds.get(p.id))).toEqual(['top']);
  });
});

describe('ausverkaufte Teile', () => {
  it('neue Outfits: was im Shop schon weg ist, steht in keinem Outfit und kostet keine Foto-Prüfung', async () => {
    shop = (t) => right(t).map((p, i) => (i % 2 ? p : (soldOut.add(`c3-${p.id}`), p)));
    const early: Outfit[][] = [];
    const looks = await make((o) => early.push(o));
    expect(looks).toHaveLength(3);
    [...looks, ...early.flat()].forEach((o) => {
      whole(o);
      o.items.forEach((p) => expect(soldOut.has(p.id)).toBe(false));
    });
    expect(photoChecked.filter((id) => soldOut.has(id))).toEqual([]);
    // (die Lager-Abfrage lässt höchstens 10 Teile pro Sekunde zu)
  }, 20_000);
  it('Abfrage nicht erreichbar: Outfits kommen trotzdem (Stand der Suche)', async () => {
    freshDown = true;
    expect(await make()).toHaveLength(3);
  });
  it('Tauschen: ein ausverkauftes Teil wird nicht mehr angeboten', () => {
    const o = stored('alt', GOOD);
    const [a, b] = stored('liste', [
      ['top', 'top', 'Merino Pullover'],
      ['top', 'top', 'Kaschmir Pullover'],
    ]).items;
    expect(alternativesFor(o.items[0], { ...o, options: { top: [{ ...a, soldOut: true }, b] } }).map((p) => p.id)).toEqual([
      b.id,
    ]);
  });
});

describe('gespeichertes Outfit des Tages', () => {
  it('Davins Outfit vom 23.12. (zwei Paar Schuhe) wird durch ein richtiges ersetzt, auch wenn heute schon gebaut wurde', async () => {
    await save(stored('davin', DAVIN), true);
    const o = await liveDailyOutfit(request, 'de', DAY);
    expect(o!.id).not.toBe('davin');
    whole(o!);
    // und beim nächsten Start bleibt das neue stehen, ohne neue Suche
    const searches = calls.search;
    expect((await liveDailyOutfit(request, 'de', DAY))!.id).toBe(o!.id);
    expect(calls.search).toBe(searches);
  });
  it('ein falsches Outfit im Vorrat wird nie genommen', async () => {
    await AsyncStorage.setItem('ob.daily.pool.v1.men', JSON.stringify([{ day: DAY, outfit: stored('vorrat', DAVIN) }]));
    const o = await liveDailyOutfit(request, 'de', DAY, [stored('favorit', DAVIN)]);
    expect(['vorrat', 'favorit']).not.toContain(o!.id);
    whole(o!);
  });
  it('sagt nur die Kategorie, dass es ein Schuh ist, fällt das Outfit bei der Abfrage auf', async () => {
    const o = stored('leise', [['top', 'shoes', 'Canal Suede'], ...GOOD.slice(1)]);
    freshCategory.set(o.items[0].id, ['apparel-accessories', 'shoes', 'slippers']);
    await save(o);
    expect((await liveDailyOutfit(request, 'de', DAY))!.id).not.toBe('leise');
  });
  it('ausverkauft: zuerst ein früheres Outfit, das es noch gibt – ohne neue Suche', async () => {
    const weg = stored('weg', GOOD);
    const auchWeg = stored('auchweg', GOOD);
    soldOut = new Set([weg.items[0].id, auchWeg.items[2].id]);
    await save(weg, true);
    await rememberForDaily([auchWeg, stored('da', GOOD)], DAY);
    expect((await liveDailyOutfit(request, 'de', DAY))!.id).toBe('da');
    expect(calls.search).toBe(0);
  });
  /** wie eine Stunde später: der gemerkte Lagerstand gilt nicht mehr */
  const later = async () => {
    forgetFresh();
    await AsyncStorage.setItem(dailyKey, (await AsyncStorage.getItem(dailyKey))!.replace(/"checkedAt":\d+/g, '"checkedAt":1'));
  };
  it('ausverkauft: nur dieses Teil wird kostenlos ersetzt, ohne neue Suche und ohne KI', async () => {
    const first = (await liveDailyOutfit(request, 'de', DAY))!;
    const gone = first.items.find((p) => p.slot === 'top')!;
    soldOut.add(gone.id);
    await later();
    const paid = { search: calls.search, photos: photoChecked.length };
    const second = (await liveDailyOutfit(request, 'de', DAY))!;
    whole(second);
    expect(second.id).toBe(first.id);
    expect(second.items.map((p) => p.id)).not.toContain(gone.id);
    expect(second.items.filter((p) => first.items.some((q) => q.id === p.id))).toHaveLength(first.items.length - 1);
    expect({ search: calls.search, photos: photoChecked.length }).toEqual(paid);
    // und so bleibt es für heute
    expect((await liveDailyOutfit(request, 'de', DAY))!.items.map((p) => p.id)).toEqual(second.items.map((p) => p.id));
  });
  it('alles ausverkauft und nichts Früheres da: kein zweites Mal am selben Tag bauen (Kosten)', async () => {
    const first = (await liveDailyOutfit(request, 'de', DAY))!;
    Object.values(first.options ?? {}).forEach((list) => list!.forEach((p) => soldOut.add(p.id)));
    first.items.forEach((p) => soldOut.add(p.id));
    await later();
    const searches = calls.search;
    expect(await liveDailyOutfit(request, 'de', DAY)).toBeNull();
    expect(calls.search).toBe(searches);
  });
  it('findet sich nichts Passendes, wird am selben Tag nicht bei jedem Öffnen neu gebaut', async () => {
    shop = (t) => (wanted(t) === 'top' ? [raw('shoes', 'Canal Suede Slip-On Shoes')] : right(t));
    expect(await liveDailyOutfit(request, 'de', DAY)).toBeNull();
    const searches = calls.search;
    expect(await liveDailyOutfit(request, 'de', DAY)).toBeNull();
    expect(calls.search).toBe(searches);
  });
  it('passt es wieder nicht (z. B. noch eine No-Go-Farbe), wird höchstens zweimal am Tag gebaut (Kosten)', async () => {
    await save(stored('davin', DAVIN), 2);
    expect(await liveDailyOutfit(request, 'de', DAY)).toBeNull();
    expect(calls.search).toBe(0);
  });
  it('alte Tage werden weggeräumt', async () => {
    await AsyncStorage.setItem('ob.daily.v5.2026-12-20.men', '{}');
    await save(stored('gut', GOOD));
    await liveDailyOutfit(request, 'de', DAY);
    expect((await AsyncStorage.getAllKeys()).filter((k) => k.startsWith('ob.daily.v5.'))).toEqual([dailyKey]);
  });
  it('alles gut und lieferbar: das Outfit bleibt, mit aktuellem Preis', async () => {
    await save(stored('gut', GOOD));
    freshPrice = 55;
    const o = await liveDailyOutfit(request, 'de', DAY);
    expect(o!.id).toBe('gut');
    expect(o!.items.map((p) => p.price)).toEqual([55, 55, 55]);
    expect(calls.search).toBe(0);
  });
});

describe('Teile, deren Foto sich nicht freistellen lässt (sie fehlen sonst im Bild)', () => {
  const sweater = () => stored('ersatz', [['top', 'top', 'Merino Pullover']]).items[0];
  it('Outfit des Tages: das Teil wird aus der Tausch-Liste ersetzt', async () => {
    const o = stored('blass', GOOD);
    mockUncuttable.add(o.items[0].id);
    await save({ ...o, options: { top: [o.items[0], sweater()] } });
    const now = (await liveDailyOutfit(request, 'de', DAY))!;
    whole(now);
    expect(now.items.map((p) => p.id)).toEqual(['c3-ersatz0', 'c3-blass1', 'c3-blass2']);
    expect(calls.search).toBe(0);
  });
  it('Outfit aus dem Vorrat (ohne Tausch-Liste) wird dann gar nicht genommen', async () => {
    const o = stored('vorrat', GOOD);
    mockUncuttable.add(o.items[0].id);
    await rememberForDaily([o, stored('klar', GOOD)], DAY);
    expect((await liveDailyOutfit(request, 'de', DAY))!.id).toBe('klar');
  });
  it('ersetzt wird nur durch geprüfte, lieferbare und freistellbare Teile derselben Art', async () => {
    const o = stored('alt', GOOD);
    const [weg, blass, ungeprueft, gut] = stored('liste', [
      ['top', 'top', 'Merino Pullover'],
      ['top', 'top', 'Kaschmir Pullover'],
      ['top', 'top', 'Woll Pullover'],
      ['top', 'top', 'Strickpullover'],
    ]).items;
    soldOut.add(weg.id);
    mockUncuttable.add(blass.id);
    const options = { top: [weg, blass, { ...ungeprueft, photoOk: false }] };
    expect(await substituteFor(o.items[0], { ...o, options })).toBeNull();
    expect((await substituteFor(o.items[0], { ...o, options: { top: [...options.top, gut] } }))!.id).toBe(gut.id);
    expect(photoChecked).toEqual([]);
  });
  it('inzwischen teurer geworden: von selbst kommt nichts ins Outfit, das über dem Budget liegt', async () => {
    const o = stored('alt', GOOD); // 3 Teile zu je 40 €
    const options = { top: stored('neu', [['top', 'top', 'Strickpullover']]).items };
    const within = (maxBudget: number) => substituteFor(o.items[0], { ...o, options, request: { ...o.request, maxBudget } });
    freshPrice = 55;
    expect(await within(130)).toBeNull();
    expect((await within(140))!.price).toBe(55);
  });
});

describe('Schuhe, die schon auf dem Shop-Foto abgeschnitten sind (Davin 24.12.: „nur zur Hälfte zu sehen“)', () => {
  const shoesOf = (o: Outfit) => o.items.find((p) => p.slot === 'shoes')!;
  it('Outfit des Tages: ein ganzes, schon geprüftes Paar kommt kostenlos an die Stelle', async () => {
    const o = stored('halb', GOOD);
    const [auchHalb, ganz] = stored('paar', [
      ['shoes', 'shoes', 'Loafer Leder'],
      ['shoes', 'shoes', 'Loafer Wildleder'],
    ]).items;
    mockCropped.add(shoesOf(o).id).add(auchHalb.id);
    await save({ ...o, options: { shoes: [auchHalb, ganz] } });
    const now = (await liveDailyOutfit(request, 'de', DAY))!;
    whole(now);
    expect(now.id).toBe('halb');
    expect(shoesOf(now).id).toBe(ganz.id);
    expect(calls.search).toBe(0);
    expect(photoChecked).toEqual([]);
  });
  it('gilt auch für alle anderen Teile, die sich nicht sauber freistellen lassen (weißes T-Shirt auf Weiß)', async () => {
    const o = stored('zerfranst', GOOD);
    const [auch, sauber] = stored('neu', [
      ['top', 'top', 'Strickpullover'],
      ['top', 'top', 'Strickpullover Rippe'],
    ]).items;
    mockCropped.add(o.items[0].id).add(auch.id);
    expect((await substituteFor(o.items[0], { ...o, options: { top: [auch, sauber] } }))!.id).toBe(sauber.id);
    expect(photoChecked).toEqual([]);
  });
  it('gibt es keinen Ersatz, bleibt das Outfit des Tages stehen; aus dem Vorrat kommt lieber ein anderes', async () => {
    const o = stored('halb', GOOD);
    mockCropped.add(shoesOf(o).id);
    await save(o);
    expect((await liveDailyOutfit(request, 'de', DAY))!.id).toBe('halb');
    await AsyncStorage.clear();
    await rememberForDaily([o, stored('klar', GOOD)], DAY);
    expect((await liveDailyOutfit(request, 'de', DAY))!.id).toBe('klar');
  });
});

it('richtige Teile bleiben erlaubt (Overshirt als Jacke, Oxford-Hemd, Strickjacke, Dress Shirt, Nike Blazer)', () => {
  const ok = (slot: Product['slot'], type: Product['type'], name: string, category?: string[]) =>
    expect([name, wrongKind({ name: { de: name, en: name }, slot, type }, category)]).toEqual([name, false]);
  ok('outer', 'jacket', 'Overshirt Wolle grau', ['clothing', 'shirts-tops', 'overshirts-2']);
  ok('outer', 'jacket', 'Strickjacke grob', ['clothing', 'shirts-tops', 'cardigans-2']);
  ok('outer', 'blazer', 'Suede Blazer', ['clothing', 'outerwear', 'coats-jackets', 'blazers']);
  ok('top', 'sweater', 'Strickjacke Kaschmir creme', ['clothing', 'outerwear', 'coats-jackets']);
  ok('top', 'shirt', 'Oxford Hemd hellblau', ['clothing', 'shirts-tops', 'shirts-2']);
  ok('top', 'shirt', 'Slim Fit Dress Shirt', ['clothing', 'shirts-tops', 'shirts-2', 'dress-shirts']);
  ok('bottom', 'skirt', 'Midirock Satin', ['clothing', 'skirts']);
  ok('shoes', 'sneakers', "Nike Blazer Mid '77", ['shoes', 'sneakers']);
  ok('accessory', 'bag', 'Tote Bag Leder', ['handbags-wallets-cases', 'handbags']);
  ok('accessory', 'watch', 'Automatik Chronograph', ['jewelry', 'watches']);
  ok('accessory', 'scarf', 'Kaschmir Schal', ['clothing-accessories', 'scarves-shawls']);
  ok('head', 'beanie', 'Feinstrick Mütze', ['clothing-accessories', 'hats']);
  ok('top', 'sweater', 'Merino', ['ganz-neue-kategorie']);
  // Details hinter „mit“ sagen nichts über die Art
  ok('outer', 'coat', 'Mantel mit Gürtel');
  ok('bottom', 'skirt', 'Midirock mit Eingrifftaschen');
  ok('top', 'sweater', 'Strickjacke mit Brusttasche');
  ok('accessory', 'bag', 'Shopper Canvas', ['luggage-bags', 'tote-bags']);
});

it('Jeansjacke, Jeanshemd und Band-Shirts sind keine Hosen und keine Röcke (Fund vom 24.12.: sie flogen alle raus)', () => {
  const wrong = (slot: Product['slot'], type: Product['type'], name: string, category?: string[]) =>
    wrongKind({ name: { de: name, en: name }, slot, type }, category);
  [
    'Jeansjacke Oversized',
    'Herren Jeans Jacke',
    'Trucker Jeansjacke mit Fell',
    'Rock Rebel Lederjacke',
    'Multi-Taschen Weste',
  ].forEach((n) => expect([n, wrong('outer', 'jacket', n)]).toEqual([n, false]));
  ['Jeanshemd', 'Westernhemd Jeans', 'Jeansbluse'].forEach((n) => expect([n, wrong('top', 'shirt', n)]).toEqual([n, false]));
  ['Hard Rock T-Shirt', 'Rock Band Tee', 'Rock ’n’ Roll Shirt'].forEach((n) =>
    expect([n, wrong('top', 'tshirt', n)]).toEqual([n, false]),
  );
  expect(wrong('outer', 'jacket', 'Kimono Satin', ['clothing', 'shirts-tops'])).toBe(false);
  // was wirklich nicht dorthin gehört, bleibt draußen
  ['Slim Fit Jeans', 'Jeans Hose', 'Jeansrock', 'Minirock', 'Rock Plissee', 'Midi Skirt', 'Jeanshemd', 'Umhängetasche'].forEach(
    (n) => expect([n, wrong('outer', 'jacket', n)]).toEqual([n, true]),
  );
  // Fund vom 26.12. in den Shopify-Shops
  ['COZY KNIT PANT', 'WAFFLE OVERSIZED LONG SLEEVE TOP'].forEach((n) => expect([n, wrong('outer', 'coat', n)]).toEqual([n, true]));
  expect(wrong('outer', 'jacket', 'Long Sleeve Quilted Jacket')).toBe(false);
  ['Slim Fit Jeans', 'Baggy Jeans blau', 'Faltenrock', 'Rock schwarz', 'Jeansjacke', 'Lederjacke'].forEach((n) =>
    expect([n, wrong('top', 'shirt', n)]).toEqual([n, true]),
  );
});

it('Koffer-Kategorie (Tasche) landet nie auf dem Platz eines Kleidungsstücks', () => {
  const p = { name: { de: 'Canal Suede', en: 'Canal Suede' }, slot: 'top' as const, type: 'sweater' as const };
  expect(wrongKind(p, ['luggage-bags', 'tote-bags'])).toBe(true);
});
