/**
 * Upstash-Speicher (Davin 21.12.): Such-Treffer 24 h, Foto-Prüfungen 30 Tage – ohne echte Abrufe.
 * Ein Treffer im Speicher darf nie eine Prüfung überspringen oder zwei Dinge verwechseln; ist der Speicher
 * kaputt oder abgelaufen, wird ganz normal gesucht bzw. geprüft – nie etwas Ungeprüftes gezeigt.
 * @jest-environment node
 */
import { clearPhotoCache, pickPhotos } from '@/services/ai/photoCheck.server';
import { pingStore } from '@/services/photoStore.server';
import { channel3Provider, type C3Product } from '@/services/products/channel3.server';
import { resetSubrequests } from '@/services/subrequests.server';
import { CATALOG } from '@/data/catalog';
import type { Product } from '@/services/types';

const realFetch = global.fetch;
const redis = new Map<string, { value: string; ex: number }>();
let redisDown = false;
const redisCalls: unknown[] = [];

/** Upstash zum Testen: GET/MGET/SET … EX/PING, einzeln und als pipeline */
function fakeRedis(url: string, init?: RequestInit): Response {
  if (redisDown) return new Response('down', { status: 503 });
  const body = JSON.parse(String(init?.body)) as string[] | string[][];
  const run = ([cmd, key, value, , ex]: string[]) => {
    redisCalls.push([cmd, key]);
    if (cmd === 'PING') return 'PONG';
    if (cmd === 'GET') return redis.get(key)?.value ?? null;
    if (cmd === 'SET') redis.set(key, { value, ex: Number(ex) });
    return 'OK';
  };
  if (url.endsWith('/pipeline')) return Response.json((body as string[][]).map((c) => ({ result: run(c) })));
  const [cmd, ...keys] = body as string[];
  if (cmd === 'MGET') return Response.json({ result: keys.map((k) => redis.get(k)?.value ?? null) });
  return Response.json({ result: run(body as string[]) });
}

const geminiMock = jest.fn();
beforeEach(() => {
  process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test';
  process.env.UPSTASH_REDIS_REST_TOKEN = 't';
  process.env.GEMINI_API_KEY = 'test';
  redis.clear();
  redisCalls.length = 0;
  redisDown = false;
  resetSubrequests();
  clearPhotoCache();
  geminiMock.mockReset();
  global.fetch = jest.fn(async (u: string | URL | Request, init?: RequestInit) => {
    const url = String(u);
    if (url.startsWith('https://redis.test')) return fakeRedis(url, init);
    if (url.includes('generativelanguage')) return geminiMock(url, init);
    return new Response('', { status: 404 });
  }) as typeof fetch;
});
afterAll(() => {
  global.fetch = realFetch;
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  delete process.env.GEMINI_API_KEY;
});

const c3 = (id: string): C3Product =>
  ({
    id,
    title: `Herren Hemd ${id}`,
    brands: [{ id: 'b1', name: 'Marke' }],
    images: [{ url: `https://cdn.trychannel3.com/${id}.jpg`, is_main_image: true, shot_type: 'hero' }],
    gender: 'male',
    colors: [{ hex: '#1F2A44', percentage: 90 }],
    offers: [
      {
        url: `https://shop.example/${id}`,
        domain: 'shop.example',
        price: { price: 60, currency: 'EUR' },
        availability: 'InStock',
      },
    ],
  }) as unknown as C3Product;

const query = { gender: 'men' as const, slot: 'top' as const, type: 'shirt' as const, text: 'Herren Hemd blau', maxPrice: 100 };

describe('Such-Speicher (24 h für alle)', () => {
  it('gleiche Suche → aus dem Speicher (kein Channel3), 24 h gültig, nur Shop-Daten', async () => {
    const c3fetch = jest.fn(async () => Response.json({ products: [c3('p1')] }));
    const first = await channel3Provider({ apiKey: 'k', fetchImpl: c3fetch as never }).search(query);
    resetSubrequests();
    // neuer Server (leerer Arbeitsspeicher): kommt aus Upstash
    const second = await channel3Provider({ apiKey: 'k', fetchImpl: c3fetch as never }).search(query);
    expect(c3fetch).toHaveBeenCalledTimes(1);
    expect(second.map((p) => p.id)).toEqual(first.map((p) => p.id));
    const [key, entry] = [...redis.entries()][0];
    expect(key).toMatch(/^c3:s2:/);
    expect(entry.ex).toBe(24 * 60 * 60);
    expect(Object.keys(JSON.parse(entry.value))).toEqual(['q', 'products']);
  });

  it('ohne Upstash: dieselbe Server-Instanz merkt sich Suchen über Anfragen hinweg, höchstens 1 Stunde', async () => {
    const c3fetch = jest.fn(async () => Response.json({ products: [c3('p1')] }));
    const cache = new Map();
    const ask = () => {
      resetSubrequests();
      return channel3Provider({ apiKey: 'k', fetchImpl: c3fetch as never, sharedCache: false, cache }).search(query);
    };
    await ask();
    await ask();
    expect(c3fetch).toHaveBeenCalledTimes(1);
    const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 61 * 60_000);
    await ask();
    clock.mockRestore();
    expect(c3fetch).toHaveBeenCalledTimes(2);
  });

  it('Eintrag gehört zu einer ANDEREN Suche (gleicher Fingerabdruck) → nicht benutzen, normal suchen', async () => {
    const c3fetch = jest.fn(async () => Response.json({ products: [c3('p1')] }));
    await channel3Provider({ apiKey: 'k', fetchImpl: c3fetch as never }).search(query);
    const [key] = [...redis.keys()];
    redis.set(key, { value: JSON.stringify({ q: '{"query":"etwas anderes"}', products: [c3('fremd')] }), ex: 86400 });
    resetSubrequests();
    const again = await channel3Provider({ apiKey: 'k', fetchImpl: c3fetch as never }).search(query);
    expect(c3fetch).toHaveBeenCalledTimes(2);
    expect(again.map((p) => p.id)).not.toContain('c3-fremd');
  });

  it('abgelaufen (Upstash hat den Eintrag gelöscht) oder Speicher kaputt → ganz normal suchen', async () => {
    const c3fetch = jest.fn(async () => Response.json({ products: [c3('p1')] }));
    await channel3Provider({ apiKey: 'k', fetchImpl: c3fetch as never }).search(query);
    redis.clear(); // EX abgelaufen
    resetSubrequests();
    await channel3Provider({ apiKey: 'k', fetchImpl: c3fetch as never }).search(query);
    expect(c3fetch).toHaveBeenCalledTimes(2);
    expect(redis.size).toBe(1); // neu gespeichert
    redisDown = true;
    resetSubrequests();
    const found = await channel3Provider({ apiKey: 'k', fetchImpl: c3fetch as never }).search(query);
    expect(c3fetch).toHaveBeenCalledTimes(3);
    expect(found).toHaveLength(1);
  });
});

describe('Foto-Prüfungen (30 Tage für alle)', () => {
  const product = (id: string, gallery: string[]): Product => ({ ...CATALOG[0], id, source: 'channel3', gallery });
  const gemini = (photo: number) =>
    new Response(
      JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ results: [{ product: 0, photo }] }) }] } }] }),
    );

  it('gespeichertes Foto gehört nicht (mehr) zu diesem Teil → neu prüfen statt ungeprüft zeigen', async () => {
    geminiMock.mockImplementation(async () => gemini(0));
    const p = product('x', ['https://cdn.trychannel3.com/x0.jpg']);
    await pickPhotos([p]);
    const key = [...redis.keys()].find((k) => k.startsWith('pc:'))!;
    redis.set(key, { value: 'https://cdn.trychannel3.com/fremd.jpg', ex: 1 });
    clearPhotoCache();
    resetSubrequests();
    geminiMock.mockClear();
    const found = await pickPhotos([p]);
    expect(geminiMock).toHaveBeenCalledTimes(1);
    expect(found?.get('x')).toBe('https://cdn.trychannel3.com/x0.jpg');
  });

  it('Speicher kaputt UND KI nicht erreichbar → kein Ergebnis (das Teil kommt nicht ungeprüft ins Outfit)', async () => {
    redisDown = true;
    geminiMock.mockImplementation(async () => new Response('busy', { status: 503 }));
    const found = await pickPhotos([product('y', ['https://cdn.trychannel3.com/y0.jpg'])]);
    expect(found).toBeNull();
  });

  it('abgelaufene Prüfung → wird neu geprüft und wieder 30 Tage gespeichert', async () => {
    geminiMock.mockImplementation(async () => gemini(0));
    const p = product('z', ['https://cdn.trychannel3.com/z0.jpg']);
    await pickPhotos([p]);
    redis.clear();
    clearPhotoCache();
    resetSubrequests();
    await pickPhotos([p]);
    expect(geminiMock).toHaveBeenCalledTimes(2);
    expect([...redis.values()][0].ex).toBe(30 * 24 * 60 * 60);
  });
});

it('Verbindungstest nach dem Eintragen auf expo.dev', async () => {
  expect(await pingStore()).toBe(true);
  redisDown = true;
  resetSubrequests();
  expect(await pingStore()).toBe(false);
});
