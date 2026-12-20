/**
 * Gemeinsamer Vorrat „Outfit des Tages“ (Davin 20.12.): nur Shop-Teile, nichts Persönliches, Upstash-Liste.
 * @jest-environment node
 */
import { GET, POST } from '@/app/api/daily-pool+api';
import { APP_HEADER, APP_TOKEN, DEVICE_HEADER } from '@/services/appAccess';
import { shareableOutfit, validPoolKey } from '@/services/dailyPool.shared';
import { resetGuardMemory } from '@/services/guard.server';
import { defaultRequest, type Outfit, type Product } from '@/services/types';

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

test('Einstellen und Holen über Upstash; ohne App-Zeichen 403', async () => {
  process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test';
  process.env.UPSTASH_REDIS_REST_TOKEN = 't';
  const lists = new Map<string, string[]>();
  global.fetch = jest.fn(async (_u: string | URL | Request, init?: RequestInit) => {
    const cmds = JSON.parse(String(init?.body)) as string[][];
    return Response.json(
      cmds.map(([cmd, key, a]) => {
        const l = lists.get(key) ?? [];
        if (cmd === 'LPUSH') lists.set(key, [a, ...l]);
        if (cmd === 'LRANGE') return { result: l };
        return { result: 'OK' };
      }),
    );
  }) as typeof fetch;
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
