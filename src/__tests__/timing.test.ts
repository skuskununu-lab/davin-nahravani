/**
 * Zeitmessung pro Schritt (Davin 21.12.): misst, ohne am Ergebnis etwas zu ändern, und schickt nichts Persönliches.
 */
import { centsFor } from '@/services/ai/aiCost';
import { fulfillPlans } from '@/services/products/fulfill';
import { cleanTimings } from '@/services/stats.shared';
import {
  addAi,
  addStep,
  finishTrace,
  markSince,
  measure,
  newTrace,
  noteCutout,
  recentTimings,
  summarize,
  takeTimingsForStats,
} from '@/services/timing';
import { CATALOG } from '@/data/catalog';
import type { OutfitPlan } from '@/services/ai/plan';
import type { ProductProvider } from '@/services/products/types';
import type { OutfitRequest, Product } from '@/services/types';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

it('misst Schritte mit Dauer, Fehlern und abgebrochenen Anfragen', async () => {
  const first = newTrace();
  expect(first.id).toMatch(/^r-[a-z0-9]{6,24}$/);
  await measure(first, 'search', async () => 'ok');
  await expect(measure(first, 'photo-check', () => Promise.reject(new Error('HTTP 429')))).rejects.toThrow();
  const timeout = Object.assign(new Error('x'), { name: 'AbortError' });
  await expect(measure(first, 'search', () => Promise.reject(timeout))).rejects.toThrow();
  // neue Anfrage, bevor die erste fertig war → die erste gilt als abgebrochen
  const second = newTrace();
  expect(first.aborted).toBe(true);
  expect(first.finished).toBe(true);
  const s = summarize(first);
  expect(s.aborted).toBe(true);
  expect(s.steps.search).toMatchObject({ n: 2, fail: 1, notes: ['timeout'] });
  expect(s.steps['photo-check']).toMatchObject({ n: 1, fail: 1, notes: ['HTTP 429'] });

  noteCutout(120, true);
  noteCutout(80, false);
  markSince(second, 'look1');
  markSince(second, 'all');
  finishTrace(second);
  const s2 = summarize(second);
  expect(s2.steps.cutout).toMatchObject({ n: 2, fail: 1 });
  expect(typeof s2.look1).toBe('number');
  expect(typeof s2.all).toBe('number');
  // beide Anfragen bleiben auf dem Gerät und reisen mit der nächsten Statistik-Sendung mit
  expect(recentTimings().map((t) => t.id)).toEqual([first.id, second.id]);
  expect(takeTimingsForStats().map((t) => t.id)).toEqual([first.id, second.id]);
  expect(takeTimingsForStats()).toEqual([]);
});

it('schreibt KI-Aufrufe, Tokens und geschätzte Kosten je Schritt mit', () => {
  const trace = newTrace();
  addAi(trace, 'plan', [{ model: 'gemini-3.8-flash', in: 4000, out: 600 }]);
  addAi(trace, 'kleidung', [{ model: 'gemini-3-flash-preview', in: 2000, out: 100 }]);
  addAi(trace, 'kleidung', [{ model: 'gemini-3-flash-preview', in: 2000, out: 100 }]);
  trace.looks = 3;
  const { ai, looks } = summarize(trace);
  expect(looks).toBe(3);
  expect(ai?.kleidung).toEqual({ n: 2, in: 4000, out: 200, ct: 0.26 });
  expect(ai?.all).toMatchObject({ n: 3, in: 8000, out: 800 });
  // so kommt es auch im Server-Log an
  expect(cleanTimings([summarize(trace)])[0]).toMatchObject({
    looks: 3,
    ai: { kleidung: { n: 2, in: 4000, out: 200, ct: 0.26 } },
  });
  // Modell ohne hinterlegten Preis: keine erfundene Zahl
  addAi(trace, 'schuhe', [{ model: 'neues-modell', in: 1000, out: 10 }]);
  expect(summarize(trace).ai).toMatchObject({ schuhe: { n: 1, ct: null }, all: { n: 4, ct: null } });
});

it('rechnet mit den Listenpreisen von Google, ab 2027 mit den neuen', () => {
  const call = [{ model: 'gemini-3.8-flash', in: 1_000_000, out: 1_000_000 }];
  expect(centsFor(call, new Date('2026-12-31T12:00:00Z'))).toBeCloseTo(450);
  expect(centsFor(call, new Date('2027-01-01T12:00:00Z'))).toBeCloseTo(900);
});

it('ohne Messung (trace fehlt) läuft alles genau wie vorher', async () => {
  await expect(measure(undefined, 'search', async () => 42)).resolves.toBe(42);
  expect(() => addStep(undefined, 'x', 1, true)).not.toThrow();
});

it('Server-Log übernimmt nur Zahlen, kurze Schritt-Namen und Fehlercodes', () => {
  const clean = cleanTimings([
    {
      id: 'r-abc123def',
      look1: 5200.4,
      all: 9000,
      steps: {
        search: { n: 3, ms: 2400, max: 1200, fail: 1, notes: ['HTTP 429', 'Max Mustermann <max@example.com>'] },
        'Böser Name mit Leerzeichen': { n: 1, ms: 1 },
      },
      email: 'max@example.com',
    },
    { id: 'kein-trace', steps: {} },
    'quatsch',
  ]);
  expect(clean).toEqual([
    {
      id: 'r-abc123def',
      aborted: undefined,
      look1: 5200,
      all: 9000,
      steps: { search: { n: 3, ms: 2400, max: 1200, fail: 1, notes: ['HTTP 429'] } },
    },
  ]);
  expect(JSON.stringify(clean)).not.toMatch(/example\.com|Mustermann/);
});

it('Zeitmessung ändert die Outfits nicht und zählt Nachsuchen getrennt', async () => {
  const shoes: Product = { ...CATALOG.find((p) => p.slot === 'shoes')!, id: 'c3-s', source: 'channel3', gender: 'men' };
  const top: Product = { ...CATALOG.find((p) => p.slot === 'top')!, id: 'c3-t', source: 'channel3', gender: 'men' };
  const bottom: Product = { ...CATALOG.find((p) => p.slot === 'bottom')!, id: 'c3-b', source: 'channel3', gender: 'men' };
  const provider: ProductProvider = {
    id: 'demo',
    search: async (q) => [q.slot === 'shoes' ? shoes : q.slot === 'top' ? top : bottom],
  };
  const request: OutfitRequest = {
    gender: 'men',
    occasion: 'casual',
    styles: [],
    budget: 'mid',
    maxBudget: null,
  } as unknown as OutfitRequest;
  const plan: OutfitPlan = {
    title: 'Test',
    pieces: [
      { slot: 'top', type: top.type, query: 'Herren Hemd', maxPrice: null },
      { slot: 'bottom', type: bottom.type, query: 'Herren Hose', maxPrice: null },
      { slot: 'shoes', type: shoes.type, query: 'Herren Sneaker', maxPrice: null },
    ],
  } as unknown as OutfitPlan;
  const ctx = { request, provider, locale: 'de' as const, generatedBy: 'demo' as const };
  const without = await fulfillPlans([plan], ctx);
  const trace = newTrace();
  const withTrace = await fulfillPlans([plan], { ...ctx, trace });
  expect(withTrace.map((o) => o.items.map((p) => p.id))).toEqual(without.map((o) => o.items.map((p) => p.id)));
  expect(trace.phase).toBe('nachsuche');
  expect(trace.steps.some((s) => s.step === 'assembly')).toBe(true);
  finishTrace(trace);
});
