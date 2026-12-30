/**
 * Echte KI-Kosten (Davin 29.12.): jeder bezahlte Aufruf wird mitgeschrieben, Kostendeckel und Notbremse halten.
 * Google und Upstash sind hier nachgebaut, es kostet nichts.
 * @jest-environment node
 */
import { GET as inbox } from '@/app/api/inbox+api';
import { POST as stylist } from '@/app/api/stylist+api';
import { POST as tryon } from '@/app/api/tryon+api';
import { POST as detect } from '@/app/api/wardrobe-detect+api';
import { centsFor } from '@/services/ai/aiCost';
import { ADMIN_HEADER, APP_HEADER, APP_TOKEN, DEVICE_HEADER } from '@/services/appAccess';
import { costDayKey, costTable, dayCents, dayId, resetCostMemory } from '@/services/costs.server';
import { guard, resetGuardMemory } from '@/services/guard.server';
import { AI_DAY_CENTS, AI_PERSON_CENTS, LIMITS, quotaMonth, USAGE_LIMITS } from '@/services/limits';
import { resetQuotaMemory } from '@/services/quota.server';
import { scoped } from '@/services/requestScope.server';
import { defaultRequest } from '@/services/types';
import { resetUpstash } from '@/services/upstash.server';

const env = { ...process.env };
const realFetch = global.fetch;
const switchNow = LIMITS.on;
let log: jest.SpyInstance;

beforeEach(() => {
  process.env = { ...env, GEMINI_API_KEY: 'g' };
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.UPSTASH_REDIS_REST_URL;
  LIMITS.on = true;
  resetCostMemory();
  resetGuardMemory();
  resetQuotaMemory();
  resetUpstash();
  log = jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  process.env = env;
  LIMITS.on = switchNow;
  global.fetch = realFetch;
  jest.restoreAllMocks();
});

const DEVICE = 'device-kosten-1';
const post = (path: string, body: unknown, extra: Record<string, string> = {}) =>
  new Request(`http://x/api/${path}`, {
    method: 'POST',
    headers: { [APP_HEADER]: APP_TOKEN, [DEVICE_HEADER]: DEVICE, 'x-forwarded-for': '1.2.3.4', ...extra },
    body: JSON.stringify(body),
  });
const model = (extra?: Record<string, string>) =>
  tryon(post('tryon', { items: [{ src: 'https://cdn.example/top.webp', slot: 'top' }], gender: 'women' }, extra));
/** die Arbeit nach der Antwort abwarten */
const settle = () => new Promise((r) => setTimeout(r, 20));

/** Antwort der Bild-KI, wie Google sie beschreibt: 1.120 Bild-Tokens, dazu Eingabe und Nachdenken */
const IMAGE = {
  candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: 'QUJD' } }] } }],
  usageMetadata: {
    promptTokenCount: 4000,
    candidatesTokenCount: 1120,
    thoughtsTokenCount: 800,
    candidatesTokensDetails: [{ modality: 'IMAGE', tokenCount: 1120 }],
  },
};
/** 4000 × 1,50 $ + 800 × 7,50 $ + 1120 × 30 $ je Million = 4,56 Cent */
const IMAGE_CENTS = 4.56;

/** kleines Upstash im Arbeitsspeicher; die Bild-KI antwortet mit `answer` */
function fakeServices(answer: () => Response = () => Response.json(IMAGE)) {
  process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test';
  process.env.UPSTASH_REDIS_REST_TOKEN = 't';
  const store = new Map<string, number>();
  const hashes = new Map<string, Map<string, number>>();
  const ttl = new Map<string, number>();
  const state = { down: false, pipelines: 0, ai: 0 };
  const run = ([cmd, key, a, b, ...more]: string[]): unknown => {
    const bump = (n: number) => (store.set(key, (store.get(key) ?? 0) + n), store.get(key));
    if (cmd === 'INCR') return bump(1);
    if (cmd === 'DECR') return bump(-1);
    if (cmd === 'INCRBY') return bump(Number(a));
    if (cmd === 'GET') return store.has(key) ? String(store.get(key)) : null;
    if (cmd === 'EXPIRE') return (ttl.set(key, Number(a)), 1);
    if (cmd === 'ZADD') {
      const h = hashes.get(key) ?? hashes.set(key, new Map()).get(key)!;
      for (let i = 0, list = [b, ...more]; i < list.length; i += 2)
        h.set(list[i + 1], Math.max(h.get(list[i + 1]) ?? 0, Number(list[i])));
      return 0;
    }
    if (cmd === 'HGETALL' || cmd === 'ZRANGE') return [...(hashes.get(key) ?? [])].flat().map(String);
    if (cmd === 'HINCRBY') {
      const h = hashes.get(key) ?? new Map<string, number>();
      hashes.set(key, h.set(a, (h.get(a) ?? 0) + Number(b)));
      return h.get(a);
    }
    return [];
  };
  global.fetch = jest.fn(async (url: string | URL | Request, init?: RequestInit) => {
    if (!String(url).startsWith('https://redis.test')) {
      state.ai++;
      return answer();
    }
    if (state.down) throw new Error('down');
    state.pipelines++;
    return Response.json((JSON.parse(String(init?.body)) as string[][]).map((c) => ({ result: run(c) })));
  }) as typeof fetch;
  /** Tabelle von heute: Feld → Summe */
  const table = () => costTable([...(hashes.get(costDayKey(new Date())) ?? [])].flat().map(String));
  return { store, hashes, ttl, state, table };
}

test('Preise: auch die Ersatz-Modelle der Foto-Prüfung haben einen, ab Januar den neuen', () => {
  const cents = (name: string, at: string) => centsFor([{ model: name, in: 1_000_000, out: 1_000_000 }], new Date(at));
  expect(cents('gemini-3.6-flash', '2026-12-31T12:00:00Z')).toBeCloseTo(450);
  expect(cents('gemini-3.6-flash', '2027-01-01T12:00:00Z')).toBeCloseTo(900);
  expect(cents('gemini-3.1-flash-lite', '2027-01-01T12:00:00Z')).toBeCloseTo(175);
});

test('Preise: Bild, Nachdenken und schon bekannte Eingabe werden richtig gerechnet', () => {
  const image = { model: 'gemini-nano-banana-3', in: 4000, out: 800, img: 1120 };
  expect(centsFor([image])).toBeCloseTo(IMAGE_CENTS);
  const plan = { model: 'gemini-3.8-flash', in: 1_000_000, out: 0, cached: 1_000_000 };
  expect(centsFor([plan], new Date('2027-01-05T00:00:00Z'))).toBeCloseTo(15);
  expect(centsFor([{ model: 'unbekannt', in: 1, out: 1 }])).toBeNull();
});

test('ein Bild „Am Model“ steht mit seinen echten Kosten im Server-Log und im Speicher, ohne Gerät in der Tages-Summe', async () => {
  const { hashes, store, ttl, table } = fakeServices();
  expect((await model()).status).toBe(200);
  await settle();
  const line = log.mock.calls.map((c) => String(c[0])).find((t) => t.startsWith('[timing]'))!;
  expect(JSON.parse(line.slice(9)).ct).toBeCloseTo(IMAGE_CENTS);
  expect(table()).toEqual({ tryon: 4560, 'tryon:n': 1 });
  expect(store.get(dayId(new Date()))).toBe(4560);
  expect(hashes.get(`cost:${quotaMonth()}`)!.get(`d:${DEVICE}`)).toBe(4560);
  expect(JSON.stringify([...hashes.get(costDayKey(new Date()))!])).not.toContain(DEVICE);
  // jeder Zähler löscht sich von selbst, die mit der Internet-Adresse nach zwei Tagen
  for (const [key, seconds] of ttl) expect(seconds).toBeLessThanOrEqual((/:ip:|^rl:/.test(key) ? 2 : 400) * 86400);
  expect([...store.keys(), ...hashes.keys()].every((key) => ttl.has(key))).toBe(true);
});

test('auch ein abgebrochener oder fehlgeschlagener Aufruf steht im Log', async () => {
  fakeServices(() => new Response('boom', { status: 500 }));
  expect((await model()).status).toBe(502);
  const line = log.mock.calls.map((c) => String(c[0])).find((t) => t.startsWith('[timing]'))!;
  expect(JSON.parse(line.slice(9)).ai[0]).toMatchObject(['gemini-nano-banana-3', 0, 0, expect.any(Number), 500]);
});

test('Admin: ohne Limit, die Kosten zählen trotzdem mit', async () => {
  process.env.ADMIN_CODE = 'a1'.repeat(20);
  const { table, store } = fakeServices();
  await model({ [ADMIN_HEADER]: 'a1'.repeat(20) });
  await settle();
  expect(table().tryon).toBe(4560);
  expect(store.get(dayId(new Date()))).toBe(4560);
});

test('Speicher kurz weg: nichts geht verloren, beim nächsten Mal wird nachgetragen', async () => {
  const { hashes, state, table } = fakeServices();
  state.down = true;
  await model();
  await settle();
  expect(hashes.size).toBe(0);
  state.down = false;
  await model();
  await settle();
  expect(table()).toEqual({ tryon: 2 * 4560, 'tryon:n': 2 });
});

test('Posteingang: Tabelle mit Tag und Monat', async () => {
  process.env.INBOX_TOKEN = 'x'.repeat(20);
  fakeServices();
  await model();
  await model();
  await settle();
  const page = await (await inbox(new Request(`http://x/api/inbox?token=${'x'.repeat(20)}`))).text();
  expect(page).toContain('KI-Kosten');
  expect(page).toContain(`Monat ${new Date().toISOString().slice(0, 7)}`);
  // 2 × 4,56 Cent
  expect(page).toContain('<b>0.09 $</b>');
});

describe('Kostendeckel je Gerät und Notbremse für alle', () => {
  const ask = (path: 'stylist' | 'photo-check' | 'tryon' | 'wardrobe-detect' | 'search', now?: Date) =>
    scoped(() => guard(post(path, {}), path, now))();

  test('normale Nutzung stößt nie an den Deckel: alle Runden und Bilder zu Preisen ab Januar passen darunter', () => {
    // geschätzt: 2,1 Cent je Runde, 5 Cent je Bild, 13 Cent für Outfit des Tages, Scans und Tauschen
    for (const plan of ['free', 'premium'] as const)
      expect(USAGE_LIMITS[plan].outfits * 2.1 + USAGE_LIMITS[plan].model * 5 + 13).toBeLessThan(AI_PERSON_CENTS[plan]);
  });

  test('Deckel erreicht: freundliche Meldung statt KI, eine angefangene Runde wird fertig, Suchen gehen weiter', async () => {
    const { hashes } = fakeServices();
    hashes.set(`cost:${quotaMonth()}`, new Map([[`d:${DEVICE}`, AI_PERSON_CENTS.free * 1000 + 1]]));
    const stop = await ask('stylist');
    expect(stop?.status).toBe(429);
    expect(await stop!.json()).toMatchObject({ error: { reason: 'quota' }, quota: { kind: 'outfits', remaining: 0 } });
    expect(await (await ask('tryon'))!.json()).toMatchObject({ quota: { kind: 'model', remaining: 0 } });
    expect((await ask('wardrobe-detect'))?.status).toBe(429);
    expect(await ask('photo-check')).toBeNull();
    expect(await ask('search')).toBeNull();
    // vor dem Release gilt der Deckel in der Handy-App nicht
    LIMITS.on = false;
    expect(await ask('stylist')).toBeNull();
  });

  test('Notbremse: über dem Tagesbetrag läuft keine KI mehr, auch vor dem Release; am nächsten Tag wieder', async () => {
    LIMITS.on = false;
    const { store, state } = fakeServices();
    store.set(dayId(new Date()), AI_DAY_CENTS * 1000);
    const res = await model();
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ error: { reason: 'rate' } });
    expect(state.ai).toBe(0);
    expect(await ask('search')).toBeNull();
    expect(await ask('tryon', new Date(Date.now() + 86400_000))).toBeNull();
  });

  test('Tabelle: Summe über alle Server, eine Anzahl ist kein Geld', () => {
    const sums = costTable(['stylist@a', '1500', 'stylist@b', '500', 'stylist:n@a', '999999', 'google:n@b', '999999']);
    expect(sums).toEqual({ stylist: 2000, 'stylist:n': 999999, 'google:n': 999999 });
    expect(dayCents(sums)).toBe(2);
  });

  test('ohne Upstash bremst jeder Server für sich', async () => {
    LIMITS.on = false;
    // ein Bild mit absurd viel Verbrauch
    const usageMetadata = { promptTokenCount: 0, candidatesTokenCount: 1_100_000 };
    const fetchMock = jest.fn(async () => Response.json({ ...IMAGE, usageMetadata }));
    global.fetch = fetchMock as unknown as typeof fetch;
    expect((await model()).status).toBe(200);
    await settle();
    expect((await model()).status).toBe(429);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

test('Frage im Chat ohne neue Outfits zählt nicht als Runde, eine echte Runde schon', async () => {
  process.env.CHANNEL3_API_KEY = 'k';
  const updatedRequest = {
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
  const pieces = ['sweater', 'jeans', 'sneakers'].map((type) => ({ type, query: `${type} navy`, maxPrice: null }));
  const ask = async (outfits: unknown[]) => {
    const text = JSON.stringify({ reply: 'Ja, das passt gut.', suggestions: [], updatedRequest, outfits });
    global.fetch = jest.fn(async () => Response.json({ candidates: [{ content: { parts: [{ text }] } }] })) as typeof fetch;
    const body = { request: defaultRequest(), message: 'Passt das ins Büro?', locale: 'de', deferProducts: true };
    const res = await stylist(post('stylist', body));
    return (await res.json()) as { reply: string; aiError?: string; quota: { remaining: number } };
  };
  const talk = await ask([]);
  expect(talk).toMatchObject({ reply: 'Ja, das passt gut.', quota: { remaining: USAGE_LIMITS.free.outfits } });
  const round = await ask([{ title: 'Navy', description: 'Ruhig.', pieces }]);
  expect(round.aiError).toBeUndefined();
  expect(round.quota.remaining).toBe(USAGE_LIMITS.free.outfits - 1);
});

test('Schrank-Scan wird mit seinen Kosten mitgeschrieben', async () => {
  const usageMetadata = { promptTokenCount: 1000, candidatesTokenCount: 100 };
  const { table } = fakeServices(() => Response.json({ candidates: [{ content: { parts: [{ text: '{}' }] } }], usageMetadata }));
  await detect(post('wardrobe-detect', { imageBase64: 'QUJD' }));
  await settle();
  expect(table()['wardrobe-detect']).toBeGreaterThan(0);
  expect(table()['wardrobe-detect:n']).toBe(1);
});
