/**
 * Gemeinsamer Vorrat „Outfit des Tages“ (Davin 20.12.): nur Shop-Teile, nichts Persönliches, Upstash-Liste.
 * @jest-environment node
 */
import { GET, POST } from '@/app/api/daily-pool+api';
import { APP_HEADER, APP_TOKEN, DEVICE_HEADER } from '@/services/appAccess';
import { shareableOutfit, validPoolKey } from '@/services/dailyPool.shared';
import { resetGuardMemory } from '@/services/guard.server';
import { defaultRequest, type Outfit, type Product } from '@/services/types';

/** was die Produktquelle zu einem Teil sagt */
jest.mock('@/services/products/sources.server', () => ({
  refreshLive: async (ids: string[]) =>
    ids.map((id) =>
      id === 'fremd'
        ? { id, status: 'unknown' }
        : { id, status: 'ok', price: 45, url: `https://shop.example/${id}`, shop: 'Shop', shopCount: 1, currency: 'EUR', checkedAt: 1 },
    ),
}));

const realFetch = global.fetch;
beforeEach(() => resetGuardMemory());
afterEach(() => {
  global.fetch = realFetch;
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
});

const item = (id: string, slot: Product['slot'], extra: Partial<Product> = {}) =>
  ({
    id,
    slot,
    type: slot === 'shoes' ? 'loafers' : 'shirt',
    source: 'channel3',
    url: `https://shop.example/${id}`,
    imageUrl: `https://img.example/${id}.jpg`,
    price: 50,
    photoOk: true,
    ...extra,
  }) as unknown as Product;

const outfit = (extra: Partial<Outfit> = {}): Outfit => ({
  id: 'daily-1',
  title: 'Ruhiger Herbst',
  description: '',
  items: [item('a', 'top'), item('b', 'shoes')],
  createdAt: 1,
  generatedBy: 'demo',
  request: { ...defaultRequest(), gender: 'women', age: 34, size: 'M', note: 'privat', ownItemIds: ['x'] },
  ...extra,
});

test('Teilen: persönliche Angaben fallen weg, eigene Fotos werden nie geteilt', () => {
  const s = shareableOutfit(outfit())!;
  expect(s.request.age).toBeNull();
  expect(s.request.size ?? null).toBeNull();
  expect(s.request.note).toBeUndefined();
  expect(s.request.ownItemIds ?? []).toEqual([]);
  expect(shareableOutfit(outfit({ items: [item('own', 'top', { source: 'own' })] }))).toBeNull();
  expect(shareableOutfit(outfit({ items: [item('x', 'top', { imageUrl: 'data:image/png;base64,AA' })] }))).toBeNull();
  expect(validPoolKey('women', 'cool-wet')).toBe(true);
  expect(validPoolKey('kids', 'cool')).toBe(false);
  expect(validPoolKey('men', '../x')).toBe(false);
});

/** Upstash zum Testen: Listen (Vorrat) + gespeicherte Foto-Prüfungen (pc:…) */
function fakeUpstash(lists: Map<string, string[]>, checked: Record<string, string | null>) {
  const verdict = (k: string) =>
    k in checked ? JSON.stringify({ url: checked[k], model: 'gemini-3.8-flash', at: 1, prints: { 0: 'f' } }) : null;
  return jest.fn(async (_u: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as string[] | string[][];
    if (typeof body[0] === 'string') {
      const [cmd, ...keys] = body as string[];
      if (cmd === 'MGET') return Response.json({ result: keys.map((k) => verdict(k.split('|')[1])) });
      return Response.json({ result: 'OK' });
    }
    return Response.json(
      (body as string[][]).map(([cmd, key, a]) => {
        const l = lists.get(key) ?? [];
        if (cmd === 'LPUSH') lists.set(key, [a, ...l]);
        if (cmd === 'LRANGE') return { result: l };
        return { result: 'OK' };
      }),
    );
  }) as typeof fetch;
}

test('Einstellen und Holen über Upstash; ohne App-Zeichen 403', async () => {
  process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test';
  process.env.UPSTASH_REDIS_REST_TOKEN = 't';
  const lists = new Map<string, string[]>();
  // beide Teile hat dieser Server geprüft, mit genau diesem Foto
  const checked = { a: 'https://img.example/a.jpg', b: 'https://img.example/b.jpg#turn-5' };
  global.fetch = fakeUpstash(lists, checked);
  const headers = { [APP_HEADER]: APP_TOKEN, [DEVICE_HEADER]: 'device-aaaa-1', 'Content-Type': 'application/json' };
  const post = (body: unknown, h: Record<string, string> = headers) =>
    POST(new Request('http://x/api/daily-pool', { method: 'POST', headers: h, body: JSON.stringify(body) }));
  expect((await post({ gender: 'women', bucket: 'cool', outfit: outfit() }, {})).status).toBe(403);
  expect((await post({ gender: 'men', bucket: 'cool', outfit: outfit() })).status).toBe(400);
  expect((await post({ gender: 'women', bucket: 'cool', outfit: outfit() })).status).toBe(200);
  expect([...lists.keys()]).toEqual(['dailypool:women:cool']);
  const res = await GET(new Request('http://x/api/daily-pool?gender=women&bucket=cool', { headers }));
  const { outfits } = (await res.json()) as { outfits: Outfit[] };
  expect(outfits.map((o) => o.id)).toEqual(['daily-1']);
  expect(JSON.stringify(outfits)).not.toContain('privat');
});

test('ohne Upstash: leere Liste, kein Fehler', async () => {
  const headers = { [APP_HEADER]: APP_TOKEN, [DEVICE_HEADER]: 'device-aaaa-1' };
  const res = await GET(new Request('http://x/api/daily-pool?gender=men&bucket=x', { headers }));
  expect(await res.json()).toEqual({ outfits: [] });
});

test('nur vom Server geprüfte Teile kommen in den Vorrat (nie ungeprüfte Bilder für andere)', async () => {
  process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test';
  process.env.UPSTASH_REDIS_REST_TOKEN = 't';
  const headers = { [APP_HEADER]: APP_TOKEN, [DEVICE_HEADER]: 'device-aaaa-2', 'Content-Type': 'application/json' };
  const post = (o: Outfit) =>
    POST(
      new Request('http://x/api/daily-pool', {
        method: 'POST',
        headers,
        body: JSON.stringify({ gender: 'women', bucket: 'cool', outfit: o }),
      }),
    );
  // Teil b nie geprüft
  let lists = new Map<string, string[]>();
  global.fetch = fakeUpstash(lists, { a: 'https://img.example/a.jpg' });
  expect(await (await post(outfit())).json()).toMatchObject({ stored: false, reason: 'unchecked' });
  expect(lists.size).toBe(0);
  // Teil b geprüft, aber ein ANDERES Foto freigegeben (z. B. jemand schickt ein Model-Foto mit)
  lists = new Map();
  global.fetch = fakeUpstash(lists, { a: 'https://img.example/a.jpg', b: 'https://img.example/b-front.jpg' });
  expect(await (await post(outfit())).json()).toMatchObject({ stored: false });
  expect(lists.size).toBe(0);
  // Prüfung sagte „kein Foto passt“ (gespeichert als null) → auch nicht
  lists = new Map();
  global.fetch = fakeUpstash(lists, { a: 'https://img.example/a.jpg', b: null });
  expect(await (await post(outfit())).json()).toMatchObject({ stored: false });
});

test('Link und Preis kommen von der Produktquelle, nie vom Handy (falsche Shop-Links für andere)', async () => {
  process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test';
  process.env.UPSTASH_REDIS_REST_TOKEN = 't';
  const headers = { [APP_HEADER]: APP_TOKEN, [DEVICE_HEADER]: 'device-aaaa-3', 'Content-Type': 'application/json' };
  const post = (items: Product[]) =>
    POST(
      new Request('http://x/api/daily-pool', {
        method: 'POST',
        headers,
        body: JSON.stringify({ gender: 'women', bucket: 'cool', outfit: outfit({ items }) }),
      }),
    );
  const lists = new Map<string, string[]>();
  global.fetch = fakeUpstash(lists, {
    a: 'https://img.example/a.jpg',
    b: 'https://img.example/b.jpg',
    fremd: 'https://img.example/fremd.jpg',
  });
  await post([item('a', 'top', { url: 'https://boese.example/login', price: 1 }), item('b', 'shoes')]);
  const [stored] = lists.get('dailypool:women:cool')!.map((o) => JSON.parse(o) as Outfit);
  expect(stored.items[0]).toMatchObject({ url: 'https://shop.example/a', price: 45 });
  // ein Teil, das die Quelle nicht kennt: das ganze Outfit bleibt draußen
  expect(await (await post([item('fremd', 'top'), item('b', 'shoes')])).json()).toMatchObject({ stored: false });
  expect(lists.get('dailypool:women:cool')).toHaveLength(1);
});
