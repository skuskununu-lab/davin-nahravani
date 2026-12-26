/**
 * Konten (Davin 20.12.): Anmelde-Ausweis, Apple-Token-Prüfung, Rücksprung nur in unsere App, Cloud-Speicher.
 * @jest-environment node
 */
import { DELETE, GET, PUT } from '@/app/api/account+api';
import { POST as appleCallback } from '@/app/api/auth/apple/callback+api';
import { GET as appleStart } from '@/app/api/auth/apple/start+api';
import { GET as googleStart } from '@/app/api/auth/google/start+api';
import { resetAppleKeyCache, verifyAppleToken } from '@/services/account/apple.server';
import { allowedReturn, b64url, createSession, sessionFrom, signPayload } from '@/services/account/session.server';
import { APP_HEADER, APP_TOKEN, DEVICE_HEADER } from '@/services/appAccess';
import { resetGuardMemory } from '@/services/guard.server';

const realFetch = global.fetch;
const SECRET = 'x'.repeat(40);

beforeEach(() => {
  resetGuardMemory();
  resetAppleKeyCache();
  process.env.AUTH_SECRET = SECRET;
});
afterEach(() => {
  global.fetch = realFetch;
  for (const k of ['AUTH_SECRET', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'APPLE_SERVICES_ID']) delete process.env[k];
});

const bearer = (token: string) =>
  new Request('http://x/api/account', {
    headers: { Authorization: `Bearer ${token}`, [APP_HEADER]: APP_TOKEN, [DEVICE_HEADER]: 'device-aaaa-1' },
  });

test('Anmelde-Ausweis: echt, verfälscht, abgelaufen, fremde Konto-Art', async () => {
  const token = await createSession('apple:000123.abc');
  expect(await sessionFrom(bearer(token))).toBe('apple:000123.abc');
  expect(await sessionFrom(bearer(token.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A'))))).toBeNull();
  expect(await sessionFrom(bearer(await createSession('apple:x', Date.now() - 200 * 86400_000)))).toBeNull();
  expect(await sessionFrom(bearer(await signPayload({ uid: 'demo', exp: Date.now() / 1000 + 60 })))).toBeNull();
  // ohne Server-Geheimnis gilt nichts
  delete process.env.AUTH_SECRET;
  expect(await sessionFrom(bearer(token))).toBeNull();
});

test('Rücksprung nur in unsere App oder unsere Web-Seite', () => {
  expect(allowedReturn('outfitbuilder://auth')).toBe(true);
  expect(allowedReturn('exp://192.168.0.5:8081/--/auth')).toBe(true);
  expect(allowedReturn('https://outfitbuilder.expo.app/auth')).toBe(true);
  expect(allowedReturn('http://localhost:8099/auth')).toBe(true);
  expect(allowedReturn('https://evil.example/auth')).toBe(false);
  expect(allowedReturn('https://outfitbuilder.expo.app.evil.example/auth')).toBe(false);
  expect(allowedReturn('outfitbuilder://auth#token=x')).toBe(false);
  expect(allowedReturn(null)).toBe(false);
});

test('Google/Apple nicht eingerichtet → zurück in die App mit „not_configured“', async () => {
  const back = encodeURIComponent('outfitbuilder://auth');
  for (const start of [googleStart, appleStart]) {
    const res = await start(new Request(`http://x/api/auth/p/start?return=${back}`));
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('outfitbuilder://auth#error=not_configured');
    expect((await start(new Request('http://x/start?return=https%3A%2F%2Fevil.example%2F'))).status).toBe(400);
  }
});

// ---- Apple-Token mit eigenem Test-Schlüssel ----
async function appleSetup() {
  const pair = (await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify'],
  )) as CryptoKeyPair;
  const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  global.fetch = jest.fn(async (url: string | URL | Request) => {
    if (String(url).includes('appleid.apple.com/auth/keys'))
      return Response.json({ keys: [{ kid: 'k1', kty: 'RSA', alg: 'RS256', n: jwk.n, e: jwk.e }] });
    throw new Error(`unerwartet: ${String(url)}`);
  }) as typeof fetch;
  const enc = (o: unknown) => b64url(new TextEncoder().encode(JSON.stringify(o)));
  return async (claims: Record<string, unknown>) => {
    const head = enc({ alg: 'RS256', kid: 'k1' });
    const body = enc({ iss: 'https://appleid.apple.com', exp: Math.floor(Date.now() / 1000) + 600, ...claims });
    const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(`${head}.${body}`));
    return `${head}.${body}.${b64url(sig)}`;
  };
}

test('Apple-Token: echt → Konto-ID; fremde App, abgelaufen oder verfälscht → abgelehnt', async () => {
  const sign = await appleSetup();
  expect(await verifyAppleToken(await sign({ aud: 'com.outfitbuilder.app', sub: '001.abc', email: 'a@b.c' }))).toEqual({
    sub: '001.abc',
    email: 'a@b.c',
  });
  expect(await verifyAppleToken(await sign({ aud: 'host.exp.Exponent', sub: '001.abc' }))).not.toBeNull();
  expect(await verifyAppleToken(await sign({ aud: 'com.other.app', sub: '001.abc' }))).toBeNull();
  expect(await verifyAppleToken(await sign({ aud: 'com.outfitbuilder.app', sub: '1', exp: 1 }))).toBeNull();
  const good = await sign({ aud: 'com.outfitbuilder.app', sub: '001.abc' });
  const [h, , s] = good.split('.');
  const fake = `${h}.${b64url(new TextEncoder().encode(JSON.stringify({ iss: 'https://appleid.apple.com', aud: 'com.outfitbuilder.app', sub: 'other', exp: 9e9 })))}.${s}`;
  expect(await verifyAppleToken(fake)).toBeNull();
  // Services ID (Android/Web) nur, wenn eingerichtet
  expect(await verifyAppleToken(await sign({ aud: 'com.outfitbuilder.web', sub: '001.abc' }))).toBeNull();
  process.env.APPLE_SERVICES_ID = 'com.outfitbuilder.web';
  expect(await verifyAppleToken(await sign({ aud: 'com.outfitbuilder.web', sub: '001.abc' }))).not.toBeNull();
});

test('Apple im Browser (Android/Web): Formular von Apple → zurück in die App mit Ausweis, gleiche Konto-ID', async () => {
  const sign = await appleSetup();
  process.env.APPLE_SERVICES_ID = 'com.outfitbuilder.web';
  const state = await signPayload({ r: 'outfitbuilder://auth', n: 'n', exp: Math.floor(Date.now() / 1000) + 600 });
  const body = new URLSearchParams({
    state,
    id_token: await sign({ aud: 'com.outfitbuilder.web', sub: '001.abc' }),
    user: JSON.stringify({ name: { firstName: 'Davin', lastName: 'X' } }),
  });
  const res = await appleCallback(
    new Request('http://x/api/auth/apple/callback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    }),
  );
  const loc = res.headers.get('location') ?? '';
  expect(loc.startsWith('outfitbuilder://auth#')).toBe(true);
  const hash = new URLSearchParams(loc.split('#')[1]);
  expect(hash.get('uid')).toBe('apple:001.abc');
  expect(hash.get('name')).toBe('Davin');
  expect(await sessionFrom(bearer(hash.get('token')!))).toBe('apple:001.abc');
  // abgebrochen
  const cancel = await appleCallback(
    new Request('http://x/cb', { method: 'POST', body: new URLSearchParams({ state, error: 'user_cancelled_authorize' }).toString() }),
  );
  expect(cancel.headers.get('location')).toBe('outfitbuilder://auth#error=cancelled');
  // falscher „state“ → keine Weiterleitung
  expect((await appleCallback(new Request('http://x/cb', { method: 'POST', body: 'state=quatsch' }))).status).toBe(400);
});

test('Cloud-Speicher: nur mit Ausweis; speichern, holen, löschen', async () => {
  process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test';
  process.env.UPSTASH_REDIS_REST_TOKEN = 't';
  const db = new Map<string, string>();
  global.fetch = jest.fn(async (_url: string | URL | Request, init?: RequestInit) => {
    const [cmd, key, value] = JSON.parse(String(init?.body)) as string[];
    if (cmd === 'SET') db.set(key, value);
    if (cmd === 'DEL') db.delete(key);
    return Response.json({ result: cmd === 'GET' ? (db.get(key) ?? null) : 'OK' });
  }) as typeof fetch;
  const token = await createSession('google:42');
  const req = (method: string, body?: string, tok = token) =>
    new Request('http://x/api/account', {
      method,
      body,
      headers: { Authorization: `Bearer ${tok}`, [APP_HEADER]: APP_TOKEN, [DEVICE_HEADER]: 'device-aaaa-1' },
    });
  expect((await GET(req('GET', undefined, 'falsch'))).status).toBe(401);
  expect(await (await GET(req('GET'))).json()).toBeNull();
  expect((await PUT(req('PUT', '[1,2]'))).status).toBe(400);
  expect((await PUT(req('PUT', JSON.stringify({ v: 1, saved: [{ id: 'o1' }] })))).status).toBe(200);
  expect([...db.keys()]).toEqual(['acct:google:42']);
  expect(await (await GET(req('GET'))).json()).toEqual({ v: 1, saved: [{ id: 'o1' }] });
  expect((await DELETE(req('DELETE', '{}'))).status).toBe(200);
  expect(db.size).toBe(0);
});
