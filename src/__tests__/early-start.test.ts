/**
 * Schneller zu den Outfits (Davin 23.12.): die KI-Antwort kommt stückweise, die App sucht schon, während die KI noch
 * am nächsten Outfit schreibt – mit genau denselben Suchen und Prüfungen wie vorher.
 * @jest-environment node
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { POST as searchRoute } from '@/app/api/search+api';
import { POST as stylistRoute } from '@/app/api/stylist+api';
import { askStylist } from '@/services/ai';
import { finishedOutfits } from '@/services/ai/gemini-stylist.server';
import { APP_HEADER, APP_TOKEN, DEVICE_HEADER } from '@/services/appAccess';
import { resetGuardMemory } from '@/services/guard.server';
import { resetQuotaMemory } from '@/services/quota.server';
import { earlySearches } from '@/services/products/early';
import { fetchFresh, forgetFresh, RANK } from '@/services/products/fresh';
import { fulfillPlans } from '@/services/products/fulfill';
import { loadPhotoData, preloadPhotos } from '@/services/products/photoData';
import { rememberVerdicts, resetDeviceVerdicts } from '@/services/products/photoVerdicts';
import { remoteProvider } from '@/services/products/remote';
import type { ProductQuery } from '@/services/products/types';
import { CATALOG } from '@/data/catalog';
import { defaultRequest, type GarmentType, type Product, type Slot } from '@/services/types';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const env = { ...process.env };
const realFetch = global.fetch;
beforeEach(async () => {
  process.env = { ...env, CHANNEL3_API_KEY: 'k', GEMINI_API_KEY: 'g' };
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.UPSTASH_REDIS_REST_URL;
  resetGuardMemory();
  resetQuotaMemory();
  resetDeviceVerdicts();
  forgetFresh();
  await AsyncStorage.clear();
});
afterEach(() => {
  global.fetch = realFetch;
  jest.restoreAllMocks();
});
afterAll(async () => {
  process.env = env;
  // die Lager-Abfragen der letzten Runde auslaufen lassen (höchstens 10 pro Sekunde)
  await new Promise((r) => setTimeout(r, 1500));
});
const until = async (ok: () => boolean) => {
  for (let i = 0; i < 400 && !ok(); i++) await new Promise((r) => setTimeout(r, 5));
  expect(ok()).toBe(true);
};

const item = (id: string, type: GarmentType, slot: Slot): Product => ({
  ...CATALOG[0],
  id,
  // jedes Test-Paar hat eine eigene Marke, sonst gilt es als dasselbe Teil (samePiece.ts)
  brand: `Mx${id.replace(/\d/g, (d) => 'abcdefghij'[+d]).replace(/[^a-z]/gi, '')}x`,
  type,
  slot,
  name: { de: id, en: id },
  gender: 'men',
  price: 50,
  source: 'channel3',
  imageUrl: `https://cdn.trychannel3.com/${id}`,
  gallery: [`https://cdn.trychannel3.com/${id}`, `https://cdn.trychannel3.com/${id}-2`],
});

// steht vorne: das Limit pro Sekunde zählt sonst Abfragen aus den anderen Tests mit
it('Schuhe kommen vor der Kleidung dran, die Reserve zuletzt; wird sie gebraucht, rückt sie vor', async () => {
  const asked: string[][] = [];
  global.fetch = (async (_: string, init: RequestInit) => {
    asked.push(JSON.parse(String(init.body)).ids);
    return Response.json({ items: [] });
  }) as unknown as typeof fetch;
  const many = (name: string, n: number) => Array.from({ length: n }, (_, i) => item(`c3-${name}${i}`, 'sweater', 'top'));
  // 10 pro Sekunde: die ersten 10 gehen sofort raus, der Rest wartet
  const all = [
    fetchFresh(many('erst', 10)),
    fetchFresh(many('reserve', 2), Date.now(), undefined, undefined, RANK.reserve),
    fetchFresh(many('kleidung', 2)),
    fetchFresh(many('schuh', 2), Date.now(), undefined, undefined, RANK.shoes),
    fetchFresh([item('c3-reserve1', 'sweater', 'top')], Date.now(), undefined, undefined, RANK.shoes),
  ];
  await Promise.all(all);
  expect(asked.flat().slice(10)).toEqual([
    'c3-schuh0',
    'c3-schuh1',
    'c3-reserve1',
    'c3-kleidung0',
    'c3-kleidung1',
    'c3-reserve0',
  ]);
});

const PIECES: Record<number, [string, string][]> = {
  0: [
    ['sweater', 'Herren Pullover creme'],
    ['jeans', 'Herren Jeans blau'],
    ['sneakers', 'Herren Sneaker weiß'],
  ],
  1: [
    ['shirt', 'Herren Hemd weiß'],
    ['trousers', 'Herren Chino beige'],
    ['loafers', 'Herren Loafer braun'],
  ],
  2: [
    ['tshirt', 'Herren T-Shirt schwarz'],
    ['trousers', 'Herren Stoffhose grau'],
    ['boots', 'Herren Chelsea Boots'],
  ],
};
const outfit = (i: number) =>
  JSON.stringify({
    title: `Look ${i}`,
    description: 'Mit {Klammern} und "Zitat".',
    pieces: PIECES[i].map(([type, query]) => ({ type, query, maxPrice: 150 - i })),
  });

/** Gemini-Antwort in Stücken; next() schickt das nächste */
function geminiStream(pieces: string[]) {
  const enc = new TextEncoder();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (c) => void (controller = c) });
  let i = 0;
  return {
    response: () => new Response(body, { headers: { 'content-type': 'text/event-stream' } }),
    next() {
      const answer = {
        candidates: [{ content: { parts: [{ text: pieces[i++] }] } }],
        usageMetadata: { promptTokenCount: 3000, candidatesTokenCount: 200 * i },
      };
      const bytes = enc.encode(`data: ${JSON.stringify(answer)}\r\n\r\n`);
      // mitten im Zeichen getrennt: Umlaute dürfen nicht kaputtgehen
      controller.enqueue(bytes.slice(0, 90));
      controller.enqueue(bytes.slice(90));
      if (i === pieces.length) controller.close();
    },
  };
}
const PARTS = [`{"outfits":[${outfit(0)}`, `,${outfit(1)},{"title":"Lo`, `${outfit(2).slice('{"title":"Lo'.length)}]}`];

const WISHES = {
  gender: 'men',
  age: null,
  size: null,
  occasion: null,
  styles: [],
  priceLevel: null,
  maxBudget: null,
  maxItemPrice: null,
  temperature: null,
  rain: false,
  fabrics: [],
  colors: [],
};
const headers = { [APP_HEADER]: APP_TOKEN, [DEVICE_HEADER]: 'd-abcdefgh-ijklmnop', 'Content-Type': 'application/json' };
const stylist = (body: Record<string, unknown>) =>
  stylistRoute(
    new Request('https://app/api/stylist', {
      method: 'POST',
      headers: { ...headers, 'x-ob-trace': 'r-abcdef123' },
      body: JSON.stringify({ locale: 'de', request: { ...defaultRequest(), gender: 'men' }, deferProducts: true, ...body }),
    }),
  );

describe('finishedOutfits', () => {
  it('nur ganz fertige Outfits, Klammern und Anführungszeichen im Text stören nicht', () => {
    expect(finishedOutfits('{"outfits"')).toEqual([]);
    expect(finishedOutfits(PARTS[0].slice(0, -1))).toEqual([]);
    expect(finishedOutfits(PARTS[0])).toEqual([outfit(0)]);
    expect(finishedOutfits(PARTS[0] + PARTS[1])).toEqual([outfit(0), outfit(1)]);
    expect(finishedOutfits(PARTS.join(''))).toEqual([outfit(0), outfit(1), outfit(2)]);
  });
});

describe('/api/stylist stückweise', () => {
  it('jedes fertige Outfit kommt sofort, zuletzt die ganze Antwort; die Messwerte stimmen am Ende', async () => {
    const gemini = geminiStream(PARTS);
    const asked: string[] = [];
    global.fetch = (async (url: string) => (asked.push(String(url)), gemini.response())) as unknown as typeof fetch;
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});
    const res = await stylist({ stream: true });
    expect(res.headers.get('content-type')).toContain('ndjson');
    const reader = res.body!.getReader();
    const line = async () => JSON.parse(new TextDecoder().decode((await reader.read()).value));
    gemini.next();
    const first = await line();
    expect(first.look).toMatchObject({ title: 'Look 0', pieces: [{ type: 'sweater', slot: 'top' }, {}, { slot: 'shoes' }] });
    expect(first.request.gender).toBe('men');
    expect(log).not.toHaveBeenCalled();
    gemini.next();
    expect((await line()).look.title).toBe('Look 1');
    gemini.next();
    expect((await line()).look.title).toBe('Look 2');
    const last = await line();
    expect(last.deferred.plans.map((p: { title: string }) => p.title)).toEqual(['Look 0', 'Look 1', 'Look 2']);
    expect(last.deferred.plans[0]).toEqual(first.look);
    expect(last.usage.calls).toEqual([expect.objectContaining({ in: 3000, out: 600, ok: true })]);
    expect((await reader.read()).done).toBe(true);
    // eine KI-Anfrage, nicht mehr
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain('streamGenerateContent');
    expect(log.mock.calls.map(([l]) => l).join()).toMatch(/\[timing\].*"route":"\/api\/stylist"/);
  });

  it('auch mit Fotos (ohne Worte) kommt jedes Outfit sofort; der erkannte Stil gilt vom ersten an (Davin 24.12.)', async () => {
    const gemini = geminiStream([`{"style":"Goth: \\"black\\" lace","outfits":[${outfit(0)}`, ...PARTS.slice(1)]);
    const asked: string[] = [];
    global.fetch = (async (url: string) => {
      asked.push(String(url));
      return String(url).includes('streamGenerateContent')
        ? gemini.response()
        : Response.json({ candidates: [{ content: { parts: [{ text: 'STYLE: Goth\nPalette: black' }] } }] });
    }) as unknown as typeof fetch;
    jest.spyOn(console, 'log').mockImplementation(() => {});
    const res = await stylist({ stream: true, images: [{ base64: 'AAAA', mimeType: 'image/png' }] });
    const reader = res.body!.getReader();
    const line = async () => JSON.parse(new TextDecoder().decode((await reader.read()).value));
    gemini.next();
    const first = await line();
    expect(first.look.title).toBe('Look 0');
    gemini.next();
    gemini.next();
    await line();
    await line();
    const last = await line();
    expect(last.deferred.plans).toHaveLength(3);
    // die App sucht mit genau denselben Wünschen weiter
    expect(last.request).toEqual(first.request);
    expect(last.research.text).toContain('STYLE: Goth');
    // Recherche und Plan, wie vorher
    expect(asked).toHaveLength(2);
  });

  it('ältere App, Chat-Nachricht oder Rückfrage: eine Antwort in einem Stück wie bisher', async () => {
    const asked: string[] = [];
    const text = `{"reply":"Hi","suggestions":[],"updatedRequest":${JSON.stringify(WISHES)},"outfits":[${[0, 1, 2].map(outfit)}]}`;
    global.fetch = (async (url: string) => {
      asked.push(String(url));
      return Response.json({ candidates: [{ content: { parts: [{ text }] } }] });
    }) as unknown as typeof fetch;
    for (const body of [{}, { stream: true, message: 'etwas wärmer' }]) {
      const res = await stylist(body);
      expect(res.headers.get('content-type')).toContain('application/json');
      expect((await res.json()).deferred.plans).toHaveLength(3);
    }
    expect(asked.every((u) => !u.includes('stream'))).toBe(true);
  });

  it('bricht die KI-Antwort ab, plant sie noch einmal ganz; die Runde bleibt gültig', async () => {
    let calls = 0;
    global.fetch = (async () => {
      calls++;
      if (calls === 1) {
        const broken = new ReadableStream({ start: (c) => c.error(new Error('weg')) });
        return new Response(broken);
      }
      return Response.json({ candidates: [{ content: { parts: [{ text: PARTS.join('') }] } }] });
    }) as unknown as typeof fetch;
    jest.spyOn(console, 'log').mockImplementation(() => {});
    const lines = (await (await stylist({ stream: true })).text()).trim().split('\n');
    expect(calls).toBe(2);
    expect(JSON.parse(lines.at(-1)!).deferred.plans).toHaveLength(3);
  });
});

describe('App', () => {
  const texts = Object.values(PIECES).flatMap((p) => p.map(([, q]) => q));
  /** ganze Runde: Server-Routen echt, KI und Shops gespielt */
  function world(gemini: () => Response) {
    const searched: string[] = [];
    let n = 0;
    global.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/stylist') return stylistRoute(new Request('https://app/api/stylist', init));
      if (url === '/api/search') return searchRoute(new Request('https://app/api/search', init));
      if (url === '/api/fresh') return Response.json({ items: [] });
      if (url === '/api/photo-check') {
        const { products } = JSON.parse(String(init?.body)) as { products: Product[] };
        return Response.json({ results: Object.fromEntries(products.map((p) => [p.id, p.imageUrl])) });
      }
      if (url.includes('generativelanguage')) return gemini();
      if (url.startsWith('https://api.trychannel3.com/')) {
        const { query } = JSON.parse(String(init?.body)) as { query: string };
        searched.push(query);
        return Response.json({
          products: [0, 1, 2, 3].map((i) => ({
            id: `p${n++}`,
            title: query,
            brands: [{ id: 'b', name: `Marke${'abcdefghij'[n % 10]}${'abcdefghij'[Math.floor(n / 10) % 10]}x` }],
            images: [{ url: `https://x/${n}.jpg`, is_main_image: true, shot_type: 'hero' }],
            offers: [
              {
                url: 'https://shop.example/p/1',
                domain: 'shop',
                price: { price: 95 + i, currency: 'EUR' },
                availability: 'InStock',
              },
            ],
            gender: 'male',
          })),
        });
      }
      return new Response('', { status: 404 });
    }) as typeof fetch;
    return searched;
  }

  it('sucht die Teile von Outfit 1 schon, während die KI noch schreibt, und keine Suche läuft doppelt', async () => {
    const gemini = geminiStream(PARTS);
    const searched = world(gemini.response);
    jest.spyOn(console, 'log').mockImplementation(() => {});
    const steps: string[] = [];
    const round = askStylist(
      { locale: 'de', request: { ...defaultRequest(), gender: 'men' } },
      () => {},
      (e) => steps.push(e.stage),
    );
    gemini.next();
    await until(() => searched.length === 3);
    // Schuhe zuerst, und der Plan ist noch nicht fertig
    expect(searched[0]).toBe('Herren Sneaker weiß');
    expect(steps).not.toContain('plan');
    gemini.next();
    gemini.next();
    const res = await round;
    expect(res.outfits).toHaveLength(3);
    expect([...searched].sort()).toEqual([...texts].sort());
  });

  it('gleiche Style-Fotos am selben Tag: die Recherche liegt auf dem Handy, auch wenn andere Fotos dazwischen waren', async () => {
    let research = 0;
    world(() => Response.json({ candidates: [{ content: { parts: [{ text: PARTS.join('') }] } }] }));
    const shops = global.fetch;
    global.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const isResearch = String(input).includes('flash-lite') && String(init?.body).includes('google_search');
      if (isResearch) research++;
      return isResearch ? Response.json({ candidates: [{ content: { parts: [{ text: 'STYLE: Goth' }] } }] }) : shops(input, init);
    }) as typeof fetch;
    jest.spyOn(console, 'log').mockImplementation(() => {});
    const round = (base64: string) =>
      askStylist({ locale: 'de', request: { ...defaultRequest(), gender: 'men' }, images: [{ base64, mimeType: 'image/png' }] });
    await round('AAAA');
    await round('BBBB');
    expect(research).toBe(2);
    await round('AAAA');
    expect(research).toBe(2);
  });

  it('bringt die Runde kein einziges Outfit, wird sie gutgeschrieben, sonst nicht (Davin 24.12.)', async () => {
    let backs = 0;
    let shopsEmpty = false;
    world(() => Response.json({ candidates: [{ content: { parts: [{ text: PARTS.join('') }] } }] }));
    const server = global.fetch;
    global.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === '/api/quota') return (backs++, Response.json({ quota: null }));
      return shopsEmpty && String(input) === '/api/search' ? Response.json({ products: [] }) : server(input, init);
    }) as typeof fetch;
    jest.spyOn(console, 'log').mockImplementation(() => {});
    const round = () => askStylist({ locale: 'de', request: { ...defaultRequest(), gender: 'men' } }, () => {});
    expect((await round()).outfits).toHaveLength(3);
    expect(backs).toBe(0);
    shopsEmpty = true;
    expect((await round()).outfits).toEqual([]);
    await until(() => backs === 1);
  });

  it('kann das Gerät die Antwort nicht stückweise lesen, geht es wie bisher in einem Stück', async () => {
    const gemini = geminiStream(PARTS);
    world(gemini.response);
    const server = global.fetch;
    global.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const res = await server(input, init);
      return String(input) === '/api/stylist'
        ? { ok: true, status: 200, headers: res.headers, body: null, text: () => res.text() }
        : res;
    }) as typeof fetch;
    jest.spyOn(console, 'log').mockImplementation(() => {});
    [0, 1, 2].forEach(() => gemini.next());
    const res = await askStylist({ locale: 'de', request: { ...defaultRequest(), gender: 'men' } }, () => {});
    expect(res.outfits).toHaveLength(3);
    expect(res.mode).toBe('gemini');
  });
});

describe('earlySearches', () => {
  const q = (text: string, extra: Partial<ProductQuery> = {}): ProductQuery => ({
    gender: 'men',
    slot: 'top',
    type: 'sweater',
    text,
    ...extra,
  });

  it('gleiche Preisstufe = dieselbe Suche, andere Stufe, Art oder Worte = eigene Suche; höchstens 6 gleichzeitig', async () => {
    const asked: ProductQuery[] = [];
    const finish: (() => void)[] = [];
    const base = {
      id: 'channel3' as const,
      search: (query: ProductQuery) => (asked.push(query), new Promise<Product[]>((r) => finish.push(() => r([])))),
    };
    const { provider, start } = earlySearches(base);
    start([q('Pullover  Creme', { maxPrice: 140 }), q('pullover creme', { maxPrice: 150 })]);
    expect(asked).toHaveLength(1);
    // gesucht wird mit der Stufe, damit auch das Teil mit der höheren Grenze alle Treffer bekommt
    expect(asked[0].maxPrice).toBeGreaterThanOrEqual(150);
    void provider.search(q('pullover creme', { maxPrice: 145 }));
    expect(asked).toHaveLength(1);
    void provider.search(q('pullover creme', { maxPrice: 900 }));
    void provider.search(q('pullover creme', { maxPrice: 145, type: 'shirt' }));
    expect(asked).toHaveLength(3);
    start(Array.from({ length: 8 }, (_, i) => q(`Teil ${i}`)));
    expect(asked).toHaveLength(3 + 5);
    finish[0]();
    await until(() => asked.length === 9);
  });

  it('eine gescheiterte Suche meldet ihren Fehler erst dem, der sie braucht', async () => {
    const { provider, start } = earlySearches({ id: 'channel3', search: async () => Promise.reject(new Error('leer')) });
    start([q('a')]);
    await new Promise((r) => setTimeout(r, 5));
    await expect(provider.search(q('a'))).rejects.toThrow('leer');
  });
});

describe('Lager und Fotos', () => {
  it('ein im Voraus geladenes Foto wird nicht noch einmal geladen; ging es schief, gibt es einen zweiten Versuch', async () => {
    const asked: string[] = [];
    global.fetch = (async (url: string) => {
      asked.push(url);
      const failed = url.endsWith('kaputt') && asked.filter((u) => u === url).length === 1;
      return { ok: !failed, arrayBuffer: async () => new Uint8Array([1]).buffer };
    }) as unknown as typeof fetch;
    const list = [item('gut', 'sneakers', 'shoes'), item('kaputt', 'sneakers', 'shoes')];
    preloadPhotos(list, 'first');
    preloadPhotos(list, 'first');
    expect(Object.keys((await loadPhotoData(list, 'first'))!)).toHaveLength(2);
    expect(asked.filter((u) => u.endsWith('gut'))).toHaveLength(1);
    expect(asked.filter((u) => u.endsWith('kaputt'))).toHaveLength(2);
  });

  it('auf dem Handy schon durchgefallene Teile kommen gar nicht erst in die Auswahl', async () => {
    const [good, bad] = [item('c3-gut', 'sweater', 'top'), item('c3-schlecht', 'sweater', 'top')];
    await rememberVerdicts([
      [{ ...bad, forGender: 'men' }, null],
      [{ ...good, forGender: 'men' }, good.imageUrl!],
    ]);
    global.fetch = (async () => Response.json({ products: [bad, good] })) as unknown as typeof fetch;
    const found = await remoteProvider().search({ gender: 'men', slot: 'top', type: 'sweater', text: 'Pullover' });
    expect(found.map((p) => p.id)).toEqual(['c3-gut']);
    // für Damen wurde es noch nicht geprüft
    expect(await remoteProvider().search({ gender: 'women', slot: 'top', type: 'sweater', text: 'Pullover' })).toHaveLength(2);
  });
});

it('stehen alle drei Outfits, beginnt keine weitere Prüfung und niemand wartet auf die laufende', async () => {
  const slots: [GarmentType, Slot][] = [
    ['sweater', 'top'],
    ['jeans', 'bottom'],
    ['sneakers', 'shoes'],
  ];
  const plans = [0, 1, 2].map((i) => ({
    title: `L${i}`,
    description: '',
    pieces: slots.map(([type, slot]) => ({ type, slot, query: `${type} ${i}`, maxPrice: null })),
  }));
  let shown = 0;
  let late = 0;
  let open = 0;
  const provider = {
    id: 'channel3' as const,
    search: async (query: ProductQuery) =>
      Array.from({ length: 12 }, (_, i) => item(`${query.text}-${i}`, query.type!, query.slot)),
    pickPhotos: async (list: Product[], onPart?: (p: Map<string, string | null>) => void, enough?: () => boolean) => {
      if (shown === 3) late++;
      // vom ersten Paket ist alles gut; ein Schuh-Paket kommt nie zurück
      onPart?.(new Map(list.map((p) => [p.id, p.imageUrl!])));
      open++;
      if (list[0].slot === 'shoes') await new Promise(() => {});
      expect(enough).toBeDefined();
      return new Map(list.map((p) => [p.id, p.imageUrl!]));
    },
  };
  const out = await fulfillPlans(plans, {
    request: { ...defaultRequest(), gender: 'men' },
    provider,
    locale: 'de',
    generatedBy: 'gemini',
    onOutfit: (l) => void (shown = l.length),
  });
  expect(open).toBeGreaterThan(0);
  expect(out).toHaveLength(3);
  expect(shown).toBe(3);
  expect(late).toBe(0);
});
