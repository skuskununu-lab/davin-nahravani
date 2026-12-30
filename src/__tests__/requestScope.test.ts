/**
 * Eigene Zähler je Server-Anfrage (Davin 21.12.: Kostenmessung reparieren).
 * Zwei bzw. drei Foto-Prüfungen laufen GLEICHZEITIG über die echte Route – Gemini wird nur simuliert (kein Geld).
 * @jest-environment node
 */
import { POST as photoCheck } from '@/app/api/photo-check+api';
import { clearPhotoCache } from '@/services/ai/photoCheck.server';
import { generate } from '@/services/ai/gemini-stylist.server';
import { resetGuardMemory } from '@/services/guard.server';
import { newScope, scope, scoped, timed, usageReport } from '@/services/requestScope.server';
import { takeSubrequest } from '@/services/subrequests.server';
import { CATALOG } from '@/data/catalog';
import { APP_HEADER, APP_TOKEN, DEVICE_HEADER } from '@/services/appAccess';
import type { Product } from '@/services/types';

const fetchMock = jest.fn();
beforeEach(() => {
  process.env.GEMINI_API_KEY = 'test';
  clearPhotoCache();
  resetGuardMemory();
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
});
afterAll(() => {
  delete process.env.GEMINI_API_KEY;
});

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const product = (id: string, name: string): Product => ({
  ...CATALOG[0],
  slot: 'top',
  id,
  name: { de: name, en: name },
  source: 'channel3',
  gallery: [`https://cdn.trychannel3.com/${id}-0.webp`, `https://cdn.trychannel3.com/${id}-1.webp`],
});
const gemini = (tokensIn: number, tokensOut: number) =>
  new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify({ results: [{ product: 0, photo: 0 }] }) }] } }],
      usageMetadata: { promptTokenCount: tokensIn, candidatesTokenCount: tokensOut, thoughtsTokenCount: 0 },
    }),
  );
const post = (products: Product[], device: string) =>
  photoCheck(
    new Request('http://localhost/api/photo-check', {
      method: 'POST',
      headers: { 'content-type': 'application/json', [APP_HEADER]: APP_TOKEN, [DEVICE_HEADER]: `device-${device}` },
      body: JSON.stringify({ products }),
    }),
  );

/** simuliertes Gemini: Anfrage „A“ antwortet spät mit 1000 Tokens, „B“ früh mit 50, „KAPUTT“ mit HTTP 500 */
function fakeGemini() {
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    if (!String(url).includes('generativelanguage')) return new Response('', { status: 404 });
    const body = String(init?.body ?? '');
    if (body.includes('KAPUTT')) {
      await wait(20);
      return new Response('boom', { status: 500 });
    }
    if (body.includes('Jacke A')) {
      await wait(60);
      return gemini(1000, 100);
    }
    await wait(10);
    return gemini(50, 5);
  });
}

type Usage = {
  tokens: Record<string, { in: number; out: number }>;
  calls: { model: string; in: number; out: number; ok: boolean; status?: number }[];
  subrequests: number;
};

it('zwei gleichzeitige Foto-Prüfungen zählen getrennt (Tokens, Aufrufe, Abrufe)', async () => {
  fakeGemini();
  const [a, b] = await Promise.all([post([product('a1', 'Jacke A')], 'dev-a'), post([product('b1', 'Hemd B')], 'dev-b')]);
  const ua = ((await a.json()) as { usage: Usage }).usage;
  const ub = ((await b.json()) as { usage: Usage }).usage;
  const sum = (u: Usage) => Object.values(u.tokens).reduce((n, t) => n + t.in, 0);
  // vorher: B setzte die gemeinsamen Zähler zurück bzw. A sah die Tokens von B mit
  expect(sum(ua)).toBe(1000);
  expect(sum(ub)).toBe(50);
  expect(ua.calls).toHaveLength(1);
  expect(ub.calls).toHaveLength(1);
  expect(ua.calls[0]).toMatchObject({ in: 1000, out: 100, ok: true });
  // je Anfrage genau ein Gemini-Abruf (der Wächter läuft ohne Upstash im Speicher)
  expect(ua.subrequests).toBe(1);
  expect(ub.subrequests).toBe(1);
});

it('ein Fehler in einer Anfrage landet nicht in der anderen; fehlgeschlagene Aufrufe werden mitgezählt', async () => {
  fakeGemini();
  const [ok, bad] = await Promise.all([post([product('c1', 'Hemd C')], 'dev-c'), post([product('d1', 'KAPUTT')], 'dev-d')]);
  const okJson = (await ok.json()) as { error: string | null; usage: Usage; results: unknown };
  const badJson = (await bad.json()) as { error: string | null; usage: Usage; results: unknown };
  expect(okJson.error).toBeNull();
  expect(badJson.error).toMatch(/HTTP 500/);
  // fehlerhafte Prüfung: nichts freigegeben (nie ungeprüfte Teile)
  expect(badJson.results).toBeNull();
  expect(okJson.usage.calls.every((c) => c.ok)).toBe(true);
  expect(badJson.usage.calls.length).toBeGreaterThan(0);
  expect(badJson.usage.calls.every((c) => !c.ok && c.status === 500)).toBe(true);
});

it('das 10-Abrufe-Limit gilt je Anfrage – eine andere Anfrage setzt es nicht zurück', async () => {
  const counts = await Promise.all(
    [0, 1].map((i) =>
      scoped(async () => {
        let taken = 0;
        for (let n = 0; n < 12; n++) {
          if (takeSubrequest('ai')) taken++;
          await wait(i ? 1 : 2); // abwechselnd, wie zwei echte gleichzeitige Anfragen
        }
        return taken;
      })(),
    ),
  );
  expect(counts).toEqual([10, 10]);
});

it('ein abgebrochener Gemini-Aufruf (Zeitlimit) wird als Aufruf mitgeschrieben', async () => {
  fetchMock.mockImplementation(async () => {
    throw Object.assign(new Error('timed out'), { name: 'TimeoutError' });
  });
  const usage = await scoped(async () => {
    await expect(generate('gemini-test', {}, 10)).rejects.toThrow('timed out');
    return usageReport();
  })();
  expect(usage.calls).toEqual([expect.objectContaining({ model: 'gemini-test', ok: false, status: 0 })]);
});

it('timed misst Dauer und Fehler je Schritt in der eigenen Anfrage', async () => {
  const steps = await scoped(async () => {
    await timed('plan', () => wait(5));
    await expect(timed('suche', () => Promise.reject(Object.assign(new Error('x'), { status: 429 })))).rejects.toThrow();
    return scope().steps;
  })();
  expect(steps.map((s) => [s.step, s.ok, s.note])).toEqual([
    ['plan', true, undefined],
    ['suche', false, 'HTTP 429'],
  ]);
  expect(steps[0].ms).toBeGreaterThanOrEqual(0);
  expect(newScope().steps).toEqual([]);
});
