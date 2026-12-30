/**
 * Notbremse und Kosten-Grenzen, Fall für Fall (Davin 30.12.): mehrere Server gegen ein nachgebautes Upstash.
 * Google, Channel3 und Upstash sind nachgebaut, es kostet nichts.
 * @jest-environment node
 */
/* eslint-disable @typescript-eslint/no-require-imports -- Module je Server frisch laden (jest.isolateModules) */
import { createSession } from '@/services/account/session.server';
import type { scoped } from '@/services/requestScope.server';
import { defaultRequest } from '@/services/types';

const env = { ...process.env };
const realFetch = global.fetch;
beforeEach(() => {
  process.env = { ...env, GEMINI_API_KEY: 'g' };
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.UPSTASH_REDIS_REST_URL;
  for (const m of ['log', 'warn', 'error'] as const) jest.spyOn(console, m).mockImplementation(() => {});
});
afterEach(() => {
  process.env = env;
  global.fetch = realFetch;
  jest.restoreAllMocks();
});
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Route = (request: Request) => Promise<Response>;
type Shared = { __outfitbuilder?: object };
/** ein eigener Server: eigene Kopie aller Module und eigener Arbeitsspeicher. ofSameServer = nur eine neue Kopie der Module */
function server(limitsOn = false, ofSameServer = false) {
  if (!ofSameServer) delete (globalThis as Shared).__outfitbuilder;
  let mod!: {
    tryon: Route;
    detect: Route;
    photo: Route;
    search: Route;
    stylist: Route;
    guard: typeof import('@/services/guard.server').guard;
    scoped: typeof scoped;
  };
  jest.isolateModules(() => {
    (require('@/services/limits') as typeof import('@/services/limits')).LIMITS.on = limitsOn;
    mod = {
      tryon: require('@/app/api/tryon+api').POST,
      detect: require('@/app/api/wardrobe-detect+api').POST,
      photo: require('@/app/api/photo-check+api').POST,
      search: require('@/app/api/search+api').POST,
      stylist: require('@/app/api/stylist+api').POST,
      guard: require('@/services/guard.server').guard,
      scoped: require('@/services/requestScope.server').scoped,
    };
  });
  return mod;
}

/** 4000 × 1,50 $ + 800 × 7,50 $ + 1120 × 30 $ je Million = 4,56 Cent */
const CT = 4.56;
const IMAGE = {
  candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: 'QUJD' } }] } }],
  usageMetadata: {
    promptTokenCount: 4000,
    candidatesTokenCount: 1120,
    thoughtsTokenCount: 800,
    candidatesTokensDetails: [{ modality: 'IMAGE', tokenCount: 1120 }],
  },
};
/** ein Bild mit so viel Verbrauch, dass es genau `cents` kostet */
const imageFor = (cents: number) => ({
  ...IMAGE,
  usageMetadata: { promptTokenCount: 0, thoughtsTokenCount: Math.round((cents * 10_000) / 7.5), candidatesTokenCount: 0 },
});

type Mode = 'ok' | 'down' | 'full' | 'noWrite' | 'answerLost';
/** nachgebautes Upstash, Google und Channel3; answer = Antwort der KI */
function world({ upstash = true, aiMs = 0, answer = (): Response => Response.json(IMAGE) } = {}) {
  if (upstash) {
    process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test';
    process.env.UPSTASH_REDIS_REST_TOKEN = 't';
  }
  const numbers = new Map<string, number>();
  const hashes = new Map<string, Map<string, number>>();
  const state = { mode: 'ok' as Mode, ai: 0, channel3: 0, commands: 0, answer };
  const run = ([cmd, key, a, b, ...more]: string[]): unknown => {
    state.commands++;
    const hash = () => hashes.get(key) ?? hashes.set(key, new Map()).get(key)!;
    if (cmd === 'INCR' || cmd === 'DECR' || cmd === 'INCRBY') {
      const by = cmd === 'INCRBY' ? Number(a) : cmd === 'INCR' ? 1 : -1;
      return numbers.set(key, (numbers.get(key) ?? 0) + by).get(key);
    }
    if (cmd === 'HINCRBY')
      return hash()
        .set(a, (hash().get(a) ?? 0) + Number(b))
        .get(a);
    if (cmd === 'HGETALL' || cmd === 'ZRANGE') return [...(hashes.get(key) ?? [])].flat().map(String);
    if (cmd === 'ZADD') {
      const pairs = [b, ...more];
      for (let i = 0; i < pairs.length; i += 2)
        hash().set(pairs[i + 1], Math.max(hash().get(pairs[i + 1]) ?? 0, Number(pairs[i])));
      return 0;
    }
    if (cmd === 'MGET') return [key, a, b, ...more].filter(Boolean).map((k) => String(numbers.get(k) ?? 0));
    if (cmd === 'GET') return numbers.has(key) ? String(numbers.get(key)) : null;
    // Ablaufdatum: nur für Einträge, die es gibt
    return cmd === 'EXPIRE' ? Number(numbers.has(key) || hashes.has(key)) : null;
  };
  global.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).includes('channel3')) {
      state.channel3++;
      return Response.json({ products: [] });
    }
    if (!String(url).startsWith('https://redis.test')) {
      state.ai++;
      await wait(aiMs);
      return state.answer();
    }
    await wait(1);
    if (state.mode === 'down') throw new Error('down');
    const body = JSON.parse(String(init?.body)) as string[][];
    if (!String(url).endsWith('/pipeline')) return Response.json({ result: null });
    const reads = ['GET', 'MGET', 'HGETALL', 'ZRANGE'];
    // Gratis-Kontingent leer oder Speicher voll: Status 200, der Fehler steht je Befehl
    const res = body.map((c) =>
      state.mode === 'full' || (state.mode === 'noWrite' && !reads.includes(c[0]))
        ? { error: 'ERR limit exceeded' }
        : { result: run(c) },
    );
    if (state.mode === 'answerLost') throw new Error('timeout');
    return Response.json(res);
  }) as typeof fetch;
  const day = new Date().toISOString().slice(0, 10);
  return {
    state,
    hashes,
    /** Notbremse: gebuchte Cent samt Vorgemerktem */
    brake: () => (numbers.get(`cost:${day}:all`) ?? 0) / 1000,
    /** Tabelle im Posteingang: Feld → Summe über alle Server */
    table: () => {
      const sums: Record<string, number> = {};
      hashes.get(`costs:${day}`)?.forEach((n, member) => (sums[member.split('@')[0]] = (sums[member.split('@')[0]] ?? 0) + n));
      return sums;
    },
  };
}

let people = 0;
const APP = { 'x-outfitbuilder-app': 'ob-app-2026-12' };
const post = (path: string, body: unknown, extra: Record<string, string> = {}) => {
  people++;
  return new Request(`http://x/api/${path}`, {
    method: 'POST',
    headers: {
      ...APP,
      'x-outfitbuilder-device': `device-${people}-test`,
      'x-real-ip': `10.0.${people >> 8}.${people & 255}`,
      ...extra,
    },
    body: JSON.stringify(body),
  });
};
/** jedes Bild kommt von einem neuen Gerät an einem neuen Anschluss */
const image = (extra?: Record<string, string>) =>
  post('tryon', { items: [{ src: 'https://cdn.example/top.webp', slot: 'top' }], gender: 'women' }, extra);
const LIMIT = 310;

describe('gleichzeitige Anfragen', () => {
  test('300 Bilder gleichzeitig auf 10 Servern: zusammen nie mehr als 3,10 $', async () => {
    const w = world({ aiMs: 50 });
    const servers = Array.from({ length: 10 }, () => server());
    const all = await Promise.all(Array.from({ length: 300 }, (_, i) => servers[i % 10].tryon(image())));
    await wait(30);
    expect(w.state.ai * CT).toBeLessThanOrEqual(LIMIT);
    // die Bremse greift nicht schon viel zu früh
    expect(w.state.ai).toBeGreaterThan(40);
    expect(all.filter((r) => r.status === 429)).toHaveLength(300 - w.state.ai);
    // danach steht genau der echte Betrag da: abgelehnte Bilder zählen nicht, kein Cent doppelt
    expect(w.brake()).toBeCloseTo(w.state.ai * CT);
    expect(w.table()).toEqual({ tryon: Math.round(w.state.ai * CT * 1000), 'tryon:n': w.state.ai });
  }, 30_000);

  test('ohne Upstash hält ein Server die Grenze auch bei 200 gleichzeitig', async () => {
    const w = world({ upstash: false, aiMs: 50 });
    const only = server();
    await Promise.all(Array.from({ length: 200 }, () => only.tryon(image())));
    expect(w.state.ai * CT).toBeLessThanOrEqual(LIMIT);
    expect(w.state.ai).toBeGreaterThan(40);
  }, 30_000);
});

test('nacheinander auf 3 Servern: alle sehen dieselbe Summe', async () => {
  const w = world({ answer: () => Response.json(imageFor(50)) });
  const servers = [server(), server(), server()];
  for (let i = 0; i < 12; i++) {
    await servers[i % 3].tryon(image());
    await wait(8);
  }
  expect(w.state.ai).toBe(6);
  expect(w.brake()).toBeCloseTo(300);
});

test('ohne Upstash: jeder Weg hat seine eigene Kopie der Dateien (so packt Expo), die Bremse zählt trotzdem zusammen', async () => {
  const w = world({ upstash: false, answer: () => Response.json(imageFor(299)) });
  const pictures = server();
  const outfits = server(false, true);
  await pictures.tryon(image());
  await wait(5);
  const ask = async (s: typeof outfits) => (await s.scoped(() => s.guard(post('stylist', {}), 'stylist'))())?.status ?? 'erlaubt';
  expect(await ask(outfits)).toBe(429);
  expect(await ask(server())).toBe('erlaubt');
  expect(w.state.ai).toBe(1);
});

describe('Upstash fällt aus', () => {
  for (const mode of ['down', 'full', 'noWrite'] as const)
    test(`${{ down: 'nicht erreichbar', full: 'Gratis-Befehle aufgebraucht', noWrite: 'Speicher voll' }[mode]}: je Server höchstens 30 Cent, später nachgetragen`, async () => {
      const w = world();
      const servers = [server(), server(), server()];
      for (const s of servers) await s.tryon(image());
      await wait(10);
      w.state.mode = mode;
      const before = w.state.ai;
      for (let i = 0; i < 45; i++) {
        await servers[i % 3].tryon(image());
        await wait(3);
      }
      const extra = w.state.ai - before;
      expect(extra * CT).toBeLessThanOrEqual(3 * 30);
      // ein kurzer Ausfall stört niemanden: ein paar Anfragen gehen noch
      expect(extra).toBeGreaterThanOrEqual(3);
      w.state.mode = 'ok';
      for (const s of servers) await s.tryon(image());
      await wait(20);
      expect(w.brake()).toBeCloseTo(w.state.ai * CT);
      expect(w.table().tryon / 1000).toBeCloseTo(w.state.ai * CT);
    }, 30_000);

  test('die Antwort geht verloren: die Tabelle stimmt genau, die Bremse steht nie zu niedrig', async () => {
    const w = world();
    const only = server();
    for (const mode of ['ok', 'answerLost', 'answerLost', 'ok'] as const) {
      w.state.mode = mode;
      await only.tryon(image());
      await wait(10);
    }
    expect(w.table()).toEqual({ tryon: 4 * CT * 1000, 'tryon:n': 4 });
    expect(w.brake()).toBeGreaterThanOrEqual(4 * CT - 0.001);
    // höchstens der Unterschied zwischen Vorgemerktem und echtem Betrag, nichts doppelt
    expect(w.brake()).toBeLessThan(4 * 6);
  });
});

describe('fehlende Kosten-Angaben', () => {
  const booked = async (answer: () => Response) => {
    const w = world({ answer });
    await server().tryon(image());
    await wait(10);
    return { brake: w.brake(), table: w.table() };
  };
  test('Bild ohne Verbrauch: der vorgemerkte Betrag bleibt stehen und ist als geschätzt erkennbar', async () => {
    const { brake, table } = await booked(() => Response.json({ candidates: IMAGE.candidates }));
    expect(brake).toBeGreaterThanOrEqual(CT);
    expect(table.unsure).toBeGreaterThan(0);
    expect((table.tryon + table.unsure) / 1000).toBeCloseTo(brake);
  });
  test('Aufruf abgebrochen (Zeitlimit): Google kann ihn berechnen, also zählt er', async () => {
    const { brake } = await booked(() => {
      throw new Error('TimeoutError');
    });
    expect(brake).toBeGreaterThanOrEqual(CT);
  });
  test('Google meldet einen Fehler: kostet nichts, das Vorgemerkte ist wieder frei', async () => {
    const { brake } = await booked(() => new Response('boom', { status: 500 }));
    expect(brake).toBe(0);
  });
  test('Server stürzt mitten in der Anfrage ab: das Vorgemerkte bleibt stehen', async () => {
    const w = world();
    // scoped() fehlt: die Arbeit nach der Antwort läuft nie
    expect(await server().guard(image(), 'tryon')).toBeNull();
    expect(w.brake()).toBeGreaterThanOrEqual(CT);
  });
});

test('Kostendeckel: ein Konto auf zwei Geräten zählt zusammen, ein Gast daneben ist nicht betroffen', async () => {
  process.env.AUTH_SECRET = 'x'.repeat(40);
  const w = world({ answer: () => Response.json(imageFor(79)) });
  const login = { Authorization: `Bearer ${await createSession('apple:abc')}` };
  const [one, two] = [server(true), server(true)];
  await one.tryon(image(login));
  await wait(10);
  const ask = async (extra?: Record<string, string>) =>
    (await two.scoped(() => two.guard(post('stylist', {}, extra), 'stylist'))())?.status ?? 'erlaubt';
  expect(await ask(login)).toBe(429);
  expect(await ask()).toBe('erlaubt');
  expect(w.state.ai).toBe(1);
});

test('eine angefangene Runde wird noch fertig, wenn die Bremse greift, aber höchstens 10 Cent darüber', async () => {
  const w = world({ answer: () => Response.json(imageFor(299.9)) });
  const s = server();
  await s.tryon(image());
  await wait(10);
  const ask = (route: 'stylist' | 'photo-check' | 'search') => s.scoped(() => s.guard(post(route, {}), route))();
  expect((await ask('stylist'))?.status).toBe(429);
  expect(await ask('photo-check')).toBeNull();
  expect(await ask('search')).toBeNull();
  await wait(10);
  w.state.answer = () => Response.json(imageFor(9.8));
  process.env.ADMIN_CODE = 'a1'.repeat(20);
  // der Admin wird nie gebremst, sein Bild zählt aber mit
  expect((await s.tryon(image({ 'x-outfitbuilder-admin': 'a1'.repeat(20) }))).status).toBe(200);
  await wait(10);
  expect((await ask('photo-check'))?.status).toBe(429);
  // die Produktsuche bei Shopify kostet nichts und geht weiter
  expect(await ask('search')).toBeNull();
});

describe('bezahlte Suchen', () => {
  const month = () =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit' })
      .format(new Date())
      .slice(0, 7);
  const query = (text: string) => ({ query: { gender: 'men', slot: 'top', text, type: 'sweater' } });
  beforeEach(() => {
    process.env.CHANNEL3_API_KEY = 'k';
    delete process.env.SHOPIFY_CATALOG_TOKEN;
  });

  test('Channel3: die ersten 1.000 im Monat sind frei, danach zählt jede 0,7 Cent', async () => {
    const w = world();
    w.hashes.set(`cost:${month()}`, new Map([['channel3', 998]]));
    const servers = [server(), server()];
    for (let i = 0; i < 4; i++) {
      await servers[i % 2].search(post('search', query(`pullover ${i}`)));
      await wait(15);
    }
    expect(w.state.channel3).toBe(4);
    expect(w.table()).toEqual({ 'channel3:n': 4, channel3: 1400 });
    expect(w.brake()).toBeCloseTo(1.4);
  });

  test('Channel3: ist die Bremse zu, wird dort nicht mehr gesucht', async () => {
    const w = world({ answer: () => Response.json(imageFor(312)) });
    const s = server();
    await s.tryon(image());
    await wait(10);
    const res = await s.search(post('search', query('pullover')));
    expect(await res.json()).toMatchObject({ error: { reason: 'credits' } });
    expect(w.state.channel3).toBe(0);
    await wait(10);
    expect(w.brake()).toBeCloseTo(312);
  });

  test('Google-Suchen: nur was über 5.000 im Monat liegt, kostet 1,4 Cent', async () => {
    const usageMetadata = { promptTokenCount: 1000, candidatesTokenCount: 100 };
    const text = JSON.stringify({ reply: 'Gern.', suggestions: [], outfits: [] });
    const answer = () =>
      Response.json({
        candidates: [{ content: { parts: [{ text }] }, groundingMetadata: { webSearchQueries: ['a', 'b', 'c'] } }],
        usageMetadata,
      });
    const w = world({ answer });
    w.hashes.set(`cost:${month()}`, new Map([['google', 4999]]));
    const body = { request: defaultRequest(), message: 'Etwas wie im neuen Film, bitte', locale: 'de', deferProducts: true };
    await server().stylist(post('stylist', body));
    await wait(30);
    const { google = 0, 'google:n': n } = w.table();
    expect(n).toBeGreaterThan(1);
    expect(google).toBe((n - 1) * 1400);
    expect(w.brake()).toBeCloseTo((w.table().stylist + google) / 1000);
  });
});

test('ein Foto-Paket braucht wenige Upstash-Befehle (Gratis-Kontingent 500.000 im Monat)', async () => {
  const w = world();
  const s = server();
  const ask = () => s.scoped(() => s.guard(post('photo-check', {}), 'photo-check'))();
  await ask();
  await wait(10);
  w.state.commands = 0;
  await ask();
  await wait(10);
  expect(w.state.commands).toBeLessThanOrEqual(3);
});
