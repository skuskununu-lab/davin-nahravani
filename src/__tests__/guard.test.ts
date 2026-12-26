/**
 * Server-Schutz (Davin 17.12., F1): ohne Erkennungszeichen der App 403, über dem Tageslimit 429.
 * @jest-environment node
 */
import { POST as search } from '@/app/api/search+api';
import { APP_HEADER, APP_TOKEN, DEVICE_HEADER } from '@/services/appAccess';
import { DAILY_LIMITS, guard, resetGuardMemory } from '@/services/guard.server';
import { LIMITS_ON } from '@/services/limits';

const realFetch = global.fetch;
const switchNow = LIMITS_ON.outfits;
beforeEach(() => {
  LIMITS_ON.outfits = true;
  resetGuardMemory();
});
afterEach(() => {
  LIMITS_ON.outfits = switchNow;
  global.fetch = realFetch;
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  delete process.env.CHANNEL3_API_KEY;
});

const req = (headers: Record<string, string>) => new Request('http://x/api/stylist', { method: 'POST', headers, body: '{}' });
const app = (device = 'device-aaaa-1', ip = '1.2.3.4') => ({
  [APP_HEADER]: APP_TOKEN,
  [DEVICE_HEADER]: device,
  'x-forwarded-for': ip,
});

test('ohne Erkennungszeichen der App: 403, die KI wird gar nicht gefragt', async () => {
  expect((await guard(req({}), 'stylist'))?.status).toBe(403);
  expect((await guard(req({ [APP_HEADER]: 'falsch', [DEVICE_HEADER]: 'device-aaaa-1' }), 'stylist'))?.status).toBe(403);
  expect((await guard(req({ [APP_HEADER]: APP_TOKEN, [DEVICE_HEADER]: 'x' }), 'stylist'))?.status).toBe(403);
  expect(await guard(req(app()), 'stylist')).toBeNull();
});

test('Tageslimit pro Gerät: danach 429, am nächsten Tag geht es wieder', async () => {
  const day = new Date('2026-12-18T10:00:00Z');
  for (let i = 0; i < DAILY_LIMITS.tryon; i++) expect(await guard(req(app()), 'tryon', day)).toBeNull();
  const blocked = await guard(req(app()), 'tryon', day);
  expect(blocked?.status).toBe(429);
  expect(await blocked!.json()).toMatchObject({ error: { reason: 'rate' }, limit: true });
  // anderes Gerät im selben WLAN darf weiter
  expect(await guard(req(app('device-bbbb-2')), 'tryon', day)).toBeNull();
  // andere Route zählt extra
  expect(await guard(req(app()), 'stylist', day)).toBeNull();
  // nächster Tag
  expect(await guard(req(app()), 'tryon', new Date('2026-12-19T10:00:00Z'))).toBeNull();
});

test('viele neue Geräte-Nummern von einer IP helfen nicht über das IP-Limit', async () => {
  const day = new Date('2026-12-18T10:00:00Z');
  let blocked = 0;
  for (let i = 0; i < DAILY_LIMITS.tryon * 6; i++) {
    if (await guard(req(app(`device-${i}-xxxx`)), 'tryon', day)) blocked++;
  }
  expect(blocked).toBeGreaterThan(0);
});

test('mit Upstash: ein Abruf zählt Gerät und IP gemeinsam; ist Upstash weg, läuft die App weiter', async () => {
  process.env.UPSTASH_REDIS_REST_URL = 'https://redis.example';
  process.env.UPSTASH_REDIS_REST_TOKEN = 'tok';
  const calls: { url: string; body: string }[] = [];
  global.fetch = jest.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), body: String(init?.body) });
    return Response.json([{ result: 3 }, { result: 1 }, { result: 3 }, { result: 1 }]);
  }) as typeof fetch;
  expect(await guard(req(app()), 'stylist')).toBeNull();
  expect(calls).toHaveLength(1);
  expect(calls[0].url).toBe('https://redis.example/pipeline');
  expect(JSON.parse(calls[0].body)[0][0]).toBe('INCR');

  global.fetch = jest.fn(async () =>
    Response.json([{ result: DAILY_LIMITS.stylist + 1 }, { result: 1 }, { result: 1 }, { result: 1 }]),
  ) as typeof fetch;
  expect((await guard(req(app()), 'stylist'))?.status).toBe(429);

  global.fetch = jest.fn(async () => {
    throw new Error('down');
  }) as typeof fetch;
  expect(await guard(req(app()), 'stylist')).toBeNull();
});

test('Route /api/search: ohne Erkennungszeichen kein Channel3-Abruf', async () => {
  process.env.CHANNEL3_API_KEY = 'k';
  const fetchSpy = jest.fn();
  global.fetch = fetchSpy as unknown as typeof fetch;
  const res = await search(
    new Request('http://x/api/search', { method: 'POST', body: JSON.stringify({ query: { gender: 'men', slot: 'top' } }) }),
  );
  expect(res.status).toBe(403);
  expect(fetchSpy).not.toHaveBeenCalled();
});
