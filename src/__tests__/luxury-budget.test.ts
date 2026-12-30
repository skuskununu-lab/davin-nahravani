import { BUDGET_STOPS, budgetFineStep } from '@/data/options';
import { parseBudget } from '@/services/ai/intent';
import { buildUserText, finishPlan } from '@/services/ai/claude-stylist.server';
import { bigPiece, budgetFloor, classFloor, fitToBudget, outfitTotal } from '@/services/products/budget';
import { emptyDiag, emptyReason, fulfillPlans, normalizePieces, shapeFound } from '@/services/products/fulfill';
import { priceFloorStep, priceStep, type ProductQuery } from '@/services/products/types';
import { watchAllowed, watchCap, watchFloor, watchHint, withBigPiece } from '@/services/products/watches';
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
    // eigene Marke, sonst gilt es als dasselbe Teil (samePiece.ts), von einem Haus, das so teuer ist (luxuryHouses.ts)
    brand: `Prada Mx${id.replace(/\d/g, (d) => 'abcdefghij'[+d]).replace(/[^a-z]/gi, '')}x`,
    source: 'live',
    tier: 'luxury',
    url: 'https://shop.example/p/' + id,
  }) as unknown as Product;
const req = (over: Parameters<typeof normalizeRequest>[0] = {}) => normalizeRequest({ gender: 'men', ...over });
const piece = (type: GarmentType) => ({ slot: GARMENTS[type].slot, type, query: `Herren ${type}`, maxPrice: null });
/** ein Plan mit erfundenen Produkten: `prices` sagt, was die Suche findet */
async function run(maxBudget: number, types: GarmentType[], prices: (q: ProductQuery) => number[], ownItems: Product[] = []) {
  const asked: ProductQuery[] = [];
  const diag = emptyDiag();
  const provider = {
    id: 'demo' as const,
    search: async (q: ProductQuery) => {
      asked.push(q);
      return prices(q)
        .filter((v) => v >= (q.minPrice ?? 0) && v <= (q.maxPrice ?? Infinity))
        .map((v) => item(`${q.type}-${v}`, q.type!, v));
    },
  };
  const pieces = [...types.map(piece), ...ownItems.map((p) => ({ ...piece(p.type), ownItemId: p.id }))];
  const out = await fulfillPlans([{ pieces }] as never, {
    request: req({ maxBudget }),
    provider: provider as never,
    locale: 'de',
    generatedBy: 'gemini',
    extraShoes: false,
    ownItems,
    diag,
  });
  return { asked, out, diag };
}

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
  test('nah am Budget gilt auch ganz oben (Davin 22.12. abends: 450.000 € → mindestens 380.000 €)', () => {
    expect(budgetFloor(450000)).toBe(382500);
    const items = [item('t', 'sweater', 900), item('w', 'watch', 150000)];
    const pools = { accessory: [items[1], item('w2', 'watch', 390000), item('w3', 'watch', 460000)] };
    const out = fitToBudget(items, pools, { maxBudget: 450000, maxItemPrice: null });
    expect(out.items.map((p) => p.id)).toEqual(['t', 'w2']);
    expect(out.budget).toEqual({ max: 450000, total: 390900, ok: true });
  });
  test('unter 70 % vom Budget wird ein Outfit als zu günstig markiert', () => {
    const items = [item('t', 'sweater', 900), item('b', 'trousers', 700)];
    expect(fitToBudget(items, {}, { maxBudget: 450000, maxItemPrice: null }).budget).toMatchObject({ ok: true, low: true });
    expect(fitToBudget(items, {}, { maxBudget: 2200, maxItemPrice: null }).budget?.low).toBeUndefined();
  });
  test('Teile werden nur so weit teurer getauscht, dass das Budget hält', () => {
    const items = [item('t', 'sweater', 900), item('b', 'trousers', 700), item('s', 'loafers', 800)];
    const pools = { top: [items[0], item('t2', 'sweater', 9000)] };
    expect(fitToBudget(items, pools, { maxBudget: 10000, maxItemPrice: null }).items.map((p) => p.id)).toEqual(['t', 'b', 's']);
    const mid = { top: [items[0], item('t3', 'sweater', 6700)] };
    expect(fitToBudget(items, mid, { maxBudget: 10000, maxItemPrice: null }).items.map((p) => p.id)).toEqual(['t3', 'b', 's']);
  });
  test('eine Uhr wird nie teurer getauscht, nur um das Budget zu füllen', () => {
    const watch = item('w', 'watch', 1500);
    const items = [item('t', 'sweater', 900), watch];
    const out = fitToBudget(items, { accessory: [watch, item('w2', 'watch', 5000)] }, { maxBudget: 9000, maxItemPrice: null });
    expect(out.items).toContain(watch);
  });
  test('KI bekommt für jedes Budget ein Ziel, ganz oben trägt das Accessoire den Rest', () => {
    const text = (maxBudget: number) => buildUserText({ request: req({ maxBudget }) } as never, req({ maxBudget }));
    expect(text(450000)).toContain('Target: each outfit costs between 382500 € and 450000 € in total, never more');
    expect(text(450000)).toContain('Patek Philippe Grand Complications');
    expect(text(450000)).not.toContain('only an upper limit');
    expect(text(3000)).toContain('Target: each outfit costs between 2550 € and 3000 €');
    expect(text(3000)).not.toContain('wristwatch');
    expect(text(12000)).toContain('Watch: garment type');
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
    // über 15.000 € reicht Kleidung allein nicht: die Uhr darf mehr als das halbe Budget kosten (Davin 22.12. abends)
    const big = bigPiece('watch', 500000)!;
    expect(big).toEqual({ min: 356960, aim: 446200, max: 488000 });
    expect(pieces.find((p) => p.type === 'watch')).toMatchObject({ maxPrice: big.max, minPrice: big.min, aimPrice: big.aim });
    expect(bigPiece('watch', 10000)).toBeNull();
    expect(bigPiece('scarf', 500000)).toBeNull();
  });
  test('sehr hohes Budget ohne Uhr: Schmuck, und wer kein Accessoire will, bekommt keins', () => {
    const hint = watchHint(req({ maxBudget: 450000 }), 'aber keine Uhr');
    expect(hint).toContain('fine jewellery');
    expect(hint).not.toContain('wristwatch');
    expect(watchHint(req({ maxBudget: 450000, slots: ['top', 'bottom', 'shoes'] }))).toBe('');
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
  test('findet sich bis 15.000 € keine passende Uhr, bleibt das Outfit ohne Uhr – ohne zweite Suche', async () => {
    const { asked, out } = await run(10000, ['sweater', 'trousers', 'loafers', 'watch'], (q) =>
      q.type === 'watch' ? [] : [2600],
    );
    expect(asked.filter((q) => q.type === 'watch')).toHaveLength(1);
    expect(out[0].items.map((p) => p.type).sort()).toEqual(['loafers', 'sweater', 'trousers']);
  });
});

describe('möglichst nah am Budget (Davin 22.12. abends)', () => {
  test.each([
    [450, [40, 90, 150, 260]],
    [3000, [150, 500, 900, 1600]],
    [450000, [1500, 3000, 9000, 260000, 330000, 390000, 430000]],
  ])('%i €: nie darüber, höchstens 30 %% darunter', async (maxBudget, prices) => {
    const types: GarmentType[] = ['coat', 'sweater', 'trousers', 'loafers', ...(maxBudget > 15000 ? (['watch'] as const) : [])];
    const { out } = await run(maxBudget, types, (q) => prices.filter((v) => q.type === 'watch' || v < 20000));
    expect(out[0].budget!.total).toBeLessThanOrEqual(maxBudget);
    expect(out[0].budget!.total).toBeGreaterThanOrEqual(maxBudget * 0.7);
  });

  test('für 400.000 € kommt nie ein Outfit für 10.000 € heraus, sondern eine klare Meldung', async () => {
    const clothes: GarmentType[] = ['sweater', 'trousers', 'loafers'];
    const none = await run(400000, [...clothes, 'watch'], (q) => (q.type === 'watch' ? [9000] : [3000]));
    expect(none.out).toEqual([]);
    expect(none.diag.tooCheap).toBe(9000);
    expect(emptyReason(none.diag)).toBe('tooCheap');
    // auch ein Plan ganz ohne Uhr oder Schmuck wird nicht gezeigt
    expect((await run(400000, clothes, () => [3000])).out).toEqual([]);
    const found = await run(400000, [...clothes, 'watch'], (q) => (q.type === 'watch' ? [9000, 350000] : [3000]));
    expect(found.out[0].budget!.total).toBe(359000);
    // kleine Budgets genauso
    expect((await run(3000, clothes, () => [100])).out).toEqual([]);
  });

  // Prüfung auf dem Mac, 24.12.: ohne Uhr im Plan kamen ab 16.000 € weniger Outfits, bei 50.000 € keins
  // (Davin 25.12.: „15.000 bis 30.000 €, auch ohne Schmuck“)
  test.each([16000, 20000, 30000])('%i € ganz ohne Accessoire: der Mantel trägt, was Hose und Schuhe nicht kosten', async (maxBudget) => {
    const clothes: GarmentType[] = ['coat', 'sweater', 'trousers', 'loafers'];
    // Preise wie bei echten Luxus-Teilen (25.12.): Hosen und Schuhe enden bei etwa 3.000 €, Oberteile bei 6.000 €
    const real: Partial<Record<GarmentType, number[]>> = {
      coat: [900, 1700, 2900, 4400, 6100, 7900, 9800, 12500, 15500, 19500, 27000],
      sweater: [900, 1300, 2300, 3600, 5200],
      trousers: [700, 1100, 1700, 2100, 2600],
      loafers: [800, 1100, 1700, 2300, 2900],
    };
    const { out, asked } = await run(maxBudget, clothes, (q) => real[q.type!]!);
    expect(out).toHaveLength(1);
    expect(outfitTotal(out[0].items)).toBeLessThanOrEqual(maxBudget);
    expect(outfitTotal(out[0].items)).toBeGreaterThanOrEqual(maxBudget * 0.7);
    // alle vier Teile beim ersten Mal gefunden. Nur für den Mantel läuft gleichzeitig eine zweite Suche ab dem halben
    // Mindestpreis mit (Davin 28.12.), denn so teure Mäntel gibt es manchmal kaum
    const coats = asked.filter((q) => q.slot === 'outer').map((q) => q.minPrice!);
    expect(asked).toHaveLength(5);
    expect(Math.min(...coats)).toBe(Math.max(...coats) / 2);
    // die Mindestpreise reichen zusammen für 70 % vom Budget, und keiner liegt unter der Preisklasse
    const lowest = asked.reduce((sum, q) => sum + q.minPrice!, 0) - Math.min(...coats);
    expect(lowest).toBeGreaterThanOrEqual(maxBudget * 0.7);
    asked.forEach((q) => expect(q.minPrice!).toBeGreaterThanOrEqual(classFloor(q.slot, { maxBudget, maxItemPrice: null })!));
  });

  describe('die KI hat bei einem sehr hohen Budget Uhr und Schmuck vergessen', () => {
    const plan = (...types: GarmentType[]) => ({ title: 'Look', description: '', pieces: types.map(piece) });
    const bare = [plan('coat', 'sweater', 'trousers', 'loafers'), plan('sweater', 'trousers', 'boots', 'scarf')];
    const accessories = (list: ReturnType<typeof withBigPiece>) =>
      list.map((p) => p.pieces.filter((x) => x.slot === 'accessory').map((x) => x.type));
    const of = (over: Parameters<typeof req>[0], said = '', plans = bare) => accessories(withBigPiece(plans, req(over), said));

    test('die App plant das eine Accessoire selbst, der Rest des Plans bleibt', () => {
      expect(of({ maxBudget: 50000 })).toEqual([['watch'], ['watch']]);
      const [first] = withBigPiece(bare, req({ maxBudget: 50000 }), '');
      expect(first.pieces.slice(0, 4)).toEqual(bare[0].pieces);
    });
    test('nie gegen einen Wunsch', () => {
      const avoid = (...avoidTypes: GarmentType[]) => ({
        maxBudget: 50000,
        preferences: { notes: '', likeColors: [], avoidColors: [], likeTypes: [], avoidTypes, likeBrands: [] },
      });
      expect(of(avoid('watch'))).toEqual([['jewelry'], ['jewelry']]);
      expect(of(avoid('watch', 'jewelry'))).toEqual([['bag'], ['bag']]);
      expect(of(avoid('watch', 'jewelry', 'bag'))).toEqual([[], ['scarf']]);
      expect(of({ maxBudget: 50000 }, 'Edel fürs Theater, aber keine Uhr')).toEqual([['jewelry'], ['jewelry']]);
      expect(of({ maxBudget: 50000 }, 'keine Uhr, kein Schmuck')).toEqual([['bag'], ['bag']]);
      expect(of({ maxBudget: 50000, slots: ['top', 'bottom', 'shoes'] })).toEqual([[], ['scarf']]);
    });
    // Prüfung auf dem Mac, 24.12.: ein gewünschter Schal oder Gürtel wurde zur Uhr
    test.each([
      'mit Schal',
      'Dazu bitte einen Kaschmirschal',
      'Ich will unbedingt einen Gürtel dazu',
      'mit Sonnenbrille',
      'with a silk scarf please',
      'keine Uhr, lieber einen Schal',
      'mit Perlenkette',
      'eine schöne Handtasche dazu',
    ])('ein gewünschtes Accessoire bleibt: „%s“', (said) => {
      expect(withBigPiece(bare, req({ maxBudget: 50000 }), said)).toBe(bare);
    });
    test.each([
      'Bitte ohne Accessoires',
      'no accessories please',
      'Accessoires bitte nicht',
      'Accessoires brauche ich nicht',
      'ohne irgendwelche teuren Accessoires',
      'Accessoires kannst du weglassen',
      'nur Kleidung, nichts anderes',
      'Nur Hemd, Hose und Schuhe',
      'just clothes, nothing else',
      'ohne Uhr und Schmuck',
      'weder Uhr noch Schmuck noch Tasche',
    ])('eine Absage gilt: „%s“', (said) => {
      expect(withBigPiece(bare, req({ maxBudget: 50000 }), said)).toBe(bare);
    });
    test.each(['Edel fürs Theater um 20 Uhr', 'Mach es etwas eleganter', 'kein Schal bitte', 'nur dunkle Farben'])(
      'sonst kommt die Uhr: „%s“',
      (said) => expect(of({ maxBudget: 50000 }, said)).toEqual([['watch'], ['watch']]),
    );
    test('plant die KI nur in einem Outfit eine Uhr, behalten die anderen den gewünschten Schal', async () => {
      const mixed = [plan('coat', 'sweater', 'trousers', 'loafers', 'watch'), plan('sweater', 'trousers', 'boots', 'scarf')];
      const searched = async (said: string) => {
        const asked: string[] = [];
        const search = async (q: ProductQuery) => {
          asked.push(q.type!);
          return [];
        };
        await fulfillPlans(withBigPiece(mixed, req({ maxBudget: 50000 }), said), {
          request: req({ maxBudget: 50000 }),
          provider: { id: 'demo', search } as never,
          locale: 'de',
          generatedBy: 'gemini',
          extraShoes: false,
        });
        return [...new Set(asked)].filter((type) => GARMENTS[type as GarmentType].slot === 'accessory');
      };
      expect(await searched('mit Schal')).toEqual(['watch', 'scarf']);
      // ohne Wunsch wie bisher: die Uhr gilt für alle Outfits
      expect(await searched('')).toEqual(['watch']);
    });
    test('hat die KI eins geplant oder reicht Kleidung für das Budget, bleibt alles wie geplant', () => {
      const planned = [plan('sweater', 'trousers', 'loafers', 'jewelry'), bare[0]];
      expect(withBigPiece(planned, req({ maxBudget: 50000 }), '')).toEqual(planned);
      expect(withBigPiece(bare, req({ maxBudget: 15000 }), '')).toBe(bare);
      expect(withBigPiece(bare, req({}), '')).toBe(bare);
    });
    test('auch was früher im Chat, in den Notizen oder in den Stil-Worten steht, gilt', async () => {
      const out = { reply: '', suggestions: [], outfits: bare } as never;
      const provider = { id: 'channel3', defer: true } as never;
      const types = async (
        history: { role: 'user' | 'assistant'; text: string }[],
        over: Parameters<typeof normalizeRequest>[0] = {},
      ) => {
        const request = req({ maxBudget: 50000, ...over });
        const res = await finishPlan(
          out,
          { locale: 'de', request, message: 'Etwas wärmer', history } as never,
          request,
          provider,
          'gemini',
        );
        return accessories(res.deferred!.plans);
      };
      expect(await types([])).toEqual([['watch'], ['watch']]);
      expect(await types([{ role: 'user', text: 'Bitte keine Uhr.' }])).toEqual([['jewelry'], ['jewelry']]);
      // im Chat verlangt: dann in jedem Outfit (Davin 25.12.)
      expect(await types([{ role: 'user', text: 'Mit Schal bitte.' }])).toEqual([['scarf'], ['scarf']]);
      const notes = (text: string) => ({
        preferences: { notes: text, likeColors: [], avoidColors: [], likeTypes: [], avoidTypes: [], likeBrands: [] },
      });
      expect(await types([], notes('Ich trage immer einen Gürtel'))).toEqual([[], ['scarf']]);
      expect(await types([], notes('Accessoires brauche ich nicht'))).toEqual([[], ['scarf']]);
      expect(await types([], { styleText: 'Paris im Herbst, mit Seidenschal' })).toEqual([[], ['scarf']]);
      // was die KI selbst geschrieben hat, ist kein Wunsch
      expect(await types([{ role: 'assistant', text: 'Hier ohne Uhr, dafür mit Schal.' }])).toEqual([['watch'], ['watch']]);
    });
  });

  test('eigene Teile kosten nichts: das Outfit bleibt, auch wenn es weit unter dem Budget liegt', async () => {
    const coat = { ...item('own', 'coat', 0), source: 'own' } as Product;
    expect((await run(3000, ['sweater', 'trousers', 'loafers'], () => [400], [coat])).out).toHaveLength(1);
  });

  test('Uhr oder Schmuck kosten keine zusätzlichen Suchen und Foto-Prüfungen', async () => {
    // höchste Preise je Bereich wie bei echten Funden; Foto-Prüfung: 40 % der Schuhe, 65 % der übrigen Teile bestehen
    const top: Record<string, number> = { outer: 20500, top: 5000, bottom: 3000, shoes: 3200, accessory: 420000 };
    // 60 Runden schwanken je nach Zufall um 2 bis 5 %, erst mit 240 ist der Vergleich zuverlässig
    const ROUNDS = 240;
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const colors = ['#222222', '#1f2a44', '#e8e0d0', '#7a5a3a', '#8a8a8a', '#ffffff'];
    const count = async (maxBudget: number, extra: GarmentType[]) => {
      const calls = { searches: 0, photos: 0, packs: 0, outfits: 0 };
      let id = 0;
      const provider = {
        id: 'channel3' as const,
        search: async (q: ProductQuery) => {
          calls.searches++;
          const low = Math.max(15, (q.minPrice && priceFloorStep(q.minPrice)) || 0);
          const high = Math.min(top[q.slot], (q.maxPrice && priceStep(q.maxPrice)) || Infinity);
          if (low >= high) return [];
          return Array.from({ length: 30 }, () => ({
            ...item(`${q.type}-${id++}`, q.type!, Math.round(low * (high / low) ** random())),
            colorHex: colors[Math.floor(random() * colors.length)],
            imageUrl: `https://shop.example/${id}.jpg`,
          })).filter((p) => p.price <= (q.maxPrice ?? Infinity));
        },
        pickPhotos: async (list: Product[]) => {
          const shoes = list.filter((p) => p.slot === 'shoes').length;
          calls.photos += list.length;
          calls.packs += Math.ceil(shoes / 4) + Math.ceil((list.length - shoes) / 4);
          return new Map(list.map((p) => [p.id, random() < (p.slot === 'shoes' ? 0.4 : 0.65) ? p.imageUrl! : null]));
        },
      };
      for (let n = 0; n < ROUNDS; n++) {
        const plans = [0, 1, 2].map((look) => ({
          title: `Look ${look}`,
          description: '',
          pieces: (['coat', 'sweater', 'trousers', look % 2 ? 'loafers' : 'boots', ...extra] as GarmentType[]).map((type) => ({
            ...piece(type),
            query: `Herren ${type} ${look}`,
          })),
        }));
        const out = await fulfillPlans(plans, {
          request: req({ maxBudget }),
          provider: provider as never,
          locale: 'de',
          generatedBy: 'gemini',
          // wie in der App: fertige Outfits werden sofort gezeigt
          onOutfit: () => undefined,
        });
        out.forEach((o) => expect(o.budget!.total).toBeGreaterThanOrEqual(maxBudget * 0.7));
        calls.outfits += out.length;
      }
      return calls;
    };
    const normal = await count(10000, []);
    const luxury = await count(400000, ['watch']);
    expect(luxury.searches).toBeLessThanOrEqual(normal.searches);
    expect(luxury.photos).toBeLessThanOrEqual(normal.photos * 1.03);
    // ein fertiges Outfit wartet nicht auf die anderen, deshalb sind die Pakete kleiner (paare-1: 9 % mehr, jetzt auch)
    expect(luxury.packs).toBeLessThanOrEqual(normal.packs * 1.1);
    expect(luxury.outfits).toBeGreaterThanOrEqual(3 * ROUNDS * 0.97);
  }, 60000);
});
