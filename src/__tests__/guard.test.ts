/**
 * Server-Schutz (Davin 17.12., F1): ohne Erkennungszeichen der App 403, über dem Tageslimit 429.
 * @jest-environment node
 */
import { POST as search } from '@/app/api/search+api';
import { APP_HEADER, APP_TOKEN, DEVICE_HEADER } from '@/services/appAccess';
import { resetCostMemory } from '@/services/costs.server';
import { DAILY_LIMITS, guard as rawGuard, resetGuardMemory } from '@/services/guard.server';
import { LIMITS } from '@/services/limits';
import { clientIp } from '@/services/person.server';
import { scoped } from '@/services/requestScope.server';
import { resetUpstash } from '@/services/upstash.server';

const realFetch = global.fetch;
const switchNow = LIMITS.on;
/** wie in einer echten Anfrage: danach wird umgebucht, was vorgemerkt war */
const guard = (...args: Parameters<typeof rawGuard>) => scoped(() => rawGuard(...args))();
beforeEach(() => {
  LIMITS.on = true;
  resetGuardMemory();
  resetCostMemory();
  resetUpstash();
});
afterEach(() => {
  LIMITS.on = switchNow;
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
  expect(blocked).toBe(DAILY_LIMITS.tryon);
});

test('mit Upstash: ein Abruf zählt Gerät und IP gemeinsam; ist Upstash weg, läuft die App weiter', async () => {
  process.env.UPSTASH_REDIS_REST_URL = 'https://redis.example';
  process.env.UPSTASH_REDIS_REST_TOKEN = 'tok';
  const calls: { url: string; commands: string[][] }[] = [];
  /** Upstash antwortet auf jeden Zähler mit `count` */
  const answerWith = (count: number) => {
    global.fetch = jest.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const commands = JSON.parse(String(init?.body)) as string[][];
      calls.push({ url: String(url), commands });
      return Response.json(commands.map(([cmd]) => ({ result: cmd === 'HINCRBY' ? count : 1 })));
    }) as typeof fetch;
  };
  answerWith(3);
  expect(await guard(req(app()), 'search')).toBeNull();
  expect(calls).toHaveLength(1);
  expect(calls[0].url).toBe('https://redis.example/pipeline');
  expect(calls[0].commands.map(([cmd]) => cmd)).toEqual(['HINCRBY', 'HINCRBY', 'EXPIRE']);
  // das Ablaufdatum hat Upstash bestätigt, danach sind es nur noch die zwei Zähler
  expect(await guard(req(app()), 'search')).toBeNull();
  expect(calls[1].commands.map(([cmd]) => cmd)).toEqual(['HINCRBY', 'HINCRBY']);

  answerWith(DAILY_LIMITS.search + 1);
  expect((await guard(req(app()), 'search'))?.status).toBe(429);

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

test('Internet-Adresse: zuerst das Feld, das Expo dafür nennt; der Absender kann es nicht mit eigenen Angaben überdecken', () => {
  const ip = (headers: Record<string, string>) => clientIp(new Request('http://x', { headers }));
  expect(ip({ 'x-forwarded-for': '6.6.6.6, 1.2.3.4', 'x-real-ip': '1.2.3.4' })).toBe('1.2.3.4');
  expect(ip({ 'cf-connecting-ip': '5.5.5.5', 'x-real-ip': '1.2.3.4' })).toBe('1.2.3.4');
  expect(ip({ 'x-forwarded-for': '1.2.3.4, 10.0.0.1' })).toBe('1.2.3.4');
  expect(ip({})).toBe('unknown');
});
