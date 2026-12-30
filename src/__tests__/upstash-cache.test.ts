/**
 * Upstash-Speicher (Davin 21.12.): Such-Treffer 3 h, Foto-Prüfungen 30 Tage – ohne echte Abrufe.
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
    // Gemini Decision 2 antwortet hier nicht, das bisherige Modell springt ein
    if (url.endsWith('/decisions')) return new Response('', { status: 503 });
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

describe('Such-Speicher (3 h für alle)', () => {
  it('gleiche Suche → aus dem Speicher (kein Channel3), 3 h gültig, nur Shop-Daten', async () => {
    const c3fetch = jest.fn(async () => Response.json({ products: [c3('p1')] }));
    const first = await channel3Provider({ apiKey: 'k', fetchImpl: c3fetch as never }).search(query);
    resetSubrequests();
    // neuer Server (leerer Arbeitsspeicher): kommt aus Upstash
    const second = await channel3Provider({ apiKey: 'k', fetchImpl: c3fetch as never }).search(query);
    expect(c3fetch).toHaveBeenCalledTimes(1);
    expect(second.map((p) => p.id)).toEqual(first.map((p) => p.id));
    const [key, entry] = [...redis.entries()][0];
    expect(key).toMatch(/^c3:s2:/);
    expect(entry.ex).toBe(3 * 60 * 60);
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

  const url = 'https://cdn.trychannel3.com/x0.jpg';
  const photo = { [url]: '/9j/bild' };
  /** neue Server-Instanz: Arbeitsspeicher leer, Upstash bleibt */
  const newServer = () => {
    clearPhotoCache();
    resetSubrequests();
    geminiMock.mockClear();
  };
  const pickPhotosFrom = (search: string) => {
    geminiMock.mockImplementation(async () => gemini(0));
    return pickPhotos([product('x', [`${url}?aid=${search}`])], { [`${url}?aid=${search}`]: '/9j/bild' });
  };
  const saveFirst = async () => {
    geminiMock.mockImplementation(async () => gemini(0));
    await pickPhotos([product('x', [url])], photo);
    newServer();
    return [...redis.keys()].find((k) => k.startsWith('pc:'))!;
  };
  const change = (key: string, by: object) =>
    redis.set(key, { value: JSON.stringify({ ...JSON.parse(redis.get(key)!.value), ...by }), ex: 1 });

  it('dasselbe Bild, dieselben Regeln, dasselbe Modell → gespeichertes Ergebnis gilt, kein KI-Aufruf', async () => {
    await saveFirst();
    const found = await pickPhotos([product('x', [url])], photo);
    expect(geminiMock).not.toHaveBeenCalled();
    expect(found?.get('x')).toBe(url);
  });

  it('dasselbe Foto aus einer anderen Suche (Channel3 hängt jedes Mal eine neue Nummer an) → gilt auch, mit heutiger Adresse', async () => {
    await pickPhotosFrom('SUCHE1');
    newServer();
    expect((await pickPhotosFrom('SUCHE2'))?.get('x')).toBe(`${url}?aid=SUCHE2`);
    expect(geminiMock).not.toHaveBeenCalled();
  });

  it('gespeichertes Foto gehört nicht (mehr) zu diesem Teil → neu prüfen statt ungeprüft zeigen', async () => {
    change(await saveFirst(), { url: 'https://cdn.trychannel3.com/fremd.jpg' });
    const found = await pickPhotos([product('x', [url])], photo);
    expect(geminiMock).toHaveBeenCalledTimes(1);
    expect(found?.get('x')).toBe(url);
  });

  it('Shop tauscht das Bild unter derselben Adresse → neu prüfen (Davin 23.12.)', async () => {
    await saveFirst();
    await pickPhotos([product('x', [url])], { [url]: '/9j/anderes' });
    expect(geminiMock).toHaveBeenCalledTimes(1);
  });

  it('auch „kein Foto passt“ gilt nur für dasselbe Bild', async () => {
    change(await saveFirst(), { url: null });
    expect((await pickPhotos([product('x', [url])], photo))?.get('x')).toBeNull();
    expect(geminiMock).not.toHaveBeenCalled();
    newServer();
    expect((await pickPhotos([product('x', [url])], { [url]: '/9j/anderes' }))?.get('x')).toBe(url);
  });

  it('von einem Modell geprüft, das nicht mehr im Einsatz ist, oder alter Eintrag ohne Angaben → neu prüfen', async () => {
    const key = await saveFirst();
    change(key, { model: 'altes-modell' });
    await pickPhotos([product('x', [url])], photo);
    expect(geminiMock).toHaveBeenCalledTimes(1);
    newServer();
    redis.set(key, { value: url, ex: 1 });
    await pickPhotos([product('x', [url])], photo);
    expect(geminiMock).toHaveBeenCalledTimes(1);
  });

  it('ohne mitgeschicktes Bild lässt sich nichts vergleichen → nichts speichern, neu prüfen', async () => {
    await saveFirst();
    await pickPhotos([product('x', [url])]);
    expect(geminiMock).toHaveBeenCalledTimes(1);
    redis.clear();
    newServer();
    await pickPhotos([product('x', [url])]);
    expect(redis.size).toBe(0);
  });

  it('Speicher kaputt UND KI nicht erreichbar → kein Ergebnis (das Teil kommt nicht ungeprüft ins Outfit)', async () => {
    redisDown = true;
    geminiMock.mockImplementation(async () => new Response('busy', { status: 503 }));
    const found = await pickPhotos([product('y', ['https://cdn.trychannel3.com/y0.jpg'])]);
    expect(found).toBeNull();
  });

  it('abgelaufene Prüfung → wird neu geprüft und wieder 30 Tage gespeichert', async () => {
    geminiMock.mockImplementation(async () => gemini(0));
    const p = product('x', [url]);
    await pickPhotos([p], photo);
    redis.clear();
    clearPhotoCache();
    resetSubrequests();
    await pickPhotos([p], photo);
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
