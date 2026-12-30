/**
 * Gratis-Produktsuche über den Shopify-Katalog und die Reihenfolge der Quellen – ohne Internet.
 * @jest-environment node
 */
import { applyFresh, fetchFresh, forgetFresh, needsRefresh, type Fresh } from '@/services/products/fresh';
import { postApi } from '@/services/api';
import { fulfillPlans } from '@/services/products/fulfill';
import { remoteProvider } from '@/services/products/remote';
import {
  forgetSearches,
  forgetToken,
  fromShopify,
  refreshShopify,
  shopifyProvider,
  shopPhotos,
  type ShopifyProduct,
} from '@/services/products/shopify.server';
import { activeSources, knownId, liveProducts, refreshLive } from '@/services/products/sources.server';
import type { ProductQuery } from '@/services/products/types';
import { scoped } from '@/services/requestScope.server';
import { resetSubrequests } from '@/services/subrequests.server';
import { defaultRequest, type Product } from '@/services/types';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/services/api', () => ({ postApi: jest.fn() }));
const mockPost = postApi as jest.MockedFunction<typeof postApi>;

// echte Nummern aus shopifyShops.server.ts
const PERCIVAL = '14798488'; // Kleidung nicht Foto 1 → der Katalog sieht nach
const APC = '90009731459'; // Kleidung Foto 1 → der Shop wird direkt gefragt, Schuhe Foto 3
const COLE_BUXTON = '5510234230'; // bloße Zahlen = britische Größen

const sweater: ProductQuery = { slot: 'top', type: 'sweater', gender: 'men', text: "men's wool sweater" } as ProductQuery;
const shoes: ProductQuery = { slot: 'shoes', type: 'sneakers', gender: 'men', text: "men's white sneakers" } as ProductQuery;

const photo = (n: number | string) => `https://cdn.shopify.com/s/files/1/a/${n}.jpg?v=1`;
const item = (over: Partial<ShopifyProduct> = {}, variant: Record<string, unknown> = {}, shop = PERCIVAL): ShopifyProduct => ({
  title: 'Wool Sweater',
  media: [1, 2, 3].map((n) => ({ type: 'image', url: photo(n) })),
  options: [{ name: 'Size', values: [{ label: 'M' }, { label: 'L' }] }],
  variants: [
    {
      id: 'gid://shopify/ProductVariant/111',
      url: 'https://shop.example/products/wool-sweater?variant=111',
      price: { amount: 12900, currency: 'EUR' },
      availability: { available: true },
      options: [{ name: 'Color', label: 'Navy' }],
      seller: { id: `gid://shopify/Shop/${shop}`, url: 'https://shop.example' },
      ...variant,
    },
  ],
  ...over,
});

/** antwortet wie Shopify: Zugang, dann eine Antwort je Abfrage (Zahl = nur dieser Fehler-Code) */
function shopify(answer: (tool: string, catalog: Record<string, any>, url: string) => unknown) {
  const calls = { login: 0, catalog: [] as { url: string; tool: string; auth: boolean; catalog: Record<string, any> }[] };
  const fetchImpl = (async (url: string, init: { body: string; headers: Record<string, string> }) => {
    if (String(url).includes('access_token')) {
      calls.login++;
      return Response.json({ access_token: 't' });
    }
    const { name, arguments: args } = JSON.parse(init.body).params;
    calls.catalog.push({ url, tool: name, auth: !!init.headers.Authorization, catalog: args.catalog });
    const a = answer(name, args.catalog, url);
    return typeof a === 'number' ? new Response('x', { status: a }) : Response.json({ result: { structuredContent: a } });
  }) as unknown as typeof fetch;
  return { config: { key: { clientId: 'id', clientSecret: 'secret' }, fetchImpl, retryDelayMs: 0 }, calls, fetchImpl };
}

beforeEach(() => {
  resetSubrequests();
  forgetToken();
  forgetSearches();
  forgetFresh();
  mockPost.mockReset();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe('ein Treffer', () => {
  it('wird ein Teil mit Preis, Direkt-Link und Farbe aus der Auswahl', () => {
    const p = fromShopify(item(), sweater)!;
    expect(p).toMatchObject({ id: 'sh-111', brand: 'Percival', price: 129, source: 'channel3' });
    expect(p.url).toBe('https://shop.example/products/wool-sweater?variant=111');
    expect(p.colorName.de).toBe('Marine');
  });

  it('nur bekannte Shops, nur Euro, nur lieferbar, nichts für Kinder', () => {
    expect(fromShopify(item({}, {}, '1'), sweater)).toBeNull();
    expect(fromShopify(item({}, { price: { amount: 12900, currency: 'USD' } }), sweater)).toBeNull();
    expect(fromShopify(item({}, { availability: { available: false } }), sweater)).toBeNull();
    expect(fromShopify(item({ title: 'Kids Wool Sweater' }), sweater)).toBeNull();
  });
});

it('Fotos: die Stelle des Shops zuerst, Rückseite zuletzt', () => {
  const media = [photo('back'), photo(2), photo(3)].map((url) => ({ type: 'image', url }));
  const names = shopPhotos(media, [3, 1]).map((u) => /(\w+)\.jpg\?width=1000$/.exec(u)?.[1]);
  expect(names).toEqual(['3', '2', 'back']);
});

describe('Suche', () => {
  it('fragt nur ausgesuchte Shops, neu, nach Deutschland, und holt den Zugang nur einmal', async () => {
    const s = shopify(() => ({ products: [item()] }));
    const provider = shopifyProvider(s.config);
    await Promise.all([provider.search(sweater), provider.search({ ...sweater, text: 'x' })]);
    expect(s.calls.login).toBe(1);
    const { filters } = s.calls.catalog[0].catalog;
    expect(filters).toMatchObject({ ships_to: { country: 'DE' }, condition: ['new'] });
    expect(filters.shops).toContain(`gid://shopify/Shop/${PERCIVAL}`);
    // gleiche Suche innerhalb von 10 Minuten: keine neue Abfrage
    await provider.search(sweater);
    expect(s.calls.catalog).toHaveLength(2);
  });

  it('sucht nur in der gesuchten Art und Farbe; bei wenigen Treffern noch einmal ohne Farbe', async () => {
    const coat: ProductQuery = { slot: 'outer', type: 'coat', gender: 'women', text: "women's camel wool coat" } as ProductQuery;
    const camel = item({ title: 'Wool Coat' });
    const s = shopify((_t, c) => ({ products: c.filters.attributes.length > 1 ? [camel] : [camel, item({ title: 'Wool Coat' }, { id: 'gid://shopify/ProductVariant/222' })] }));
    expect(await shopifyProvider(s.config).search(coat)).toHaveLength(2);
    const [first, second] = s.calls.catalog.map((c) => c.catalog.filters);
    const gender = { name: 'Target gender', values: ['Female'] };
    expect(first.categories).toEqual(['gid://shopify/TaxonomyCategory/aa-1-10-2']);
    expect(first.attributes).toEqual([gender, { name: 'Color', values: ['Beige', 'Brown'] }]);
    expect(second).toEqual({ ...first, attributes: [gender] });
  });

  it('warme Jacke gesucht: echte warme zuerst, Fleece und Westen zuletzt; sonst bleibt die Reihenfolge', async () => {
    const names = ['Wool Fleece Jacket', 'Padded Vest', 'Field Jacket', 'Quilted Jacket', 'Fleece Lined Parka'];
    const s = shopify(() => ({
      products: names.map((title, i) => item({ title }, { id: `gid://shopify/ProductVariant/${i + 1}` })),
    }));
    const found = async (text: string) =>
      (await shopifyProvider(s.config).search({ slot: 'outer', type: 'jacket', gender: 'men', text })).map((p) => p.id);
    expect(await found("men's warm padded jacket")).toEqual(['sh-4', 'sh-5', 'sh-3', 'sh-1', 'sh-2']);
    expect(s.calls.catalog[0].catalog.query).toBe("men's padded jacket");
    // PER_SHOP: das fünfte Teil desselben Shops steht ohnehin hinten
    expect(await found("men's field jacket")).toEqual(['sh-1', 'sh-2', 'sh-3', 'sh-4', 'sh-5']);
    expect(await found("men's padded vest")).toEqual(['sh-1', 'sh-2', 'sh-3', 'sh-4', 'sh-5']);
  });
  it('zu viele Anfragen: versucht es noch einmal', async () => {
    let n = 0;
    const s = shopify(() => (n++ < 2 ? 429 : { products: [item()] }));
    expect(await shopifyProvider(s.config).search(sweater)).toHaveLength(1);
    expect(n).toBe(3);
  });
});

describe('ohne Schlüssel (nur zum Testen)', () => {
  it('kein Zugang nötig, zwei Seiten zu je 10; ohne zweite Seite reicht die erste', async () => {
    const other = item({}, { id: 'gid://shopify/ProductVariant/222' });
    for (const second of [{ products: [other] }, 500]) {
      resetSubrequests();
      forgetSearches();
      let page = 0;
      const s = shopify(() => (page++ ? second : { products: [item()], pagination: { cursor: 'c' } }));
      const found = await shopifyProvider({ ...s.config, key: null }).search(sweater);
      expect(found).toHaveLength(second === 500 ? 1 : 2);
      expect(s.calls.login).toBe(0);
      expect(s.calls.catalog.map((c) => [c.auth, c.catalog.pagination])).toEqual([
        [false, { limit: 10 }],
        [false, { limit: 10, cursor: 'c' }],
      ]);
    }
  });
});

// Davin 27.12.: beim Tauschen standen vier Schuhe derselben Marke oben
it('füllt ein Shop die erste Seite nicht, wird ganz normal geblättert; kommt aus anderen Shops fast nichts, auch', async () => {
  const of = (shop: string, ids: number[]) => ids.map((i) => item({}, { id: `gid://shopify/ProductVariant/${i}` }, shop));
  const two = shopify((_t, { pagination }) =>
    pagination.cursor ? { products: of(PERCIVAL, [9]) } : { products: [...of(COLE_BUXTON, [1, 2]), ...of(PERCIVAL, [3])], pagination: { cursor: 'c' } },
  );
  await shopifyProvider({ ...two.config, key: null }).search(sweater);
  expect(two.calls.catalog.map((c) => c.catalog.pagination.cursor)).toEqual([undefined, 'c']);
  const few = shopify((_t, { filters, pagination }) =>
    pagination.cursor
      ? { products: of(COLE_BUXTON, [9]) }
      : filters.shops.includes(`gid://shopify/Shop/${COLE_BUXTON}`)
        ? { products: of(COLE_BUXTON, [1, 2, 3, 4]), pagination: { cursor: 'c' } }
        : { products: of(PERCIVAL, [5]) },
  );
  const found = await shopifyProvider({ ...few.config, key: null }).search({ ...sweater, text: 'cable knit sweater' });
  expect(few.calls.catalog.map((c) => c.catalog.pagination.cursor)).toEqual([undefined, undefined, 'c']);
  expect(found).toHaveLength(6);
});

it('füllt ein Shop die erste Seite, holt die zweite Abfrage andere Shops dazu; vorne stehen höchstens zwei je Shop', async () => {
  const of = (shop: string, ids: number[]) => ids.map((i) => item({}, { id: `gid://shopify/ProductVariant/${i}` }, shop));
  const s = shopify((_t, { filters }) =>
    filters.shops.includes(`gid://shopify/Shop/${COLE_BUXTON}`)
      ? { products: [...of(COLE_BUXTON, [1, 2, 3, 4]), ...of(PERCIVAL, [5])], pagination: { cursor: 'c' } }
      : { products: of(PERCIVAL, [5, 6, 7, 8, 9]) },
  );
  const found = await shopifyProvider({ ...s.config, key: null }).search(sweater);
  const [one, two] = s.calls.catalog.map((c) => c.catalog);
  expect(s.calls.catalog).toHaveLength(2);
  expect(two.pagination).toEqual({ limit: 10 });
  expect(two.filters.shops).toHaveLength(one.filters.shops.length - 1);
  expect({ ...two.filters, shops: [] }).toEqual({ ...one.filters, shops: [] });
  expect(found.map((p) => p.id.replace(/^.*[.-]/, '')).sort()).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9']);
  expect(found.slice(0, 3).filter((p) => p.brand === 'Cole Buxton')).toHaveLength(2);
});

describe('direkt beim Shop nachsehen', () => {
  const id = `sh-${APC}.111`;
  it('Shops mit passendem erstem Foto stehen in der Nummer, zwei davon kommen vor jedem anderen', async () => {
    expect(fromShopify(item({}, {}, APC), sweater)?.id).toBe(id);
    const list = [PERCIVAL, PERCIVAL, APC, APC, APC].map((shop, i) => item({}, { id: `gid://shopify/ProductVariant/${i}` }, shop));
    const found = await shopifyProvider(shopify(() => ({ products: list })).config).search(sweater);
    expect(found.map((p) => p.id.includes('.'))).toEqual([true, true, false, true, false]);
  });

  it('fragt den Shop ohne Schlüssel; Link und Fotos bleiben die der Suche', async () => {
    const s = shopify(() => ({ product: item({ options: [{ name: 'Size', values: [{ label: 'M', exists: true, available: true }] }] }, { url: undefined, seller: undefined }) }));
    const [f] = await refreshShopify([id], s.config);
    expect(s.calls.login).toBe(0);
    expect(s.calls.catalog).toMatchObject([{ url: 'https://apc-paris.myshopify.com/api/ucp/mcp', auth: false }]);
    expect(f).toMatchObject({ status: 'ok', price: 129, sizes: [['M', true]] });
    expect(f).not.toHaveProperty('photos');
    const p = fromShopify(item({}, {}, APC), sweater)!;
    expect(applyFresh(p, f as Fresh)).toMatchObject({ url: p.url, shop: p.shop, gallery: p.gallery, price: 129 });
  });

  it('antwortet der Shop nicht, hilft der Katalog', async () => {
    const s = shopify((_t, _c, url) => (url.includes('myshopify') ? 403 : { product: item({}, {}, APC) }));
    const [f] = await refreshShopify([id], s.config);
    expect(f).toMatchObject({ status: 'ok', viaCatalog: true });
    expect(f).toHaveProperty('photos.length', 3);
  });
});

describe('Preis und Größen nachsehen', () => {
  const values = (list: [string, boolean][]) => [
    { name: 'Size', values: list.map(([label, available]) => ({ label, exists: true, available })) },
  ];
  const look = async (id: string, answer: unknown) => (await refreshShopify([id], shopify(() => answer).config))[0];

  it('nennt lieferbare Größen und alle Fotos', async () => {
    const f = await look('sh-111', { product: item({ options: values([['M', false], ['L', true]]) }) });
    expect(f).toMatchObject({ status: 'ok', price: 129, sizes: [['M', false], ['L', true]] });
    expect(f).toHaveProperty('photos.length', 3);
  });

  it('rechnet britische Schuhgrößen um, Herren und Damen verschieden', async () => {
    const product = item({ options: values([['8', true]]) }, {}, COLE_BUXTON);
    expect(await look('sh-m111', { product })).toMatchObject({ sizes: [['EU 42', true]] });
    expect(await look('sh-w111', { product })).toMatchObject({ sizes: [['EU 41', true]] });
  });

  it('ausverkauft, nicht mehr da, Fehler', async () => {
    expect(await look('sh-111', { product: item({ options: values([['M', false]]) }) })).toMatchObject({ status: 'soldout' });
    expect(await look('sh-111', { messages: [{ code: 'not_found' }] })).toMatchObject({ status: 'soldout' });
    // Fehler = nicht geprüft (nie „ausverkauft“ behaupten)
    expect(await look('sh-111', 500)).toEqual({ id: 'sh-111', status: 'unknown' });
  });
});

describe('Reihenfolge der Quellen', () => {
  const env = process.env;
  const realFetch = global.fetch;
  beforeEach(() => {
    process.env = { ...env, SHOPIFY_CLIENT_ID: 'id', SHOPIFY_CLIENT_SECRET: 's', CHANNEL3_API_KEY: 'k' };
  });
  afterEach(() => {
    process.env = env;
    global.fetch = realFetch;
  });
  const setup = (answer: unknown) => {
    const s = shopify(() => answer);
    const channel3: string[] = [];
    global.fetch = (async (url: string, init: { body: string }) => {
      if (String(url).includes('shopify.com')) return s.fetchImpl(url, init as never);
      channel3.push(String(url));
      return Response.json({ products: [], offers: [] });
    }) as never;
    return channel3;
  };

  it('Shopify hat Treffer: Channel3 wird nicht gefragt', async () => {
    const channel3 = setup({ products: [item()] });
    expect(activeSources()).toEqual(['shopify', 'channel3']);
    expect(await liveProducts()!.search(sweater)).toHaveLength(1);
    expect(channel3).toHaveLength(0);
  });

  it('Shopify leer oder gestört: Channel3 springt ein', async () => {
    for (const answer of [{ products: [] }, 500]) {
      resetSubrequests();
      forgetSearches();
      const channel3 = setup(answer);
      await liveProducts()!.search({ ...sweater, text: `Reserve ${JSON.stringify(answer)}` });
      expect(channel3.length).toBeGreaterThan(0);
    }
  });

  it('ohne Schlüssel wie bisher nur Channel3; ganz ohne Schlüssel keine Quelle', () => {
    delete process.env.SHOPIFY_CLIENT_ID;
    expect(activeSources()).toEqual(['channel3']);
    process.env.SHOPIFY_KEYLESS = '1';
    expect(activeSources()).toEqual(['shopify', 'channel3']);
    delete process.env.SHOPIFY_KEYLESS;
    delete process.env.CHANNEL3_API_KEY;
    expect(liveProducts()).toBeNull();
  });

  it('jedes Teil wird bei seiner Quelle nachgesehen, Reihenfolge wie gefragt', async () => {
    const channel3 = setup({ product: item() });
    const states = await refreshLive(['c3-a', 'sh-111']);
    expect(states.map((s) => s.id)).toEqual(['c3-a', 'sh-111']);
    expect(states[1]).toMatchObject({ status: 'ok' });
    expect(channel3).toHaveLength(1);
    expect([knownId('sh-m1'), knownId('c3-a'), knownId('sh-x'), knownId('demo-1')]).toEqual([true, true, false, false]);
  });
});

describe('App', () => {
  const piece = (id: string) => ({ ...fromShopify(item(), sweater)!, id }) as Product;
  const answerAll = (extra: object = {}) =>
    mockPost.mockImplementation(async (_path, body) =>
      Response.json({
        items: (body as { ids: string[] }).ids.map((id) => ({
          id,
          status: 'ok',
          price: 129,
          currency: 'EUR',
          url: 'https://shop.example/products/a',
          shop: 'shop.example',
          photos: [photo(9), photo(1)],
          checkedAt: Date.now(),
          ...extra,
        })),
      }),
    );

  it('nach 10 Minuten neu nachsehen (Channel3: 30)', () => {
    const now = Date.now();
    const old = (id: string) => ({ ...piece(id), checkedAt: now - 11 * 60 * 1000 });
    expect(needsRefresh([old('sh-1'), old('c3-1')], now).map((p) => p.id)).toEqual(['sh-1']);
  });

  it('höchstens 5 Teile pro Sekunde, höchstens 4 je Anfrage', async () => {
    jest.useFakeTimers();
    try {
      answerAll();
      const done = fetchFresh(Array.from({ length: 7 }, (_, i) => piece(`sh-${i + 1}`)));
      await jest.advanceTimersByTimeAsync(500);
      const sizes = () => mockPost.mock.calls.map(([, b]) => (b as { ids: string[] }).ids.length);
      expect(sizes()).toEqual([4, 1]);
      await jest.advanceTimersByTimeAsync(1000);
      expect(sizes()).toEqual([4, 1, 2]);
      expect((await done).size).toBe(7);
    } finally {
      jest.useRealTimers();
    }
  });

  it('Teile, die der Shop selbst nachsieht, warten nicht auf den Katalog, außer die Shops schweigen', async () => {
    jest.useFakeTimers();
    try {
      const direct = (from: number, n: number) => Array.from({ length: n }, (_, i) => piece(`sh-7.${from + i}`));
      const asked = () => mockPost.mock.calls.flatMap(([, b]) => (b as { ids: string[] }).ids).length;
      answerAll({ viaCatalog: true });
      void fetchFresh(direct(100, 12));
      await jest.advanceTimersByTimeAsync(100);
      expect(asked()).toBe(12);
      // alle kamen über den Katalog: ab jetzt gilt dessen Grenze
      await jest.advanceTimersByTimeAsync(2000);
      void fetchFresh(direct(200, 12));
      await jest.advanceTimersByTimeAsync(500);
      expect(asked()).toBe(12 + 5);
      await jest.advanceTimersByTimeAsync(5000);
    } finally {
      jest.useRealTimers();
    }
  });

  it('alle Fotos kommen mit dem Nachsehen; vorsorglich wird nicht nachgesehen', async () => {
    answerAll();
    const { stock } = remoteProvider();
    expect((await stock!([piece('sh-21')], {} as never, true)).size).toBe(0);
    expect(mockPost).not.toHaveBeenCalled();
    const found = (await stock!([piece('sh-21')], {} as never)).get('sh-21');
    expect(found).toMatchObject({ gallery: [photo(9), photo(1)], imageUrl: photo(9) });
  });
});

it('Schuhe behalten Damen oder Herren in der Nummer', () => {
  const p = fromShopify(item({ title: 'White Leather Sneakers' }), shoes);
  expect(p?.id).toBe('sh-m14798488.111');
});

// steht hinten: das Limit pro Sekunde zählt sonst Abfragen aus diesen Runden in den anderen Tests mit
describe('eine ganze Runde ohne Schlüssel', () => {
  const word = (n: number) => `Mx${String(n).replace(/\d/g, (d) => 'abcdefghij'[+d])}x`;
  const PIECES = { sweater: 'top', trousers: 'bottom', loafers: 'shoes' } as const;
  const plan = (color: string) => ({
    title: '',
    description: '',
    pieces: Object.entries(PIECES).map(([type, slot]) => ({ type: type as keyof typeof PIECES, slot, query: `men's ${color} ${type}`, maxPrice: null })),
  });
  /** alle Suchen einer Art finden dieselben 14 Teile, die zweite Seite wiederholt 6 davon; mit neuer Größe = neuer Nummer */
  const find = ({ query = '', filters }: { query?: string; filters?: { shops: string[] } }) => {
    const kind = Object.keys(PIECES).findIndex((t) => query.includes(t));
    const other = query.includes('grey') ? 500 : 0;
    // die zweite Abfrage lässt den Shop weg, der die erste füllt
    const from = filters?.shops.includes(`gid://shopify/Shop/${COLE_BUXTON}`) ? 0 : 4;
    return {
      products: Array.from({ length: 10 }, (_, i) => {
        const n = 100 * (kind + 1) + from + i;
        return item(
          { title: `${word(n)} ${Object.keys(PIECES)[kind]}`, media: [{ type: 'image', url: photo(n) }] },
          { id: `gid://shopify/ProductVariant/${n + other}`, options: [] },
          COLE_BUXTON,
        );
      }),
      pagination: { cursor: 'c' },
    };
  };
  const round = async (limited: (query: string) => boolean) => {
    const s = shopify((tool, catalog) => {
      if (tool !== 'search_catalog') return { product: item({ options: [] }) };
      return limited(catalog.query) ? 429 : find(catalog);
    });
    const config = { ...s.config, key: null, retryDelayMs: 20 };
    const server = async (path: string, body: unknown) => {
      const b = body as { query: ProductQuery; ids: string[]; products: Product[] };
      if (path === '/api/fresh') return Response.json({ items: await refreshShopify(b.ids, config) });
      if (path === '/api/photo-check') return Response.json({ results: Object.fromEntries(b.products.map((p) => [p.id, p.imageUrl])) });
      try {
        return Response.json({ products: await shopifyProvider(config).search(b.query) });
      } catch (error) {
        return Response.json({ error: { reason: (error as { reason: string }).reason, message: '' } }, { status: 502 });
      }
    };
    // jede Anfrage der App ist eine eigene Server-Anfrage mit eigenem Zähler
    mockPost.mockImplementation((path, body) => scoped((_request: Request) => server(path, body))(new Request('http://app/')));
    return fulfillPlans(['navy', 'brown', 'grey'].map(plan), {
      request: { ...defaultRequest(), gender: 'men' },
      provider: remoteProvider(),
      locale: 'de',
      generatedBy: 'gemini',
    });
  };

  it('kein Teil doppelt: nicht in einer Suche und nicht in zwei Outfits', async () => {
    const s = shopify((_t, catalog) => find(catalog));
    const found = await shopifyProvider({ ...s.config, key: null }).search({ ...sweater, text: "men's navy sweater" });
    expect(found).toHaveLength(14);
    expect(new Set(found.map((p) => p.id)).size).toBe(14);

    forgetSearches();
    const outfits = await round(() => false);
    expect(outfits).toHaveLength(3);
    const names = outfits.flatMap((o) => o.items.map((p) => p.name.de));
    expect(names).toHaveLength(9);
    expect(new Set(names).size).toBe(9);
  }, 30_000);

  it('alle Suchen gleichzeitig, Shopify lässt nur wenige durch: warten, nachfragen, trotzdem 3 ganze Outfits', async () => {
    // jede Suche wird 5-mal abgewiesen, das sind alle Versuche des Servers: erst die nächste Anfrage der App klappt
    const tries = new Map<string, number>();
    const outfits = await round((query) => {
      tries.set(query, (tries.get(query) ?? 0) + 1);
      return tries.get(query)! <= 5;
    });
    expect([...tries.values()].every((n) => n > 5)).toBe(true);
    expect(outfits.map((o) => o.items.length)).toEqual([3, 3, 3]);
  }, 30_000);

  it('bleibt Shopify zu, meldet die Suche einen Fehler statt „nichts gefunden“', async () => {
    mockPost.mockImplementation(async () => Response.json({ error: { reason: 'rate', message: '' } }, { status: 502 }));
    await expect(remoteProvider().search(sweater)).rejects.toMatchObject({ reason: 'rate' });
    expect(mockPost).toHaveBeenCalledTimes(3);
  }, 15_000);
});
