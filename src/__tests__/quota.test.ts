/**
 * Limits (Davin 21.12., seit 29.12. pro Monat): der Server zählt, die App kann es nicht umgehen.
 * @jest-environment node
 */
import { GET as quotaRoute, POST as emptyRoundRoute } from '@/app/api/quota+api';
import { POST as tryon } from '@/app/api/tryon+api';
import { createSession } from '@/services/account/session.server';
import { ADMIN_HEADER, APP_HEADER, APP_TOKEN, DEVICE_HEADER } from '@/services/appAccess';
import { resetCostMemory } from '@/services/costs.server';
import { DAILY_LIMITS, guard as rawGuard, resetGuardMemory } from '@/services/guard.server';
import { EMPTY_REFUNDS, LIMITS, QUOTA_IP_PER_DAY, quotaDay, quotaMonth, USAGE_LIMITS } from '@/services/limits';
import { peekQuota, quotaReached, refundEmptyRound, resetQuotaMemory, takeQuota } from '@/services/quota.server';
import { scoped } from '@/services/requestScope.server';

const realFetch = global.fetch;
const switchNow = LIMITS.on;
/** wie in einer echten Anfrage: danach wird umgebucht, was vorgemerkt war */
const guard = (...args: Parameters<typeof rawGuard>) => scoped(() => rawGuard(...args))();
beforeEach(() => {
  // so gilt es ab dem Release; wie es bis dahin ist, steht ganz unten
  LIMITS.on = true;
  resetQuotaMemory();
  resetGuardMemory();
  resetCostMemory();
});
afterEach(() => {
  LIMITS.on = switchNow;
  global.fetch = realFetch;
  delete process.env.GEMINI_API_KEY;
  delete process.env.AUTH_SECRET;
  delete process.env.ADMIN_CODE;
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
});

const DAY = new Date('2026-12-21T12:00:00Z');
const headers = (device = 'device-aaaa-1', ip = '1.2.3.4', extra: Record<string, string> = {}) => ({
  [APP_HEADER]: APP_TOKEN,
  [DEVICE_HEADER]: device,
  'x-forwarded-for': ip,
  ...extra,
});
const req = (h = headers()) => new Request('http://x/api/stylist', { method: 'POST', headers: h, body: '{}' });
const FREE = USAGE_LIMITS.free.outfits;

test('Davins Zahlen vom 29.12.: gratis 12 Runden und 4 Bilder, Premium 60 und 15', () => {
  expect(USAGE_LIMITS).toEqual({ free: { outfits: 12, model: 4 }, premium: { outfits: 60, model: 15 } });
});

test('kostenlos: genau FREE Outfit-Runden im Monat, danach abgelehnt; erst im nächsten Monat wieder', async () => {
  for (let i = 1; i <= FREE; i++) {
    const t = await takeQuota(req(), 'outfits', DAY);
    expect(t.ok).toBe(true);
    expect(t.state.remaining).toBe(FREE - i);
  }
  const over = await takeQuota(req(), 'outfits', DAY);
  expect(over.ok).toBe(false);
  expect(over.state).toMatchObject({ kind: 'outfits', remaining: 0, limit: FREE });
  // abgelehnte Versuche zählen nicht weiter
  expect((await peekQuota(req(), DAY)).outfits).toMatchObject({ used: FREE, remaining: 0 });
  // „Am Model“ hat ein eigenes Limit
  expect((await takeQuota(req(), 'model', DAY)).ok).toBe(true);
  // am nächsten Tag nicht, erst am 1. (Mitternacht deutscher Zeit)
  expect((await takeQuota(req(), 'outfits', new Date('2026-12-22T00:30:00+01:00'))).ok).toBe(false);
  expect((await takeQuota(req(), 'outfits', new Date('2026-12-31T23:30:00+01:00'))).ok).toBe(false);
  expect((await takeQuota(req(), 'outfits', new Date('2027-01-01T00:30:00+01:00'))).ok).toBe(true);
});

test('Tag und Monat wechseln um Mitternacht deutscher Zeit, nicht UTC', () => {
  expect(quotaMonth(new Date('2026-12-31T23:30:00Z'))).toBe('2027-01');
  expect(quotaMonth(new Date('2026-12-31T22:30:00Z'))).toBe('2026-12');
  expect(quotaDay(new Date('2026-12-21T23:30:00Z'))).toBe('2026-12-22');
  expect(quotaDay(new Date('2026-12-21T22:30:00Z'))).toBe('2026-12-21');
});

test('schiefgegangene Anfrage wird gutgeschrieben', async () => {
  const t = await takeQuota(req(), 'outfits', DAY);
  expect(t.state.remaining).toBe(FREE - 1);
  expect((await t.refund()).remaining).toBe(FREE);
});

describe('Runde ohne ein einziges Outfit (Davin 24.12.: fehlgeschlagene Runden korrekt zurück)', () => {
  test('wird gutgeschrieben, aber höchstens EMPTY_REFUNDS mal im Monat', async () => {
    for (let i = 0; i < EMPTY_REFUNDS.free; i++) {
      await takeQuota(req(), 'outfits', DAY);
      expect((await refundEmptyRound(req(), DAY)).remaining).toBe(FREE);
    }
    await takeQuota(req(), 'outfits', DAY);
    expect((await refundEmptyRound(req(), DAY)).remaining).toBe(FREE - 1);
    expect((await peekQuota(req(), DAY)).outfits.remaining).toBe(FREE - 1);
  });

  test('ohne gezählte Runde gibt es nichts zurück, und „Am Model“ bleibt unberührt', async () => {
    await takeQuota(req(), 'model', DAY);
    expect((await refundEmptyRound(req(), DAY)).remaining).toBe(FREE);
    expect((await peekQuota(req(), DAY)).model.used).toBe(1);
    // danach zählt eine echte Runde ganz normal
    expect((await takeQuota(req(), 'outfits', DAY)).state.remaining).toBe(FREE - 1);
  });

  test('POST /api/quota: nur mit App-Zeichen', async () => {
    await takeQuota(req(), 'outfits');
    const post = (h: Record<string, string>) =>
      emptyRoundRoute(new Request('http://x/api/quota', { method: 'POST', headers: h, body: '{}' }));
    expect((await post({ 'x-forwarded-for': '1.2.3.4' })).status).toBe(403);
    expect(await (await post(headers())).json()).toMatchObject({ quota: { kind: 'outfits', remaining: FREE } });
  });
});

test('Gratis-Kontingent bei Upstash leer (Fehler je Befehl, Status 200): die Limits gelten trotzdem, der Server zählt selbst', async () => {
  process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test';
  process.env.UPSTASH_REDIS_REST_TOKEN = 't';
  jest.spyOn(console, 'error').mockImplementation(() => {});
  global.fetch = jest.fn(async (_url: unknown, init?: RequestInit) =>
    Response.json((JSON.parse(String(init?.body)) as unknown[]).map(() => ({ error: 'ERR max requests limit exceeded' }))),
  ) as unknown as typeof fetch;
  // jede echte Anfrage hat ihr eigenes Abruf-Budget
  const take = scoped(() => takeQuota(req(), 'outfits', DAY));
  for (let i = 0; i < FREE; i++) expect((await take()).ok).toBe(true);
  expect((await take()).ok).toBe(false);
  expect((await scoped(() => peekQuota(req(), DAY))()).outfits.remaining).toBe(0);
});

test('neue Geräte-Nummer hilft angemeldet nicht (Konto zählt), IP fängt Neu-Installieren ab', async () => {
  process.env.AUTH_SECRET = 'x'.repeat(40);
  const token = await createSession('apple:123');
  const signed = (device: string) => req(headers(device, '5.5.5.5', { Authorization: `Bearer ${token}` }));
  for (let i = 0; i < FREE; i++) expect((await takeQuota(signed('device-one-11'), 'outfits', DAY)).ok).toBe(true);
  expect((await takeQuota(signed('device-two-22'), 'outfits', DAY)).ok).toBe(false);

  // Gast: immer neue Geräte-Nummern über denselben Anschluss → nach QUOTA_IP_PER_DAY ist für diesen Tag Schluss
  const guest = (i: number, at = DAY) => takeQuota(req(headers(`device-${i}-abcd`, '9.9.9.9')), 'outfits', at);
  for (let i = 0; i < QUOTA_IP_PER_DAY.outfits; i++) expect((await guest(i)).ok).toBe(true);
  const refused = await guest(99);
  expect(refused.ok).toBe(false);
  // das eigene Limit ist nicht verbraucht: die App sagt „morgen geht es weiter“, nicht „diesen Monat ist Schluss“
  expect(refused.state.remaining).toBe(FREE);
  expect(await quotaReached(refused.state).json()).toMatchObject({ error: { reason: 'rate' } });
  expect((await guest(99, new Date('2026-12-22T12:00:00Z'))).ok).toBe(true);
});

test('ein IPv6-Anschluss hat sehr viele Adressen: alle mit demselben Anfang zählen zusammen', async () => {
  const ask = (i: number, ip: string) => takeQuota(req(headers(`device-${i}-ipv6`, ip)), 'outfits', DAY);
  for (let i = 0; i < QUOTA_IP_PER_DAY.outfits; i++) {
    expect((await ask(i, `2a02:0908:12::${i.toString(16)}`)).ok).toBe(true);
  }
  expect((await ask(100, '2a02:908:12:0:abcd:1:2:3')).ok).toBe(false);
  // ein anderer Anschluss ist nicht betroffen
  expect((await ask(101, '2a02:908:12:1::1')).ok).toBe(true);
});

test('/api/quota zeigt den Stand und zählt nichts; ohne App-Zeichen 403', async () => {
  const get = (h: Record<string, string>) => quotaRoute(new Request('http://x/api/quota', { headers: h }));
  expect((await get({})).status).toBe(403);
  const first = (await (await get(headers())).json()) as { quota: Record<string, { remaining: number }> };
  const again = (await (await get(headers())).json()) as { quota: Record<string, { remaining: number }> };
  expect(first.quota.outfits.remaining).toBe(again.quota.outfits.remaining);
  expect(first.quota.model.remaining).toBe(USAGE_LIMITS.free.model);
});

test('Am Model: nach dem Limit 429 mit Grund „quota“ – die Bild-KI wird nicht mehr gefragt', async () => {
  process.env.GEMINI_API_KEY = 'test-key';
  const fetchMock = jest.fn(
    async () =>
      new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: 'QUJD' } }] } }] }),
      ),
  );
  global.fetch = fetchMock as unknown as typeof fetch;
  const ask = () =>
    tryon(
      new Request('http://x/api/tryon', {
        method: 'POST',
        headers: headers('device-model-1'),
        body: JSON.stringify({ items: [{ src: 'https://cdn.example/top.webp', slot: 'top' }], gender: 'women' }),
      }),
    );
  for (let i = 0; i < USAGE_LIMITS.free.model; i++) expect((await ask()).status).toBe(200);
  const calls = fetchMock.mock.calls.length;
  const res = await ask();
  expect(res.status).toBe(429);
  expect(await res.json()).toMatchObject({ error: { reason: 'quota' }, quota: { kind: 'model', remaining: 0 } });
  expect(fetchMock.mock.calls.length).toBe(calls);
});

test('fehlgeschlagenes Bild kostet kein Limit', async () => {
  process.env.GEMINI_API_KEY = 'test-key';
  global.fetch = jest.fn(async () => new Response('boom', { status: 500 })) as unknown as typeof fetch;
  const res = await tryon(
    new Request('http://x/api/tryon', {
      method: 'POST',
      headers: headers('device-fail-1'),
      body: JSON.stringify({ items: [{ src: 'https://cdn.example/top.webp', slot: 'top' }], gender: 'men' }),
    }),
  );
  expect(res.status).toBe(502);
  expect(await res.json()).toMatchObject({ quota: { remaining: USAGE_LIMITS.free.model } });
});

describe('Admin ohne Limits (Davin 22.12.) – nie eine allgemeine Nutzerregel', () => {
  const CODE = 'a1'.repeat(20);
  const admin = (code = CODE) => req(headers('device-admin-1', '7.7.7.7', { [ADMIN_HEADER]: code }));

  test('mit richtigem Code: beliebig viele Outfits, Model-Bilder und Anfragen; zählt für andere nicht mit', async () => {
    process.env.ADMIN_CODE = CODE;
    for (let i = 0; i < 60; i++) {
      expect((await takeQuota(admin(), 'outfits', DAY)).ok).toBe(true);
      expect((await takeQuota(admin(), 'model', DAY)).ok).toBe(true);
      expect(await guard(admin(), 'tryon', DAY)).toBeNull();
    }
    const map = await peekQuota(admin(), DAY);
    expect(map.outfits).toMatchObject({ unlimited: true });
    expect(JSON.parse(JSON.stringify(map.model)).remaining).toBeGreaterThan(1000);
    // jemand anderes im selben WLAN hat sein volles normales Limit
    const other = req(headers('device-other-1', '7.7.7.7'));
    expect((await takeQuota(other, 'outfits', DAY)).state).toMatchObject({ remaining: FREE - 1, limit: FREE });
  });

  test('falscher Code, kein Code oder kein ADMIN_CODE auf dem Server → normale Limits', async () => {
    for (const [server, sent] of [
      [CODE, 'b2'.repeat(20)],
      [CODE, ''],
      ['', CODE],
      ['', ''],
      ['kurz', 'kurz'],
      ['----------------------------------------', '++++++++++++++++++++++++++++++++++++++++'],
    ]) {
      resetQuotaMemory();
      resetGuardMemory();
      if (server) process.env.ADMIN_CODE = server;
      else delete process.env.ADMIN_CODE;
      for (let i = 0; i < FREE; i++) expect((await takeQuota(admin(sent), 'outfits', DAY)).ok).toBe(true);
      expect((await takeQuota(admin(sent), 'outfits', DAY)).ok).toBe(false);
      for (let i = 0; i < DAILY_LIMITS.tryon; i++) expect(await guard(admin(sent), 'tryon', DAY)).toBeNull();
      expect((await guard(admin(sent), 'tryon', DAY))?.status).toBe(429);
    }
  });

  test('Leerzeichen, Striche und Kleinbuchstaben beim Eintippen sind egal', async () => {
    process.env.ADMIN_CODE = 'K7MX-4QPD-9TRW-2HJB';
    expect((await peekQuota(admin('k7mx 4qpd 9trw 2hjb'), DAY)).outfits.unlimited).toBe(true);
  });

  test('Admin-Code ersetzt nicht das Erkennungszeichen der App', async () => {
    process.env.ADMIN_CODE = CODE;
    const r = new Request('http://x', { headers: { [ADMIN_HEADER]: CODE } });
    expect((await guard(r, 'tryon', DAY))?.status).toBe(403);
  });
});

describe('vor dem Release: keine Limits in der Handy-App (Davin 26.12.)', () => {
  beforeEach(() => {
    LIMITS.on = false;
  });
  const website = (h: Record<string, string>) => req(headers('device-web-1', '5.5.5.5', h));

  test('Handy: viel mehr Runden als sonst erlaubt, auch wenn das Limit schon erreicht war', async () => {
    LIMITS.on = true;
    for (let i = 0; i <= FREE; i++) await takeQuota(req(), 'outfits', DAY);
    expect((await peekQuota(req(), DAY)).outfits.remaining).toBe(0);
    LIMITS.on = false;
    for (let i = 0; i < 100; i++) {
      expect((await takeQuota(req(), 'outfits', DAY)).ok).toBe(true);
      expect(await guard(req(), 'stylist', DAY)).toBeNull();
    }
    expect((await peekQuota(req(), DAY)).outfits.unlimited).toBe(true);
    expect((await refundEmptyRound(req(), DAY)).unlimited).toBe(true);
  });

  test('Suchen und Foto-Prüfungen reichen für über 100 Runden, ganz ohne Grenze sind sie nicht', async () => {
    for (const [route, perRound] of [
      ['search', 16],
      ['photo-check', 25],
    ] as const) {
      for (let i = 0; i < perRound * 100; i++) expect(await guard(req(), route, DAY)).toBeNull();
      for (let i = 0; i < DAILY_LIMITS[route] * 5; i++) await guard(req(), route, DAY);
      expect((await guard(req(), route, DAY))?.status).toBe(429);
    }
  });

  test('„Am Model“ und Scan: viel mehr als sonst, mit einer Grenze je Internet-Adresse', async () => {
    for (const route of ['tryon', 'wardrobe-detect'] as const) {
      const max = DAILY_LIMITS[route] * 5;
      for (let i = 0; i < max; i++) {
        expect((await takeQuota(req(), 'model', DAY)).ok).toBe(true);
        expect(await guard(req(), route, DAY)).toBeNull();
      }
      expect((await guard(req(), route, DAY))?.status).toBe(429);
    }
    expect((await peekQuota(req(), DAY)).model.unlimited).toBe(true);
  });

  test('Handy bleibt Handy, auch wenn der Server selbst Kopfzeilen wie Origin dazusetzt oder der User-Agent fehlt', async () => {
    const added = { origin: 'https://outfitbuilder.expo.app', 'sec-fetch-site': 'same-origin' };
    for (const h of [{ ...added, 'user-agent': 'Expo/58 CFNetwork/3800 Darwin/26.0.0' }, added]) {
      expect(await peekQuota(website(h), DAY)).toMatchObject({ outfits: { unlimited: true }, model: { unlimited: true } });
    }
  });

  test('auf der Webseite gelten die Limits weiter', async () => {
    for (const h of [
      { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1' },
      { 'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/140.0 Safari/537.36' },
    ]) {
      resetQuotaMemory();
      resetGuardMemory();
      for (let i = 0; i < FREE; i++) expect((await takeQuota(website(h), 'outfits', DAY)).ok).toBe(true);
      expect((await takeQuota(website(h), 'outfits', DAY)).ok).toBe(false);
      for (let i = 0; i < USAGE_LIMITS.free.model; i++) await takeQuota(website(h), 'model', DAY);
      expect((await takeQuota(website(h), 'model', DAY)).ok).toBe(false);
      expect((await peekQuota(website(h), DAY)).outfits).toMatchObject({ remaining: 0, limit: FREE });
      for (let i = 0; i < DAILY_LIMITS.stylist; i++) await guard(website(h), 'stylist', DAY);
      expect((await guard(website(h), 'stylist', DAY))?.status).toBe(429);
    }
  });
});
