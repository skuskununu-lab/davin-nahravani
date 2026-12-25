/**
 * Auftrag „Outfit-Suche optimieren“ (Davin 21.12. abends): No-Go-Farben hart, Stoffe verbindlich,
 * Budget nie überschreiten (Frage „+10 %?“). Alles mit Ersatz-Daten, ohne echte Suche und ohne KI-Kosten.
 */
import { fulfillPlans, shoeKinds } from '@/services/products/fulfill';
import { budgetFloor, classFloor, fitToBudget, raisedBudget, slotFloor, withinRaised } from '@/services/products/budget';
import { channel3Provider, fabricsFrom, toProduct, usableImage, type C3Product } from '@/services/products/channel3.server';
import { resetSubrequests } from '@/services/subrequests.server';
import { ProductSourceError, type ProductProvider, type ProductQuery } from '@/services/products/types';
import { breaksFabric, byFabric, byPlannedColor, colorsInText, hitsNoGoColor } from '@/services/products/userRules';
import { defaultRequest, emptyPreferences, type Outfit, type Product } from '@/services/types';

/** jedes Test-Teil hat eine eigene Marke, sonst gilt es als dasselbe Teil (samePiece.ts) */
const ownBrand = (id: string) => `Mx${id.replace(/\d/g, (d) => 'abcdefghij'[+d]).replace(/[^a-z]/gi, '')}x`;

function c3(id: string, patch: Partial<C3Product> = {}, price = 50): C3Product {
  return {
    id,
    title: `Herren Teil ${id}`,
    brands: [{ name: ownBrand(id) }],
    images: [{ url: `https://img.example/${id}.jpg`, is_main_image: true, shot_type: 'hero' }],
    gender: 'male',
    materials: [],
    colors: [{ hex: '#C39A6B', percentage: 0.9 }],
    offers: [
      { url: `https://shop.example/${id}`, domain: 'shop.example', price: { price, currency: 'EUR' }, availability: 'InStock' },
    ],
    ...patch,
  };
}
const q = (slot: ProductQuery['slot'], type: ProductQuery['type']): ProductQuery => ({ gender: 'men', slot, type });
const prod = (id: string, patch: Partial<C3Product> = {}, price = 50, slot: ProductQuery['slot'] = 'top') =>
  toProduct(c3(id, patch, price), q(slot, slot === 'bottom' ? 'trousers' : slot === 'shoes' ? 'sneakers' : 'sweater'))!;

describe('No-Go-Farben', () => {
  it('Foto-Farben: auch eine deutlich sichtbare zweite Farbe ist raus, ein kleines Logo nicht', () => {
    const multi = prod('a', {
      colors: [
        { hex: '#F7F5F0', percentage: 0.7 },
        { hex: '#1F1E22', percentage: 0.25 },
      ],
    });
    const logo = prod('b', {
      colors: [
        { hex: '#F7F5F0', percentage: 0.95 },
        { hex: '#1F1E22', percentage: 0.04 },
      ],
    });
    expect(hitsNoGoColor(multi, ['black'])).toBe(true);
    expect(hitsNoGoColor(logo, ['black'])).toBe(false);
  });

  it('Titel: Farbwörter (auch gebeugt) zählen, „mit schwarzem Logo“ nicht', () => {
    expect(hitsNoGoColor(prod('c', { title: 'Herren Sneaker weiß/schwarze Sohle' }, 50, 'shoes'), ['black'])).toBe(true);
    expect(hitsNoGoColor(prod('d', { title: 'Herren Hoodie dunkelblau' }), ['navy'])).toBe(true);
    expect(hitsNoGoColor(prod('e', { title: 'Herren T-Shirt weiß mit schwarzem Logo' }), ['black'])).toBe(false);
    expect(hitsNoGoColor(prod('f', { title: 'Herren Hose dunkelgrau' }, 50, 'bottom'), ['grey'])).toBe(false);
  });

  it('eigene Teile aus dem Schrank sind ausgenommen', () => {
    const own: Product = { ...prod('g', { title: 'Meine schwarze Jacke' }), source: 'own' };
    expect(hitsNoGoColor(own, ['black'])).toBe(false);
  });

  it('kein Outfit mit No-Go-Farbe – lieber weniger Outfits als ein falsches Teil', async () => {
    const hexes: Record<string, string[]> = { top: ['#1F1E22', '#EAE0CC'], bottom: ['#1F1E22'], shoes: ['#6E4B36'] };
    const provider: ProductProvider = {
      id: 'channel3',
      async search(query) {
        return hexes[query.slot].map((hex, i) =>
          toProduct(c3(`${query.slot}-${i}`, { colors: [{ hex, percentage: 0.9 }] }), query)!,
        );
      },
      async pickPhotos(products) {
        return new Map(products.map((p) => [p.id, p.imageUrl ?? null]));
      },
    };
    const plans = [
      {
        title: 'Look',
        description: '',
        pieces: [
          { slot: 'top' as const, type: 'sweater' as const, query: 'Herren Pulli', maxPrice: null },
          { slot: 'bottom' as const, type: 'trousers' as const, query: 'Herren Hose', maxPrice: null },
          { slot: 'shoes' as const, type: 'sneakers' as const, query: 'Herren Sneaker', maxPrice: null },
        ],
      },
    ];
    const base = { ...defaultRequest(), gender: 'men' as const };
    const free = await fulfillPlans(plans, { request: base, provider, locale: 'de', generatedBy: 'demo', extraShoes: false });
    expect(free).toHaveLength(1);
    const avoid = { ...base, preferences: { ...emptyPreferences(), avoidColors: ['black'] } };
    const strict = await fulfillPlans(plans, { request: avoid, provider, locale: 'de', generatedBy: 'demo', extraShoes: false });
    // es gibt nur eine schwarze Hose → kein ganzes Outfit
    expect(strict).toHaveLength(0);
  });
});

describe('Stoffe verbindlich', () => {
  it('Kleidung mit anderem bekanntem Stoff fliegt raus, unbekannter Stoff bleibt (hinten)', () => {
    const wool = prod('w', { materials: ['100% Merinowolle'] });
    const poly = prod('p', { materials: ['100% Polyester'] });
    const unknown = prod('u', { materials: [], title: 'Herren Pullover' });
    expect(breaksFabric(poly, ['wool'])).toBe(true);
    expect(breaksFabric(wool, ['wool'])).toBe(false);
    expect(breaksFabric(unknown, ['wool'])).toBe(false);
    expect(byFabric([unknown, wool], ['wool']).map((p) => p.id)).toEqual([wool.id, unknown.id]);
  });

  it('Kaschmir zählt bei „Wolle“, Jeans zählen bei „Denim“, Schuhe sind frei', () => {
    expect(breaksFabric(prod('k', { materials: ['Kaschmir'] }), ['wool'])).toBe(false);
    const jeans = { ...prod('j', { materials: ['98% Baumwolle'] }, 50, 'bottom'), type: 'jeans' as const };
    expect(breaksFabric(jeans, ['denim'])).toBe(false);
    expect(breaksFabric(prod('s', { materials: ['Leder'] }, 50, 'shoes'), ['wool'])).toBe(false);
  });
});

describe('Budget nie überschreiten', () => {
  it('+10 % höchstens, abgerundet', () => {
    expect(raisedBudget(150)).toBe(165);
    expect(raisedBudget(99)).toBe(108);
  });

  it('über dem Budget: nie anzeigen, aber für die Frage merken (nur bis +10 %)', async () => {
    const provider: ProductProvider = {
      id: 'channel3',
      async search(query) {
        return [toProduct(c3(`${query.slot}-x`, {}, 60), query)!];
      },
      async pickPhotos(products) {
        return new Map(products.map((p) => [p.id, p.imageUrl ?? null]));
      },
    };
    const plans = [
      {
        title: 'Look',
        description: '',
        pieces: [
          { slot: 'top' as const, type: 'sweater' as const, query: 'Herren Pulli', maxPrice: null },
          { slot: 'bottom' as const, type: 'trousers' as const, query: 'Herren Hose', maxPrice: null },
          { slot: 'shoes' as const, type: 'sneakers' as const, query: 'Herren Sneaker', maxPrice: null },
        ],
      },
    ];
    const overBudget: Outfit[] = [];
    // 3 × 60 € = 180 €, Budget 170 € → zu teuer, aber mit +10 % (187 €) passend
    const request = { ...defaultRequest(), gender: 'men' as const, maxBudget: 170 };
    const outfits = await fulfillPlans(plans, {
      request,
      provider,
      locale: 'de',
      generatedBy: 'demo',
      extraShoes: false,
      overBudget,
    });
    expect(outfits).toHaveLength(0);
    expect(overBudget).toHaveLength(1);
    expect(withinRaised(overBudget, 170)).toHaveLength(1);
    // bei 150 € wären es 165 € → 180 € passt auch mit +10 % nicht
    expect(withinRaised(overBudget, 150)).toHaveLength(0);
  });
});

describe('Technische Bild-Vorprüfung (kostenlos)', () => {
  it('lässt nur lesbare, nicht winzige https-Bilder durch', () => {
    expect(usableImage('https://cdn.trychannel3.com/a.webp')).toBe(true);
    expect(usableImage('https://cdn.example/a_800x800.jpg')).toBe(true);
    expect(usableImage('https://cdn.example/a.gif')).toBe(false);
    expect(usableImage('https://cdn.example/a.svg?x=1')).toBe(false);
    expect(usableImage('http://cdn.example/a.jpg')).toBe(false);
    expect(usableImage('https://cdn.example/a_50x50.jpg')).toBe(false);
    expect(usableImage('https://cdn.example/a.jpg?w=80')).toBe(false);
    expect(usableImage(null)).toBe(false);
  });
});

describe('Zusätzliche Schuh-Suchen passend zum Anlass', () => {
  it('Büro/Hochzeit/Bewerbung: Loafer zuerst, sonst Sneaker zuerst', () => {
    expect(shoeKinds({ gender: 'men', occasion: 'office' })[0][0]).toBe('loafers');
    expect(shoeKinds({ gender: 'men', occasion: null })[0][0]).toBe('sneakers');
    expect(
      shoeKinds({ gender: 'women', occasion: 'wedding' })
        .slice(0, 2)
        .map(([t]) => t),
    ).toEqual(['loafers', 'heels']);
  });
});

describe('Gemeinsamer Such-Speicher (Upstash, 3 h)', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
  });

  it('gleiche Suche auf einem anderen Server: kein zweiter Channel3-Abruf', async () => {
    process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test';
    process.env.UPSTASH_REDIS_REST_TOKEN = 't';
    const store = new Map<string, string>();
    const ttls: string[] = [];
    global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      if (url.endsWith('/pipeline')) {
        (body as string[][]).forEach(([, k, v, , ttl]) => {
          store.set(k, v);
          ttls.push(ttl);
        });
        return new Response('[]');
      }
      return new Response(JSON.stringify({ result: store.get(body[1]) ?? null }));
    }) as unknown as typeof fetch;
    const c3fetch = jest.fn(async () => new Response(JSON.stringify({ products: [c3('s1')] })));
    const query = { gender: 'men' as const, slot: 'top' as const, type: 'sweater' as const, text: 'Herren Pulli' };
    resetSubrequests();
    const first = await channel3Provider({ apiKey: 'k', fetchImpl: c3fetch }).search(query);
    resetSubrequests();
    const second = await channel3Provider({ apiKey: 'k', fetchImpl: c3fetch }).search(query);
    expect(c3fetch).toHaveBeenCalledTimes(1);
    expect(second.map((p) => p.id)).toEqual(first.map((p) => p.id));
    expect(ttls).toEqual([String(3 * 60 * 60)]);
  });
});

describe('Weniger Suchen (ca. 10 statt 13)', () => {
  it('gleicher Suchtext (Groß/Klein, Leerzeichen) und gleiche Preisstufe = eine Suche; jedes Teil hält seine Preisgrenze', async () => {
    const texts: string[] = [];
    const provider: ProductProvider = {
      id: 'channel3',
      async search(query) {
        texts.push(`${query.text}|${query.maxPrice}`);
        return [40, 70, 55].map((price, i) => toProduct(c3(`${query.slot}-${i}`, {}, price), query)!);
      },
      async pickPhotos(products) {
        return new Map(products.map((p) => [p.id, p.imageUrl ?? null]));
      },
    };
    const look = (query: string, max: number) => ({
      title: query,
      description: '',
      pieces: [
        { slot: 'top' as const, type: 'sweater' as const, query, maxPrice: max },
        { slot: 'bottom' as const, type: 'trousers' as const, query: 'Herren Hose', maxPrice: null },
        { slot: 'shoes' as const, type: 'sneakers' as const, query: 'Herren Sneaker', maxPrice: null },
      ],
    });
    const request = { ...defaultRequest(), gender: 'men' as const };
    const outfits = await fulfillPlans([look('Herren Pulli  Wolle', 75), look('herren pulli wolle', 60)], {
      request,
      provider,
      locale: 'de',
      generatedBy: 'demo',
      extraShoes: false,
      usePlanText: true,
    });
    // 75 € und 60 € liegen in derselben Preisstufe (80) → nur eine Pulli-Suche, mit der größeren Grenze
    expect(texts.filter((t) => /pulli/i.test(t))).toEqual(['Herren Pulli  Wolle|75']);
    expect(outfits).toHaveLength(2);
    const tops = outfits.map((o) => o.items.find((p) => p.slot === 'top')!);
    expect(tops.every((p) => p.price <= 75)).toBe(true);
    // das 60-€-Outfit bekommt nie den 70-€-Pulli
    const sixty = outfits.find((o) => o.title === 'herren pulli wolle');
    expect(sixty?.items.find((p) => p.slot === 'top')?.price).toBeLessThanOrEqual(60);
  });
});

describe('Outfit 1 zuerst (Davin 21.12. abends)', () => {
  const plans = ['a', 'b', 'c'].map((q) => ({
    title: `Look ${q}`,
    description: '',
    pieces: [
      { slot: 'top' as const, type: 'sweater' as const, query: `Herren Pulli ${q}`, maxPrice: null },
      { slot: 'bottom' as const, type: 'trousers' as const, query: `Herren Hose ${q}`, maxPrice: null },
      { slot: 'shoes' as const, type: 'sneakers' as const, query: `Herren Sneaker ${q}`, maxPrice: null },
    ],
  }));

  it('zeigt Outfit 1, sobald es geprüft ist – vor den anderen – und es bleibt danach genau so', async () => {
    let releaseSlow: () => void = () => {};
    const slow = new Promise<void>((r) => (releaseSlow = r));
    const provider: ProductProvider = {
      id: 'channel3',
      async search(query) {
        return [0, 1, 2, 3].map((i) => toProduct(c3(`${query.slot}-${query.text}-${i}`.replace(/\s/g, '_')), query)!);
      },
      // Prüfungen, in denen Teile von Look b/c stecken, dauern lange
      async pickPhotos(products) {
        if (products.some((p) => /_[bc]-/.test(p.id))) await slow;
        return new Map(products.map((p) => [p.id, p.imageUrl ?? null]));
      },
    };
    const shown: string[][] = [];
    const request = { ...defaultRequest(), gender: 'men' as const };
    const done = fulfillPlans(plans, {
      request,
      provider,
      locale: 'de',
      generatedBy: 'demo',
      usePlanText: true,
      extraShoes: false,
      onOutfit: (first) => shown.push(first.map((o) => o.title)),
    });
    // ohne die langsamen Prüfungen ist Outfit 1 schon da
    for (let i = 0; i < 20 && !shown.length; i++) await new Promise((r) => setTimeout(r, 5));
    expect(shown).toEqual([['Look a']]);
    releaseSlow();
    const outfits = await done;
    expect(outfits.map((o) => o.title)).toEqual(['Look a', 'Look b', 'Look c']);
    // alle Teile verschieden zwischen den Outfits, jedes vollständig mit Schuhen
    outfits.forEach((o) => expect(o.items.map((p) => p.slot).sort()).toEqual(['bottom', 'shoes', 'top']));
  });

  it('fällt bei Outfit 1 ein Teil durch, wird es sofort nachgeprüft – ohne auf die anderen Outfits zu warten', async () => {
    let releaseSlow: () => void = () => {};
    const slow = new Promise<void>((r) => (releaseSlow = r));
    const provider: ProductProvider = {
      id: 'channel3',
      async search(query) {
        return [0, 1, 2, 3].map((i) => toProduct(c3(`${query.slot}-${query.text}-${i}`.replace(/\s/g, '_')), query)!);
      },
      async pickPhotos(products) {
        if (products.some((p) => /_[bc]-/.test(p.id))) await slow;
        // die ersten beiden Pullis von Outfit 1 zeigen ein Model → durchgefallen
        return new Map(products.map((p) => [p.id, /Pulli_a-[01]$/.test(p.id) ? null : (p.imageUrl ?? null)]));
      },
    };
    const shown: string[][] = [];
    const request = { ...defaultRequest(), gender: 'men' as const };
    const done = fulfillPlans(plans, {
      request,
      provider,
      locale: 'de',
      generatedBy: 'demo',
      usePlanText: true,
      extraShoes: false,
      onOutfit: (first) => shown.push(first.map((o) => o.title)),
    });
    for (let i = 0; i < 40 && !shown.length; i++) await new Promise((r) => setTimeout(r, 5));
    expect(shown).toEqual([['Look a']]);
    releaseSlow();
    const outfits = await done;
    expect(outfits).toHaveLength(3);
    expect(outfits[0].items.find((p) => p.slot === 'top')?.id).not.toMatch(/Pulli_a-[01]$/);
  });

  /** Lauf mit Such-Pausen für Look b/c (slowSearch) – zählt jede geprüfte Teil-id */
  async function runWith(slowSearch: boolean, extraShoes: boolean) {
    let releaseSearch: () => void = () => {};
    const searchGate = new Promise<void>((r) => (releaseSearch = r));
    const checkedIds: string[] = [];
    let checksBeforeRelease = 0;
    let released = !slowSearch;
    const provider: ProductProvider = {
      id: 'channel3',
      async search(query) {
        if (slowSearch && / [bc]$/.test(query.text ?? '')) await searchGate;
        return [0, 1, 2, 3, 4, 5].map((i) => toProduct(c3(`${query.slot}-${query.text}-${i}`.replace(/\s/g, '_')), query)!);
      },
      async pickPhotos(products) {
        if (!released) checksBeforeRelease++;
        products.forEach((p) => checkedIds.push(p.id));
        return new Map(products.map((p) => [p.id, p.imageUrl ?? null]));
      },
    };
    const shown: string[][] = [];
    const done = fulfillPlans(plans, {
      request: { ...defaultRequest(), gender: 'men' as const },
      provider,
      locale: 'de',
      generatedBy: 'demo',
      usePlanText: true,
      extraShoes,
      onOutfit: (first) => shown.push(first.map((o) => o.title)),
    });
    if (slowSearch) {
      for (let i = 0; i < 40 && !shown.length; i++) await new Promise((r) => setTimeout(r, 5));
      released = true;
      releaseSearch();
    }
    const outfits = await done;
    return { outfits, checkedIds, checksBeforeRelease, shown };
  }

  it('Schuhe von Outfit 1 werden geprüft, während die anderen Schuh-Suchen noch laufen; insgesamt zuerst 16 (Davin 23.12.)', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    let open = false;
    const early: string[] = [];
    const batches: string[][] = [];
    const provider: ProductProvider = {
      id: 'channel3',
      async search(query) {
        if (query.slot === 'shoes' && / [bc]$/.test(query.text ?? '')) await gate;
        return Array.from({ length: 8 }, (_, i) => toProduct(c3(`${query.slot}-${query.text}-${i}`.replace(/\s/g, '_')), query)!);
      },
      async pickPhotos(products) {
        const shoes = products.filter((p) => p.slot === 'shoes').map((p) => p.id);
        if (shoes.length) batches.push(shoes);
        if (!open) early.push(...shoes);
        return new Map(products.map((p) => [p.id, p.imageUrl ?? null]));
      },
    };
    const done = fulfillPlans(plans, {
      request: { ...defaultRequest(), gender: 'men' as const },
      provider,
      locale: 'de',
      generatedBy: 'demo',
      onOutfit: () => {},
    });
    await new Promise((r) => setTimeout(r, 20));
    open = true;
    release();
    expect(await done).toHaveLength(3);
    expect(early).toHaveLength(8);
    expect(early.every((id) => /_a-\d$/.test(id))).toBe(true);
    // zusammen 16 Schuhe, keiner doppelt
    expect(batches.flat()).toHaveLength(16);
    expect(new Set(batches.flat()).size).toBe(16);
  });

  it('Foto-Prüfung für Outfit 1 startet, sobald seine Suchen fertig sind – nicht erst nach allen Suchen', async () => {
    const run = await runWith(true, true);
    // Look 1 war schon geprüft und gezeigt, während die Suchen von Look b/c noch liefen
    expect(run.checksBeforeRelease).toBeGreaterThan(0);
    // danach kommen Look 2 und 3 dazu, sobald sie fertig sind (Davin 22.12., Phase 4)
    expect(run.shown).toEqual([['Look a'], ['Look a', 'Look b'], ['Look a', 'Look b', 'Look c']]);
    expect(run.outfits.map((o) => o.title)).toEqual(['Look a', 'Look b', 'Look c']);
    run.outfits.forEach((o) => expect(o.items.map((p) => p.slot).sort()).toEqual(['bottom', 'shoes', 'top']));
  });

  it.each([false, true])('gleiche Prüfungen wie ohne frühen Start, nichts doppelt (Schuhe vorab: %s)', async (sweep) => {
    const early = await runWith(true, sweep);
    const plain = await runWith(false, sweep);
    expect(new Set(early.checkedIds).size).toBe(early.checkedIds.length);
    expect([...early.checkedIds].sort()).toEqual([...plain.checkedIds].sort());
    expect(early.outfits.map((o) => o.items.map((p) => p.id))).toEqual(plain.outfits.map((o) => o.items.map((p) => p.id)));
  });

  it('Guthaben leer bei einer Suche: Anfrage bricht ab, kein Outfit 1 wird mehr gezeigt', async () => {
    const shown: string[][] = [];
    const provider: ProductProvider = {
      id: 'channel3',
      async search(query) {
        if (/ c$/.test(query.text ?? '')) {
          await new Promise((r) => setTimeout(r, 5));
          throw new ProductSourceError('credits', 'leer');
        }
        return [0, 1, 2, 3].map((i) => toProduct(c3(`${query.slot}-${query.text}-${i}`.replace(/\s/g, '_')), query)!);
      },
      async pickPhotos(products) {
        await new Promise((r) => setTimeout(r, 20));
        return new Map(products.map((p) => [p.id, p.imageUrl ?? null]));
      },
    };
    await expect(
      fulfillPlans(plans, {
        request: { ...defaultRequest(), gender: 'men' as const },
        provider,
        locale: 'de',
        generatedBy: 'demo',
        extraShoes: false,
        onOutfit: (first) => shown.push(first.map((o) => o.title)),
      }),
    ).rejects.toBeInstanceOf(ProductSourceError);
    await new Promise((r) => setTimeout(r, 60));
    expect(shown).toEqual([]);
  });

  it('ohne Rückruf (z. B. Outfit des Tages) ändert sich nichts', async () => {
    const provider: ProductProvider = {
      id: 'channel3',
      async search(query) {
        return [0, 1, 2].map((i) => toProduct(c3(`${query.slot}-${query.text}-${i}`.replace(/\s/g, '_')), query)!);
      },
      async pickPhotos(products) {
        return new Map(products.map((p) => [p.id, p.imageUrl ?? null]));
      },
    };
    const request = { ...defaultRequest(), gender: 'men' as const };
    const outfits = await fulfillPlans(plans, { request, provider, locale: 'de', generatedBy: 'demo', extraShoes: false });
    expect(outfits).toHaveLength(3);
  });
});

describe('Live-Test 21.12.: Farbe im Text passt zum echten Teil', () => {
  const NAVY = '#1F2A44';
  const BLACK = '#1F1E22';
  it('erkennt Farben im Text und setzt Teile in der geplanten Farbe nach vorne', () => {
    expect(colorsInText('Ein dunkelblaues Overshirt mit weißem T-Shirt')).toEqual(['white', 'navy']);
    const black = prod('s', { colors: [{ hex: BLACK, percentage: 0.9 }] });
    const navy = prod('n', { colors: [{ hex: NAVY, percentage: 0.9 }] });
    expect(byPlannedColor([black, navy], 'Herren Overshirt dunkelblau').map((p) => p.id)).toEqual([navy.id, black.id]);
    expect(byPlannedColor([black, navy], 'Herren Overshirt').map((p) => p.id)).toEqual([black.id, navy.id]);
  });

  const plan = {
    title: 'Navy Smart Casual',
    description: 'Ein dunkelblaues Overshirt mit heller Chino.',
    pieces: [
      { slot: 'top' as const, type: 'sweater' as const, query: 'Herren Overshirt dunkelblau', maxPrice: null },
      { slot: 'bottom' as const, type: 'trousers' as const, query: 'Herren Chino', maxPrice: null },
      { slot: 'shoes' as const, type: 'sneakers' as const, query: 'Herren Sneaker', maxPrice: null },
    ],
  };
  const run = async (topHex: string[]) => {
    const provider: ProductProvider = {
      id: 'channel3',
      async search(query) {
        const hexes = query.slot === 'top' ? topHex : ['#C39A6B'];
        return hexes.map((hex, i) => toProduct(c3(`${query.slot}-${i}`, { colors: [{ hex, percentage: 0.9 }] }), query)!);
      },
      async pickPhotos(products) {
        return new Map(products.map((p) => [p.id, p.imageUrl ?? null]));
      },
    };
    const request = { ...defaultRequest(), gender: 'men' as const };
    const [outfit] = await fulfillPlans([plan], { request, provider, locale: 'de', generatedBy: 'gemini', usePlanText: true });
    return outfit;
  };

  it('nimmt das dunkelblaue Teil, auch wenn die Suche zuerst ein schwarzes liefert, und behält dann den Text', async () => {
    const outfit = await run([BLACK, NAVY]);
    expect(outfit.items.find((p) => p.slot === 'top')?.id).toMatch(/top-1$/);
    expect(outfit.description).toBe(plan.description);
    expect(outfit.title).toBe(plan.title);
  });

  it('gibt es nur ein schwarzes Teil, beschreibt die App die echten Teile statt „dunkelblau“ zu sagen', async () => {
    const outfit = await run([BLACK]);
    expect(outfit.description).not.toMatch(/dunkelblau/i);
    expect(outfit.title).not.toMatch(/navy/i);
  });
});

describe('Budget nutzen (Davin 21.12.: „orientiere dich wirklich am Budget“)', () => {
  it('nah dran ab 85 % (Davin 22.12. abends): 450 € → 383 €, 3.000 € → 2.550 €, ohne Budget keine Untergrenze', () => {
    expect(budgetFloor(450)).toBe(383);
    expect(budgetFloor(3000)).toBe(2550);
    expect(budgetFloor(10000)).toBe(8500);
    expect(budgetFloor(null)).toBeNull();
    // Mindestpreis je Teil: bei hohem Budget deutlich, bei kleinem keiner
    expect(slotFloor('outer', ['outer', 'top', 'bottom', 'shoes'], { maxBudget: 3000 })).toBeGreaterThan(300);
    expect(slotFloor('top', ['top', 'bottom', 'shoes'], { maxBudget: 120 })).toBeNull();
  });

  it('liegt ein Outfit weit unter dem Budget, kommen teurere passende Teile rein – nie über das Budget', () => {
    const top = prod('t1', {}, 40);
    const bottom = prod('b1', {}, 50, 'bottom');
    const shoes = prod('s1', {}, 60, 'shoes');
    const pools = {
      top: [top, prod('t2', {}, 120), prod('t3', {}, 400)],
      bottom: [bottom, prod('b2', {}, 150, 'bottom')],
      shoes: [shoes, prod('s2', {}, 180, 'shoes')],
    };
    const fitted = fitToBudget([top, bottom, shoes], pools, { maxBudget: 450, maxItemPrice: null });
    expect(fitted.budget?.total).toBeGreaterThanOrEqual(350);
    expect(fitted.budget?.total).toBeLessThanOrEqual(450);
    expect(fitted.budget?.ok).toBe(true);
    // ohne Budget bleibt alles, wie es ist
    expect(fitToBudget([top, bottom, shoes], pools, { maxBudget: null, maxItemPrice: null }).items).toEqual([top, bottom, shoes]);
  });

  it('Channel3 bekommt einen Mindestpreis (in Stufen) und bei hohen Budgets auch die hohen Preisstufen', async () => {
    const bodies: { filters: { price?: { min_price?: number; max_price?: number } } }[] = [];
    const c3fetch = jest.fn(async (_url: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ products: [] }));
    });
    resetSubrequests();
    await channel3Provider({ apiKey: 'k', fetchImpl: c3fetch as never, sharedCache: false }).search({
      gender: 'men',
      slot: 'outer',
      type: 'coat',
      text: 'Herren Mantel Kaschmir',
      maxPrice: 3000,
      minPrice: 700,
    });
    expect(bodies[0].filters.price).toEqual({ min_price: 600, max_price: 4000 });
  });

  it('die Suche des Plans bekommt den Mindestpreis; findet sie nichts, wird einmal mit dem der Preisklasse gesucht', async () => {
    const queries: ProductQuery[] = [];
    const provider: ProductProvider = {
      id: 'channel3',
      async search(query) {
        queries.push(query);
        if (query.slot === 'top' && query.minPrice! > 300) return [];
        return [0, 1].map((i) => toProduct(c3(`${query.slot}-${i}-${query.minPrice ?? 0}`, {}, 900), query)!);
      },
      async pickPhotos(products) {
        return new Map(products.map((p) => [p.id, p.imageUrl ?? null]));
      },
    };
    const plan = {
      title: 'Luxus',
      description: '',
      pieces: [
        { slot: 'top' as const, type: 'sweater' as const, query: 'Herren Kaschmirpullover', maxPrice: null },
        { slot: 'bottom' as const, type: 'trousers' as const, query: 'Herren Wollhose', maxPrice: null },
        { slot: 'shoes' as const, type: 'loafers' as const, query: 'Herren Loafer Wildleder', maxPrice: null },
      ],
    };
    const request = { ...defaultRequest(), gender: 'men' as const, maxBudget: 3000 };
    const outfits = await fulfillPlans([plan], { request, provider, locale: 'de', generatedBy: 'demo', extraShoes: false });
    const bottomQuery = queries.find((q) => q.slot === 'bottom');
    expect(bottomQuery?.minPrice).toBeGreaterThan(300);
    expect(queries.filter((q) => q.slot === 'top').map((q) => q.minPrice ?? null)).toEqual([expect.any(Number), classFloor('top', request)]);
    expect(outfits).toHaveLength(1);
  });
});

describe('Stoffe richtig erkennen (Davin 22.12., Phase 3)', () => {
  it.each([
    ['Herren T-Shirt aus Pima-Baumwolle', ['cotton']],
    ['Hose aus Baumwollmischung', ['cotton']],
    ['Langer Wollmantel', ['wool']],
    ['Pullover aus Wolle und Kaschmir', ['cashmere', 'wool']],
    ['Faux suede short jacket', ['fauxleather']],
    ['Jacke aus Kunstleder', ['fauxleather']],
    ['Penny Loafers aus Leder', ['leather']],
  ])('%s', (title, want) => expect(fabricsFrom({ title })).toEqual(want));
});
