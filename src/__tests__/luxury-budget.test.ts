import { BUDGET_STOPS, budgetFineStep } from '@/data/options';
import { parseBudget } from '@/services/ai/intent';
import { buildUserText } from '@/services/ai/claude-stylist.server';
import { budgetFloor, fitToBudget } from '@/services/products/budget';
import { fulfillPlans, normalizePieces, shapeFound } from '@/services/products/fulfill';
import type { ProductQuery } from '@/services/products/types';
import { watchAllowed, watchCap, watchFloor, watchHint } from '@/services/products/watches';
import { GARMENTS } from '@/data/garments';
import { normalizeRequest, type GarmentType, type Product } from '@/services/types';

const item = (id: string, type: GarmentType, price: number, name = id): Product =>
  ({
    id,
    type,
    slot: GARMENTS[type].slot,
    price,
    gender: 'men',
    name: { de: name, en: name },
    colorName: { de: 'Schwarz', en: 'Black' },
    colorHex: '#222222',
    fabrics: [],
    styles: [],
    occasions: [],
    brand: 'X',
    source: 'live',
    tier: 'luxury',
    url: 'https://shop.example/p/' + id,
  }) as unknown as Product;
const req = (over: Parameters<typeof normalizeRequest>[0] = {}) => normalizeRequest({ gender: 'men', ...over });

describe('Budget bis 500.000 €', () => {
  test('Regler geht bis 500.000 €, dann kein Limit', () => {
    const nums = BUDGET_STOPS.filter((s): s is number => s !== null);
    expect(nums[nums.length - 1]).toBe(500000);
    expect(BUDGET_STOPS[BUDGET_STOPS.length - 1]).toBeNull();
    expect(nums).toEqual([...nums].sort((a, b) => a - b));
    expect(new Set(nums).size).toBe(nums.length);
  });
  test('−/+ macht bis 10.000 € genau 1 €, darüber größere Schritte', () => {
    expect(budgetFineStep(300, 1)).toBe(1);
    expect(budgetFineStep(10000, -1)).toBe(1);
    expect(budgetFineStep(10000, 1)).toBe(100);
    expect(budgetFineStep(200000, 1)).toBe(5000);
    expect(budgetFineStep(null, -1)).toBe(5000);
  });
  test('Chat versteht große Beträge', () => {
    const amount = (s: string) => {
      const b = parseBudget(s);
      return b?.kind === 'amount' ? b.amount : null;
    };
    expect(amount('Budget 500.000 €')).toBe(500000);
    expect(amount('max 50k')).toBe(50000);
    expect(amount('50 Tsd. €')).toBe(50000);
    expect(amount('bis zu 20 tausend Euro')).toBe(20000);
    expect(amount('1,5k €')).toBe(1500);
    expect(amount('max 300')).toBe(300);
    expect(amount('unter 300 €')).toBe(300);
    expect(amount('höchstens 100 kg')).toBe(null);
  });
  test('Untergrenze wächst über 10.000 € nicht weiter', () => {
    expect(budgetFloor(10000)).toBe(8000);
    expect(budgetFloor(500000)).toBe(8000);
  });
  test('über 10.000 € wird nichts teurer getauscht, nur um das Budget zu füllen', () => {
    const items = [item('t', 'sweater', 900), item('b', 'trousers', 700), item('s', 'loafers', 800)];
    const pools = { top: [items[0], item('t2', 'sweater', 9000)] };
    expect(fitToBudget(items, pools, { maxBudget: 500000, maxItemPrice: null }).items.map((p) => p.id)).toEqual(['t', 'b', 's']);
    // bis 10.000 € bleibt es wie bisher: Budget als Ziel, aber nie darüber
    expect(fitToBudget(items, pools, { maxBudget: 10000, maxItemPrice: null }).items.map((p) => p.id)).toEqual([
      't',
      'b',
      's',
    ]);
    const mid = { top: [items[0], item('t3', 'sweater', 6700)] };
    expect(fitToBudget(items, mid, { maxBudget: 10000, maxItemPrice: null }).items.map((p) => p.id)).toEqual(['t3', 'b', 's']);
  });
  test('eine Uhr wird nie teurer getauscht, nur um das Budget zu füllen', () => {
    const watch = item('w', 'watch', 1500);
    const items = [item('t', 'sweater', 900), watch];
    const out = fitToBudget(items, { accessory: [watch, item('w2', 'watch', 5000)] }, { maxBudget: 9000, maxItemPrice: null });
    expect(out.items).toContain(watch);
  });
  test('KI bekommt über 10.000 € kein Ziel, sondern eine Obergrenze', () => {
    const text = (maxBudget: number) => buildUserText({ request: req({ maxBudget }) } as never, req({ maxBudget }));
    expect(text(500000)).toContain('only an upper limit');
    expect(text(500000)).not.toContain('Target: each outfit');
    expect(text(3000)).toContain('Target: each outfit costs between 2400 € and 3000 €');
    expect(text(3000)).not.toContain('Watch:');
    expect(text(500000)).toContain('Watch:');
  });
});

describe('Uhren', () => {
  test('nur im Luxus-Bereich oder auf Wunsch, nie gegen den Willen', () => {
    expect(watchAllowed(req({ maxBudget: 300 }))).toBe(false);
    expect(watchAllowed(req({ maxBudget: 5000 }))).toBe(true);
    expect(watchAllowed(req({ maxBudget: null }))).toBe(false);
    expect(watchAllowed(req({ maxBudget: null, budget: 'luxury' }))).toBe(true);
    expect(watchAllowed(req({ maxBudget: 400 }), 'mit einer passenden Uhr bitte')).toBe(true);
    expect(watchAllowed(req({ maxBudget: 400 }), 'Dinner um 20 Uhr')).toBe(false);
    expect(watchAllowed(req({ maxBudget: 50000 }), 'aber keine Uhr')).toBe(false);
    expect(watchAllowed(req({ maxBudget: 50000, slots: ['top', 'bottom', 'shoes'] }))).toBe(false);
    const prefs = { notes: '', likeColors: [], avoidColors: [], likeTypes: [], avoidTypes: ['watch' as const], likeBrands: [] };
    expect(watchAllowed(req({ maxBudget: 50000, preferences: prefs }))).toBe(false);
  });
  test('Preisrahmen: höchstens das halbe Budget, Mindestpreis wächst nicht endlos', () => {
    expect(watchCap({ maxBudget: 10000 })).toBe(5000);
    expect(watchFloor({ maxBudget: 10000, budget: null })).toBe(1000);
    expect(watchFloor({ maxBudget: 500000, budget: null })).toBe(5000);
    expect(watchFloor({ maxBudget: 400, budget: null })).toBeNull();
    expect(watchHint(req({ maxBudget: 300 }))).toBe('');
    const pieces = normalizePieces(
      {
        pieces: [
          { slot: 'accessory', type: 'watch', query: 'Herren Armbanduhr', maxPrice: null },
          { slot: 'top', type: 'sweater', query: 'Herren Pullover', maxPrice: null },
        ],
      } as never,
      { request: req({ maxBudget: 500000 }) } as never,
    );
    expect(pieces.find((p) => p.type === 'watch')).toMatchObject({ maxPrice: 250000, minPrice: 5000 });
  });
  test('Zubehör, Smartwatches und Nachbauten sind keine Uhr', () => {
    const list = [
      'Uhrenarmband Leder',
      'Uhrenbox für 6 Uhren',
      'Apple Watch Ultra',
      'Submariner Homage',
      'Wanduhr Holz',
      'Tank Must Armbanduhr',
      'Armbanduhr mit Lederarmband',
    ];
    const kept = shapeFound(
      list.map((n, i) => item(String(i), 'watch', 3000, n)),
      'accessory',
      'watch',
      req(),
      null,
    );
    expect(kept.map((p) => p.name.de)).toEqual(['Tank Must Armbanduhr', 'Armbanduhr mit Lederarmband']);
  });
  test('findet sich keine passende Uhr, bleibt das Outfit ohne Uhr – ohne zweite Suche', async () => {
    const asked: ProductQuery[] = [];
    const provider = {
      id: 'demo' as const,
      search: async (q: ProductQuery) => {
        asked.push(q);
        return q.type === 'watch' ? [] : [item(q.type!, q.type!, 900)];
      },
    };
    const piece = (type: GarmentType) => ({ slot: GARMENTS[type].slot, type, query: `Herren ${type}`, maxPrice: null });
    const out = await fulfillPlans([{ pieces: (['sweater', 'trousers', 'loafers', 'watch'] as const).map(piece) }] as never, {
      request: req({ maxBudget: 50000 }),
      provider: provider as never,
      locale: 'de',
      generatedBy: 'gemini',
      extraShoes: false,
    });
    expect(asked.filter((q) => q.type === 'watch')).toHaveLength(1);
    expect(out[0].items.map((p) => p.type).sort()).toEqual(['loafers', 'sweater', 'trousers']);
  });
});
