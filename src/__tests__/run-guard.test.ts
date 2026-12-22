/** Phase 3 (Davin 22.12.): nie zwei bezahlte Runden, kein altes Ergebnis, kein verlorener Tausch */
import { createRunGuard } from '@/state/runGuard';
import { keepEdits, withRaisedBudget } from '@/state/looks';
import type { Outfit } from '@/services/types';

const look = (id: string, items: string[], extra: Partial<Outfit> = {}) =>
  ({ id, items: items.map((i) => ({ id: i })), request: { maxBudget: 100 }, ...extra }) as unknown as Outfit;

test('Doppeltipp startet nur eine Anfrage', () => {
  const busy: boolean[] = [];
  const runs = createRunGuard((b) => busy.push(b));
  const first = runs.begin();
  expect(first).toBeGreaterThan(0);
  expect(runs.begin()).toBe(0);
  runs.end(first);
  expect(busy).toEqual([true, false]);
  expect(runs.begin()).toBeGreaterThan(first);
});

test('verworfene Anfrage zählt nicht mehr und beendet die neue nicht', () => {
  let busy = false;
  const runs = createRunGuard((b) => (busy = b));
  const old = runs.begin();
  runs.drop();
  expect(busy).toBe(false);
  expect(runs.isCurrent(old)).toBe(false);
  const next = runs.begin();
  runs.end(old);
  expect(busy).toBe(true);
  expect(runs.isCurrent(next)).toBe(true);
  expect(runs.isCurrent(0)).toBe(false);
});

test('getauschtes Teil in Look 1 bleibt, wenn Look 2 und 3 dazukommen', () => {
  const first = [look('a', ['hemd', 'hose'])];
  const done = [look('a', ['hemd', 'hose'], { title: 'neu' }), look('b', ['x'])];
  expect(keepEdits([look('a', ['pulli', 'hose'])], first, done)[0].items[0].id).toBe('pulli');
  // nichts getauscht → fertiger Stand (mit allen Tausch-Listen)
  expect(keepEdits(first, first, done)[0].title).toBe('neu');
  // ganz andere Outfits auf dem Schirm (Outfit des Tages) → fertiger Stand
  expect(keepEdits([look('z', ['q'])], first, done)).toEqual(done);
});

test('Budget +10 %: schon gefundene Outfits bekommen den neuen Höchstbetrag', () => {
  const [o] = withRaisedBudget([look('a', ['x'], { budget: { max: 100, total: 108, ok: false } })], 110);
  expect(o.request.maxBudget).toBe(110);
  expect(o.budget).toEqual({ max: 110, total: 108, ok: true });
});
