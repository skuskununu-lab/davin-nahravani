/**
 * Channel3-Anbindung (echte Produkte) – mit simulierter Antwort, ohne Internet.
 * @jest-environment node
 */
import { resetSubrequests, takeSubrequest } from '@/services/subrequests.server';
import { demoPlan } from '@/services/ai/plan';
import { outfitTotal } from '@/services/products/budget';
import { channel3Provider, isKidsItem, toProduct, type C3Product } from '@/services/products/channel3.server';
import { fulfillPlans, prefetchShoes } from '@/services/products/fulfill';
import { ProductSourceError, type ProductProvider } from '@/services/products/types';
import { defaultRequest, type Slot } from '@/services/types';

beforeEach(() => resetSubrequests());

function c3(id: string, patch: Partial<C3Product> = {}, price = 89.95): C3Product {
  return {
    id,
    title: `Herren Merino ${id}`,
    brands: [{ id: 'b1', name: 'Echte Marke' }],
    images: [
      { url: `https://img.example/${id}-2.jpg`, is_main_image: false },
      {
        url: `https://img.example/${id}.jpg`,
        cleaned_url: `https://img.example/${id}-clean.jpg`,
        is_main_image: true,
        shot_type: 'hero',
      },
    ],
    gender: 'male',
    materials: ['100% Merinowolle'],
    colors: [{ hex: '#C39A6B', percentage: 80 }],
    offers: [
      {
        url: `https://www.shop.example/p/${id}`,
        domain: 'www.shop.example',
        price: { price, currency: 'EUR' },
        availability: 'InStock',
      },
    ],
    ...patch,
  };
}

function fakeFetch(products: C3Product[], status = 200) {
  return jest.fn(
    async () =>
      new Response(JSON.stringify({ products }), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
  ) as unknown as jest.MockedFunction<typeof fetch>;
}

describe('toProduct', () => {
  it('nimmt das Hauptfoto, den direkten Shop-Link und erkennt Stoff + Farbe', () => {
    const p = toProduct(c3('x1'), {
      gender: 'men',
      slot: 'top',
      type: 'sweater',
      styles: ['minimal'],
    })!;
    expect(p).toMatchObject({
      id: 'c3-x1',
      brand: 'Echte Marke',
      slot: 'top',
      type: 'sweater',
      gender: 'men',
      price: 89.95,
      currency: 'EUR',
      shop: 'shop.example',
      url: 'https://www.shop.example/p/x1',
      source: 'channel3',
      imageUrl: 'https://img.example/x1-clean.jpg',
      styles: ['minimal'],
    });
    expect(p.fabrics).toContain('wool');
    expect(p.colorName.de).toBe('Camel');
  });

  it('verwirft Produkte ohne Foto, ohne Lager oder in fremder Währung', () => {
    const q = { gender: 'men' as const, slot: 'top' as const };
    expect(toProduct(c3('a', { images: [] }), q)).toBeNull();
    expect(
      toProduct(
        c3('b', {
          offers: [
            {
              url: 'u',
              domain: 'd',
              price: { price: 10, currency: 'EUR' },
              availability: 'OutOfStock',
            },
          ],
        }),
        q,
      ),
    ).toBeNull();
    expect(
      toProduct(
        c3('c', {
          offers: [
            {
              url: 'u',
              domain: 'd',
              price: { price: 10, currency: 'USD' },
              availability: 'InStock',
            },
          ],
        }),
        q,
      ),
    ).toBeNull();
  });
});

describe('Fotos und Angebotspreis', () => {
  const q = { gender: 'men' as const, slot: 'shoes' as const, type: 'sneakers' as const };

  it('nimmt das flach liegende Foto statt des Fotos mit Model', () => {
    const p = toProduct(
      c3('f1', {
        images: [
          {
            url: 'https://img.example/model.jpg',
            cleaned_url: 'https://img.example/model-c.jpg',
            is_main_image: true,
            shot_type: 'on_model',
          },
          { url: 'https://img.example/flat.jpg', cleaned_url: 'https://img.example/flat-c.jpg', shot_type: 'flat_lay' },
        ],
      }),
      q,
    )!;
    expect(p.imageUrl).toBe('https://img.example/flat-c.jpg');
  });

  it('zeigt Jacken von vorne: Hauptbild statt Rückansicht', () => {
    const p = toProduct(
      c3('j1', {
        images: [
          {
            url: 'https://img.example/back.jpg',
            cleaned_url: 'https://img.example/back-c.jpg',
            shot_type: 'flat_lay',
            alt_text: 'Back view with hood',
          },
          {
            url: 'https://img.example/front.jpg',
            cleaned_url: 'https://img.example/front-c.jpg',
            is_main_image: true,
            shot_type: 'hero',
          },
        ],
      }),
      { gender: 'men', slot: 'outer', type: 'jacket' },
    )!;
    expect(p.imageUrl).toBe('https://img.example/front-c.jpg');
  });

  it('zeigt den Angebotspreis und merkt sich den alten Preis', () => {
    const p = toProduct(
      c3('s1', {
        offers: [
          {
            url: 'https://shop.example/s1',
            domain: 'shop.example',
            price: { price: 600, compare_at_price: 900, currency: 'EUR' },
            availability: 'InStock',
          },
        ],
      }),
      q,
    )!;
    expect(p.price).toBe(600);
    expect(p.originalPrice).toBe(900);
  });

  it('zeigt nie Produkte, die nur mit Model fotografiert sind; sicher flache Fotos zuerst', async () => {
    const model = (id: string) =>
      c3(id, { images: [{ url: `https://img.example/${id}.jpg`, is_main_image: true, shot_type: 'on_model' }] });
    const products = [model('m1'), c3('a'), c3('b'), c3('c'), c3('d'), model('m2')];
    const provider = channel3Provider({ apiKey: 'k', fetchImpl: fakeFetch(products) });
    const ids = (await provider.search({ gender: 'men', slot: 'top', text: 'Pullover' })).map((p) => p.id);
    expect(ids).toEqual(['c3-a', 'c3-b', 'c3-c', 'c3-d']);
    const few = channel3Provider({ apiKey: 'k', fetchImpl: fakeFetch([model('m1'), c3('a')]) });
    expect((await few.search({ gender: 'men', slot: 'top', text: 'Pullover' })).map((p) => p.id)).toEqual(['c3-a']);
    const flatShot = c3('f', { images: [{ url: 'https://img.example/f.jpg', is_main_image: true, shot_type: 'flat_lay' }] });
    const untagged = c3('a', { images: [{ url: 'https://img.example/a.jpg', is_main_image: true }] });
    const sorted = channel3Provider({ apiKey: 'k', fetchImpl: fakeFetch([untagged, flatShot]) });
    expect((await sorted.search({ gender: 'men', slot: 'top', text: 'Pullover' })).map((p) => p.id)).toEqual(['c3-f', 'c3-a']);
  });
});

describe('Lauf r: Kinderartikel und Schuh-Fotos', () => {
  it('erkennt Kinderartikel an Beschreibung oder Marke, auch wenn der Titel nichts sagt (Regel 6h)', () => {
    expect(isKidsItem(c3('k1', { title: 'Cargobukser I Felt - Varsity', description: 'Weiche Cargohose für Kinder' }))).toBe(
      true,
    );
    expect(isKidsItem(c3('k2', { title: 'Gemusterte Fleecejacke', brands: [{ name: 'Mini Boden' }] }))).toBe(true);
    expect(isKidsItem(c3('k3', { title: 'Herren Jeans', description: 'Für einen jungen, lässigen Look' }))).toBe(false);
    expect(isKidsItem(c3('k4', { title: 'Boyfriend Jeans' }))).toBe(false);
  });

  it('Schuhe: bis zu 4 Fotos zur Prüfung, das Paar-Foto von vorne zuerst', () => {
    const images = Array.from({ length: 12 }, (_, n) => ({
      url: `https://img.example/s${n}.jpg`,
      alt_text: `Sneaker side ${n}`,
    }));
    images[11] = { url: 'https://img.example/front.jpg', alt_text: 'Sneaker pair front view' };
    const shoe = toProduct(c3('s1', { images }), { gender: 'men', slot: 'shoes', type: 'sneakers' })!;
    expect(shoe.gallery).toHaveLength(4);
    expect(shoe.gallery?.[0]).toBe('https://img.example/front.jpg');
    const top = toProduct(c3('t1', { images }), { gender: 'men', slot: 'top', type: 'tshirt' })!;
    expect(top.gallery).toHaveLength(4);
  });

  it('Kinderartikel kommen gar nicht erst in die Treffer', async () => {
    const fetchImpl = fakeFetch([c3('a1'), c3('a2', { description: 'Kids fleece jacket' })]);
    const found = await channel3Provider({ apiKey: 'k', fetchImpl }).search({
      gender: 'men',
      slot: 'outer',
      type: 'jacket',
      text: 'Herren Fleecejacke',
    });
    expect(found.map((p) => p.id)).toEqual(['c3-a1']);
  });
});

describe('channel3Provider', () => {
  it('schickt Damen/Herren, Höchstpreis und Land/Währung mit', async () => {
    const fetchImpl = fakeFetch([c3('x1'), c3('x2', {}, 500)]);
    const provider = channel3Provider({ apiKey: 'test-key', fetchImpl });
    const found = await provider.search({
      gender: 'men',
      slot: 'top',
      type: 'sweater',
      text: 'Herren Pullover',
      maxPrice: 120,
    });

    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.trychannel3.com/v1/search');
    expect((init.headers as Record<string, string>)['x-api-key']).toBe('test-key');
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({
      query: 'Herren Pullover',
      filters: {
        gender: 'male',
        price: { max_price: 120 },
        availability: ['InStock'],
      },
      config: { country: 'DE', currency: 'EUR', language: 'de' },
    });
    // das 500-€-Teil fliegt raus, auch wenn die Quelle es liefert
    expect(found.map((p) => p.id)).toEqual(['c3-x1']);
  });

  it('merkt sich gleiche Suchen (spart Guthaben)', async () => {
    const fetchImpl = fakeFetch([c3('x1')]);
    const provider = channel3Provider({ apiKey: 'k', fetchImpl });
    await provider.search({ gender: 'men', slot: 'top', text: 'a' });
    await provider.search({ gender: 'men', slot: 'top', text: 'a' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('ähnliche Budgets teilen sich eine Suche, das genaue Limit gilt trotzdem', async () => {
    const fetchImpl = fakeFetch([c3('x1', {}, 95), c3('x2', {}, 110)]);
    const provider = channel3Provider({ apiKey: 'k', fetchImpl });
    const a = await provider.search({ gender: 'men', slot: 'top', text: 'a', maxPrice: 100 });
    const b = await provider.search({ gender: 'men', slot: 'top', text: 'a', maxPrice: 115 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(a.map((p) => p.id)).toEqual(['c3-x1']);
    expect(b.map((p) => p.id)).toEqual(['c3-x1', 'c3-x2']);
  });

  it('meldet leeres Guthaben und falschen Schlüssel verständlich', async () => {
    await expect(
      channel3Provider({ apiKey: 'k', fetchImpl: fakeFetch([], 402) }).search({
        gender: 'men',
        slot: 'top',
      }),
    ).rejects.toMatchObject({ reason: 'credits' });
    await expect(
      channel3Provider({ apiKey: 'k', fetchImpl: fakeFetch([], 401) }).search({
        gender: 'men',
        slot: 'top',
      }),
    ).rejects.toBeInstanceOf(ProductSourceError);
  });
});

describe('fulfillPlans', () => {
  // Eine Quelle, die "aus Versehen" auch Damen-Teile und zu teure Teile liefert
  const messyProvider: ProductProvider = {
    id: 'channel3',
    async search(q) {
      const n = (s: string) => `${q.slot}-${q.type}-${s}`;
      const mk = (id: string, gender: 'men' | 'women' | 'unisex', price: number, title = 'Teil') =>
        toProduct(
          c3(
            n(id),
            {
              title,
              gender: gender === 'men' ? 'male' : gender === 'women' ? 'female' : 'unisex',
            },
            price,
          ),
          q,
        )!;
      return [
        mk('women', 'women', 40, 'Damen Bluse'),
        mk('heels', 'unisex', 30, 'High Heels Pumps'),
        mk('pricey', 'men', 900),
        mk('ok1', 'men', 70),
        mk('ok2', 'unisex', 50),
        mk('ok3', 'men', 35),
      ];
    },
    async pickPhotos(products) {
      return new Map(products.map((p) => [p.id, p.imageUrl ?? null]));
    },
  };

  it('hält Herren, Höchstpreise und Gesamtbudget ein und merkt sich Alternativen', async () => {
    const request = {
      ...defaultRequest(),
      gender: 'men' as const,
      maxBudget: 260,
      temperature: 10,
    };
    const plans = demoPlan(request, { locale: 'de', seed: 2 });
    const outfits = await fulfillPlans(plans, {
      request,
      provider: messyProvider,
      locale: 'de',
      generatedBy: 'demo',
    });
    expect(outfits.length).toBeGreaterThan(0);
    outfits.forEach((o) => {
      o.items.forEach((p) => {
        expect(p.gender).not.toBe('women');
        expect(p.name.de).not.toMatch(/Damen|Pumps/);
        expect(p.url).toMatch(/^https:\/\/www\.shop\.example\/p\//);
        expect(p.imageUrl).toBeTruthy();
      });
      expect(outfitTotal(o.items)).toBeLessThanOrEqual(260);
      expect(o.budget?.ok).toBe(true);
      expect(Object.keys(o.options ?? {}).length).toBeGreaterThan(0);
    });
  });

  it('füllt eine leere Suche mit Treffern derselben Kategorie und macht gleiche Titel unterscheidbar', async () => {
    const piece = (slot: 'top' | 'bottom' | 'shoes', type: 'sweater' | 'trousers' | 'loafers' | 'boots', query: string) => ({
      slot,
      type,
      query,
      maxPrice: null,
    });
    const plans = [
      {
        title: 'Old Money Look',
        description: '',
        pieces: [piece('top', 'sweater', 'a'), piece('bottom', 'trousers', 'a'), piece('shoes', 'loafers', 'loafer')],
      },
      {
        title: 'Old Money Look',
        description: '',
        pieces: [piece('top', 'sweater', 'b'), piece('bottom', 'trousers', 'b'), piece('shoes', 'boots', 'leer')],
      },
    ];
    const provider: ProductProvider = {
      id: 'channel3',
      async search(q) {
        if (q.text === 'leer' || /Herren/.test(q.text ?? '')) return [];
        return [1, 2, 3].map((i) => toProduct(c3(`${q.slot}-${q.text}-${i}`, {}, 50), q)!);
      },
      // Foto-Prüfung lässt alles durch (Schuhe brauchen ein geprüftes Paar-Foto)
      async pickPhotos(products) {
        return new Map(products.map((p) => [p.id, p.imageUrl ?? null]));
      },
    };
    const request = { ...defaultRequest(), gender: 'men' as const };
    const outfits = await fulfillPlans(plans, { request, provider, locale: 'de', generatedBy: 'demo', usePlanText: true });
    expect(outfits).toHaveLength(2);
    expect(outfits[1].items.some((p) => p.slot === 'shoes')).toBe(true);
    expect(outfits[0].title).toBe('Old Money Look');
    expect(outfits[1].title).toMatch(/^Old Money Look · /);
  });

  it('nimmt keine Handschuhe oder Socken als Schuhe, auch wenn das Foto ein Paar zeigt', async () => {
    const plans = [
      {
        title: 'Look',
        description: '',
        pieces: [
          { slot: 'top' as const, type: 'sweater' as const, query: 'pulli', maxPrice: null },
          { slot: 'bottom' as const, type: 'trousers' as const, query: 'hose', maxPrice: null },
          { slot: 'shoes' as const, type: 'loafers' as const, query: 'wildleder', maxPrice: null },
        ],
      },
    ];
    const provider: ProductProvider = {
      id: 'channel3',
      async search(q) {
        if (q.slot !== 'shoes') return [1, 2].map((i) => toProduct(c3(`${q.slot}-${i}`, {}, 50), q)!);
        return [
          toProduct(c3('gloves', { title: 'Cashmere Lined Suede Gloves' }, 100), q)!,
          toProduct(c3('socks', { title: 'Herren Socken 3er Pack' }, 15), q)!,
          toProduct(c3('loafer', { title: 'Suede Penny Loafer' }, 90), q)!,
        ];
      },
      async pickPhotos(products) {
        return new Map(products.map((p) => [p.id, p.imageUrl ?? null]));
      },
    };
    const request = { ...defaultRequest(), gender: 'men' as const };
    const outfits = await fulfillPlans(plans, { request, provider, locale: 'de', generatedBy: 'demo' });
    const shoes = outfits[0].items.find((p) => p.slot === 'shoes');
    expect(shoes?.name.de).toMatch(/Loafer/);
    expect((outfits[0].options?.shoes ?? []).some((p) => /Gloves|Socken/.test(p.name.de))).toBe(false);
  });

  it('findet Schuhe mit Paar-Foto auch in den weiteren Schuh-Suchen (jedes Outfit braucht Schuhe)', async () => {
    const plans = [
      {
        title: 'Look',
        description: '',
        pieces: [
          { slot: 'top' as const, type: 'sweater' as const, query: 'pulli', maxPrice: null },
          { slot: 'bottom' as const, type: 'trousers' as const, query: 'hose', maxPrice: null },
          { slot: 'shoes' as const, type: 'loafers' as const, query: 'einzeln', maxPrice: null },
        ],
      },
    ];
    const provider: ProductProvider = {
      id: 'channel3',
      async search(q) {
        return [1, 2].map((i) => toProduct(c3(`${q.slot}-${q.text}-${i}`, { title: `Herren ${q.text} ${i}` }, 50), q)!);
      },
      // nur die Schuhe aus den weiteren Suchen (nicht „einzeln“) haben ein Paar-Foto
      async pickPhotos(products) {
        return new Map(products.map((p) => [p.id, p.slot === 'shoes' && /einzeln/.test(p.id) ? null : (p.imageUrl ?? null)]));
      },
    };
    const request = { ...defaultRequest(), gender: 'men' as const };
    const outfits = await fulfillPlans(plans, { request, provider, locale: 'de', generatedBy: 'demo' });
    const shoes = outfits[0].items.find((p) => p.slot === 'shoes');
    expect(shoes).toBeDefined();
    expect(shoes!.id).not.toMatch(/einzeln/);
    expect(shoes!.photoOk).toBe(true);
  });

  it('zeigt Schuhe nur mit geprüftem Paar-Foto; ohne Paar-Foto gibt es kein (unvollständiges) Outfit', async () => {
    const plans = [
      {
        title: 'Look',
        description: '',
        pieces: [
          { slot: 'top' as const, type: 'sweater' as const, query: 'pulli', maxPrice: null },
          { slot: 'bottom' as const, type: 'trousers' as const, query: 'hose', maxPrice: null },
          { slot: 'shoes' as const, type: 'loafers' as const, query: 'loafer', maxPrice: null },
        ],
      },
    ];
    const provider: ProductProvider = {
      id: 'channel3',
      async search(q) {
        // sehr viele Treffer: mehr Schuhe, als vorab geprüft werden
        return Array.from({ length: 20 }, (_, i) => toProduct(c3(`${q.slot}-${q.text}-${i}`, {}, 50), q)!);
      },
      // Kleidung: Foto passt. Schuhe: kein Foto mit beiden Schuhen
      async pickPhotos(products) {
        return new Map(products.map((p) => [p.id, p.slot === 'shoes' ? null : (p.imageUrl ?? null)]));
      },
    };
    const request = { ...defaultRequest(), gender: 'men' as const };
    const outfits = await fulfillPlans(plans, { request, provider, locale: 'de', generatedBy: 'demo' });
    // Davin 21.12. abends: jedes Outfit vollständig mit Schuhen – nie ein Outfit ohne Schuhe
    expect(outfits).toHaveLength(0);
  });

  it('gibt bei Schuhen viele verschiedene Schuhe zur Auswahl (alle Schuh-Suchen + 2 weitere Schuh-Arten)', async () => {
    const piece = (slot: 'top' | 'bottom' | 'shoes', type: 'sweater' | 'trousers' | 'sneakers', query: string) => ({
      slot,
      type,
      query,
      maxPrice: null,
    });
    const plan = (q: string) => ({
      title: q,
      description: '',
      pieces: [piece('top', 'sweater', q), piece('bottom', 'trousers', q), piece('shoes', 'sneakers', `schuh-${q}`)],
    });
    const texts: string[] = [];
    const provider: ProductProvider = {
      id: 'channel3',
      async search(q) {
        texts.push(q.text ?? '');
        return [1, 2, 3, 4].map((i) => toProduct(c3(`${q.slot}-${q.text}-${i}`, {}, 50), q)!);
      },
      async pickPhotos(products) {
        return new Map(products.map((p) => [p.id, p.imageUrl ?? null]));
      },
    };
    const request = { ...defaultRequest(), gender: 'men' as const };
    const outfits = await fulfillPlans([plan('a'), plan('b')], { request, provider, locale: 'de', generatedBy: 'demo' });
    // Davin 21.12. abends: weniger Suchen → 2 statt 4 zusätzliche Schuh-Suchen
    expect(texts.filter((t) => t.startsWith('Herren '))).toEqual(['Herren Sneaker', 'Herren Chelsea Boots']);
    const shoes = outfits[0].options?.shoes ?? [];
    expect(new Set(shoes.map((p) => p.type))).toEqual(new Set(['sneakers', 'boots']));
    expect(shoes.some((p) => p.id.includes('schuh-b'))).toBe(true);
    expect(new Set(shoes.map((p) => p.id)).size).toBe(shoes.length);
    expect(outfits[0].options?.top?.every((p) => p.id.includes('-a-'))).toBe(true);
  });

  it('nimmt nur Teile, deren Foto die Prüfung durchlässt (mit genau diesem Foto), und behält die anderen als Auswahl', async () => {
    const piece = (slot: 'top' | 'bottom' | 'shoes', type: 'sweater' | 'trousers' | 'sneakers') => ({
      slot,
      type,
      query: slot,
      maxPrice: null,
    });
    const plan = {
      title: 'A',
      description: '',
      pieces: [piece('top', 'sweater'), piece('bottom', 'trousers'), piece('shoes', 'sneakers')],
    };
    const checkedIds: string[] = [];
    const provider: ProductProvider = {
      id: 'channel3',
      async search(q) {
        return [1, 2, 3, 4].map((i) => toProduct(c3(`${q.slot}-${q.text}-${i}`), q)!);
      },
      async pickPhotos(products) {
        checkedIds.push(...products.map((p) => p.id));
        // das jeweils erste Teil zeigt ein Model → passt nicht; die anderen: zweites Foto passt
        return new Map(products.map((p) => [p.id, p.id.endsWith('-1') ? null : `${p.id}-flat.jpg`]));
      },
    };
    const request = { ...defaultRequest(), gender: 'men' as const };
    const [outfit] = await fulfillPlans([plan], { request, provider, locale: 'de', generatedBy: 'demo' });
    outfit.items.forEach((p) => {
      expect(p.id.endsWith('-1')).toBe(false);
      expect(p.photoOk).toBe(true);
      expect(p.imageUrl).toBe(`${p.id}-flat.jpg`);
    });
    // Kleidung: nicht alle Treffer prüfen, nur so viele wie nötig; Schuhe: alle vorab (viele Schuhe zum Tauschen)
    expect(checkedIds.filter((id) => !id.includes('shoes')).length).toBeLessThan(8);
    expect(outfit.options?.top?.some((p) => p.id.endsWith('-1'))).toBe(false);
    expect(outfit.options?.top?.length).toBeGreaterThan(0);
  });

  it('nimmt ohne KI-Foto-Prüfung kein Live-Teil ins Outfit – auch nicht mit „flach“-Markierung vom Shop', async () => {
    const plan = {
      title: 'A',
      description: '',
      pieces: [
        { slot: 'top' as const, type: 'sweater' as const, query: 'top', maxPrice: null },
        { slot: 'bottom' as const, type: 'trousers' as const, query: 'bottom', maxPrice: null },
        { slot: 'shoes' as const, type: 'sneakers' as const, query: 'shoes', maxPrice: null },
      ],
    };
    const flat = (q: { slot: Slot; text?: string }) =>
      [1, 2, 3].map((i) =>
        toProduct(
          c3(`${q.slot}-${q.text}-${i}`, {
            images: [{ url: `https://img.example/${i}.jpg`, is_main_image: true, shot_type: 'flat_lay' }],
          }),
          q as never,
        )!,
      );
    // Prüfung ist da, aber gerade nicht erreichbar
    const down: ProductProvider = { id: 'channel3', search: async (q) => flat(q), pickPhotos: async () => null };
    // gar keine Prüfung
    const none: ProductProvider = { id: 'channel3', search: async (q) => flat(q) };
    const request = { ...defaultRequest(), gender: 'men' as const };
    for (const provider of [down, none]) {
      const outfits = await fulfillPlans([plan], { request, provider, locale: 'de', generatedBy: 'demo' });
      expect(outfits).toHaveLength(0);
    }
  });

  it('nimmt keine Teile der falschen Art (z. B. Hose als Jacke, Pullover als Hose)', async () => {
    const plan = {
      title: 'A',
      description: '',
      pieces: [
        { slot: 'outer' as const, type: 'coat' as const, query: 'mantel', maxPrice: null },
        { slot: 'top' as const, type: 'sweater' as const, query: 'pulli', maxPrice: null },
        { slot: 'bottom' as const, type: 'trousers' as const, query: 'hose', maxPrice: null },
        { slot: 'shoes' as const, type: 'loafers' as const, query: 'loafer', maxPrice: null },
      ],
    };
    const titles: Record<string, string[]> = {
      outer: ['Relaxed Wool Trousers', 'Chinohose (Slim Fit, kurz)', 'Wollmantel Camel'],
      top: ['Wide Leg Jeans', 'Merino Pullover Navy'],
      bottom: ['Strick Pullover Grau', 'Bundfaltenhose Wolle'],
      shoes: ['Suede Loafer Braun'],
    };
    const provider: ProductProvider = {
      id: 'channel3',
      async search(q) {
        return (titles[q.slot] ?? []).map((t, i) => toProduct(c3(`${q.slot}-${q.text}-${i}`, { title: t }, 50), q)!);
      },
      async pickPhotos(products) {
        return new Map(products.map((p) => [p.id, p.imageUrl ?? null]));
      },
    };
    const request = { ...defaultRequest(), gender: 'men' as const, temperature: 5 };
    const [outfit] = await fulfillPlans([plan], { request, provider, locale: 'de', generatedBy: 'demo' });
    const name = (slot: Slot) => outfit.items.find((p) => p.slot === slot)?.name.de ?? '';
    expect(name('outer')).toMatch(/Wollmantel/);
    expect(name('top')).toMatch(/Merino Pullover/);
    expect(name('bottom')).toMatch(/Bundfaltenhose/);
  });

  it('versucht es bei "zu viele Anfragen" einmal neu', async () => {
    let calls = 0;
    const fetchImpl = jest.fn(async () => {
      calls += 1;
      return new Response(JSON.stringify({ products: [c3('r1')] }), { status: calls === 1 ? 429 : 200 });
    }) as unknown as typeof fetch;
    const provider = channel3Provider({ apiKey: 'k', fetchImpl, retryDelayMs: 1 });
    const found = await provider.search({ gender: 'men', slot: 'top', text: 'x' });
    expect(calls).toBe(2);
    expect(found).toHaveLength(1);
  });

  it('bricht bei leerem Guthaben ab, damit der Server auf Demo umschalten kann', async () => {
    const broke: ProductProvider = {
      id: 'channel3',
      search: async () => {
        throw new ProductSourceError('credits', 'leer');
      },
    };
    const request = defaultRequest();
    await expect(
      fulfillPlans(demoPlan(request, { locale: 'de', seed: 1 }), {
        request,
        provider: broke,
        locale: 'de',
        generatedBy: 'demo',
      }),
    ).rejects.toMatchObject({ reason: 'credits' });
  });
});

describe('Abruf-Grenze (EAS Hosting)', () => {
  it('sucht nicht weiter, wenn das Abruf-Budget für Suchen verbraucht ist – Gemini behält seinen Teil', async () => {
    const fetchImpl = jest.fn(async () => new Response(JSON.stringify({ products: [c3('x')] }))) as unknown as typeof fetch;
    const provider = channel3Provider({ apiKey: 'k', fetchImpl });
    for (let i = 0; i < 12; i++) {
      await provider.search({ gender: 'men', slot: 'top', text: `q${i}` }).catch(() => []);
    }
    expect((fetchImpl as unknown as jest.Mock).mock.calls.length).toBe(6);
    expect(takeSubrequest('ai')).toBe(true);
  });
});

it('prüft erst 8 Schuhe und nur bei Bedarf automatisch mehr (Davin 21.12., S1) – jedes Outfit bekommt ein geprüftes Paar', async () => {
  const plans = ['a', 'b', 'c'].map((q) => ({
    title: q,
    description: '',
    pieces: [
      { slot: 'top' as const, type: 'sweater' as const, query: `pulli-${q}`, maxPrice: null },
      { slot: 'bottom' as const, type: 'trousers' as const, query: `hose-${q}`, maxPrice: null },
      { slot: 'shoes' as const, type: 'sneakers' as const, query: `schuh-${q}`, maxPrice: null },
    ],
  }));
  const checkedShoes: string[] = [];
  const provider: ProductProvider = {
    id: 'channel3',
    async search(q) {
      return Array.from({ length: 10 }, (_, i) => toProduct(c3(`${q.slot}-${q.text}-${i}`, {}, 50), q)!);
    },
    // nur jeder dritte Schuh hat ein Paar-Foto von vorne
    async pickPhotos(products) {
      checkedShoes.push(...products.filter((p) => p.slot === 'shoes').map((p) => p.id));
      return new Map(
        products.map((p) => [p.id, p.slot === 'shoes' && Number(p.id.split('-').pop()) % 3 !== 0 ? null : `${p.id}.jpg`]),
      );
    },
  };
  const request = { ...defaultRequest(), gender: 'men' as const };
  const outfits = await fulfillPlans(plans, { request, provider, locale: 'de', generatedBy: 'demo' });
  expect(outfits).toHaveLength(3);
  // jedes Outfit hat ein eigenes geprüftes Paar
  outfits.forEach((o) => expect(o.items.find((p) => p.slot === 'shoes')?.photoOk).toBe(true));
  expect(new Set(outfits.map((o) => o.items.find((p) => p.slot === 'shoes')?.id)).size).toBe(3);
  // statt bis zu 24 Schuhen nur so viele wie nötig (8 + Runden zu 4), jeder höchstens einmal
  expect(checkedShoes.length).toBeLessThanOrEqual(16);
  expect(new Set(checkedShoes).size).toBe(checkedShoes.length);
  outfits.forEach((o) => {
    const shoes = o.options?.shoes ?? [];
    // geprüfte zuerst, die übrigen stehen ungeprüft dahinter und werden beim Tauschen geprüft
    const ok = shoes.filter((p) => p.photoOk).length;
    expect(shoes.slice(0, ok).every((p) => p.photoOk)).toBe(true);
  });
});

it('gibt jedem der 3 Outfits ein anderes Teil, auch wenn fast alle Fotos ein Model zeigen', async () => {
  // alle 3 Outfits wollen dasselbe Teil (gleiche Suche) – nur jedes 4. Foto ist flach ausgelegt
  const plans = ['a', 'b', 'c'].map((q) => ({
    title: q,
    description: '',
    pieces: [
      { slot: 'top' as const, type: 'sweater' as const, query: 'pulli', maxPrice: null },
      { slot: 'bottom' as const, type: 'trousers' as const, query: `hose-${q}`, maxPrice: null },
      { slot: 'shoes' as const, type: 'sneakers' as const, query: `schuh-${q}`, maxPrice: null },
    ],
  }));
  const provider: ProductProvider = {
    id: 'channel3',
    async search(q) {
      return Array.from({ length: 16 }, (_, i) => toProduct(c3(`${q.slot}-${q.text}-${i}`, {}, 50), q)!);
    },
    async pickPhotos(products) {
      return new Map(products.map((p) => [p.id, Number(p.id.split('-').pop()) % 4 === 0 ? `${p.id}.jpg` : null]));
    },
  };
  const request = { ...defaultRequest(), gender: 'men' as const };
  const outfits = await fulfillPlans(plans, { request, provider, locale: 'de', generatedBy: 'demo' });
  expect(outfits).toHaveLength(3);
  const tops = outfits.map((o) => o.items.find((p) => p.slot === 'top')?.id);
  expect(new Set(tops).size).toBe(3);
});

it('Schuhe: Paar von vorne zuerst, 3/4-Foto nur als Notlösung (Davin, 16.12. 22:05)', async () => {
  const plans = ['a', 'b', 'c'].map((q) => ({
    title: q,
    description: '',
    pieces: [
      { slot: 'top' as const, type: 'sweater' as const, query: `pulli-${q}`, maxPrice: null },
      { slot: 'bottom' as const, type: 'trousers' as const, query: `hose-${q}`, maxPrice: null },
      { slot: 'shoes' as const, type: 'sneakers' as const, query: `schuh-${q}`, maxPrice: null },
    ],
  }));
  // Schuhe 0–1 jeder Suche: nur 3/4-Foto (Notlösung); nur Schuh 2 von Suche „b“ hat ein Paar von vorne
  const provider: ProductProvider = {
    id: 'channel3',
    async search(q) {
      return Array.from({ length: 3 }, (_, i) => toProduct(c3(`${q.slot}-${q.text}-${i}`, {}, 50), q)!);
    },
    async pickPhotos(products) {
      return new Map(
        products.map((p) => {
          if (p.slot !== 'shoes') return [p.id, `${p.id}.jpg`];
          if (p.id.endsWith('schuh-b-2')) return [p.id, `${p.id}.jpg`];
          return [p.id, p.id.endsWith('-2') ? null : `${p.id}.jpg#schraeg`];
        }),
      );
    },
  };
  const request = { ...defaultRequest(), gender: 'men' as const };
  const outfits = await fulfillPlans(plans, { request, provider, locale: 'de', generatedBy: 'demo' });
  expect(outfits).toHaveLength(3);
  const shoes = outfits.map((o) => o.items.find((p) => p.slot === 'shoes')!);
  // Outfit 1 nimmt das Paar von vorne (auch aus einer anderen Suche), die anderen die Notlösung statt doppelt
  expect(shoes[0].id).toMatch(/schuh-b-2$/);
  expect(new Set(shoes.map((p) => p.id)).size).toBe(3);
  // die Markierung landet nie in der Foto-Adresse
  outfits.forEach((o) => o.items.forEach((p) => expect(p.imageUrl).not.toContain('#')));
  // in der Tausch-Liste stehen Paare von vorne vor der Notlösung
  const swap = (outfits[1].options?.shoes ?? []).filter((p) => p.photoOk).map((p) => p.id);
  expect(swap[0]).toMatch(/schuh-b-2$/);
});

it('Schuhe: das Paar am meisten von vorne kommt ins Outfit und zuerst in die Tausch-Liste (Regel 6l)', async () => {
  const plans = [
    {
      title: 'a',
      description: '',
      pieces: [
        { slot: 'top' as const, type: 'sweater' as const, query: 'pulli', maxPrice: null },
        { slot: 'bottom' as const, type: 'trousers' as const, query: 'hose', maxPrice: null },
        { slot: 'shoes' as const, type: 'loafers' as const, query: 'schuh', maxPrice: null },
      ],
    },
  ];
  const turns = [28, 5, 20];
  const provider: ProductProvider = {
    id: 'channel3',
    async search(q) {
      return Array.from({ length: 3 }, (_, i) => toProduct(c3(`${q.slot}-${q.text}-${i}`, {}, 50), q)!);
    },
    async pickPhotos(products) {
      return new Map(
        products.map((p) => [
          p.id,
          p.slot === 'shoes' ? `${p.id}.jpg#turn-${turns[Number(p.id.split('-').pop())]}` : `${p.id}.jpg`,
        ]),
      );
    },
  };
  const request = { ...defaultRequest(), gender: 'men' as const };
  const [outfit] = await fulfillPlans(plans, { request, provider, locale: 'de', generatedBy: 'demo' });
  const shoe = outfit.items.find((p) => p.slot === 'shoes')!;
  expect(shoe.id).toMatch(/schuh-1$/);
  expect(shoe.imageUrl).toBe(`${shoe.id}.jpg`);
  // (auch die Schuhe der 2 weiteren Schuh-Suchen) sortiert nach Drehung: 5°, 20°, 28°
  const order = (outfit.options?.shoes ?? []).filter((p) => p.photoOk).map((p) => turns[Number(p.id.split('-').pop())]);
  expect(order.length).toBeGreaterThan(2);
  expect(order).toEqual([...order].sort((a, b) => a - b));
});

it('Preisvergleich: Link zum günstigsten Shop und Zahl der verglichenen Shops', () => {
  const raw = c3('x', {}, 80);
  raw.offers = [
    { url: 'https://a.de/x', domain: 'a.de', price: { price: 80, currency: 'EUR' }, availability: 'InStock' },
    { url: 'https://b.de/x', domain: 'b.de', price: { price: 64, currency: 'EUR' }, availability: 'InStock' },
    { url: 'https://c.de/x', domain: 'c.de', price: { price: 50, currency: 'EUR' }, availability: 'OutOfStock' },
  ];
  const p = toProduct(raw, { gender: 'men', slot: 'shoes', type: 'loafers' })!;
  expect(p.url).toBe('https://b.de/x');
  expect(p.price).toBe(64);
  expect(p.shopCount).toBe(2);
});

it('Zeitgrenze: dauert die Foto-Prüfung lange, startet keine weitere Runde (Davin 22:48: nie Minuten warten)', async () => {
  const plans = ['a', 'b', 'c'].map((q) => ({
    title: q,
    description: '',
    pieces: [
      { slot: 'top' as const, type: 'sweater' as const, query: `pulli-${q}`, maxPrice: null },
      { slot: 'bottom' as const, type: 'trousers' as const, query: `hose-${q}`, maxPrice: null },
      { slot: 'shoes' as const, type: 'sneakers' as const, query: `schuh-${q}`, maxPrice: null },
    ],
  }));
  let now = 1_000_000;
  const clock = jest.spyOn(Date, 'now').mockImplementation(() => now);
  let calls = 0;
  const provider: ProductProvider = {
    id: 'channel3',
    async search(q) {
      return Array.from({ length: 10 }, (_, i) => toProduct(c3(`${q.slot}-${q.text}-${i}`, {}, 50), q)!);
    },
    // jede Prüfung „dauert“ 25 s; kein Foto passt → ohne Zeitgrenze kämen weitere Runden
    async pickPhotos(products) {
      // Nachsuche mit einfachem Suchtext („Herren …“) zählt nicht: die läuft für alle Teile gleichzeitig
      if (!products.some((p) => p.id.includes('Herren'))) calls++;
      now += 25_000;
      return new Map(products.map((p) => [p.id, null]));
    },
  };
  const request = { ...defaultRequest(), gender: 'men' as const };
  await fulfillPlans(plans, { request, provider, locale: 'de', generatedBy: 'demo' });
  clock.mockRestore();
  // nur Runde 1 (Kleidung) + Schuhe gleichzeitig, keine zweite Runde, keine weiteren Schuh-Runden
  expect(calls).toBe(2);
});

it('Schuh-Vorlauf: schon gesuchte und geprüfte Schuhe werden nicht noch einmal gesucht oder geprüft', async () => {
  const plans = ['a', 'b', 'c'].map((q) => ({
    title: q,
    description: '',
    pieces: [
      { slot: 'top' as const, type: 'sweater' as const, query: `pulli-${q}`, maxPrice: null },
      { slot: 'bottom' as const, type: 'trousers' as const, query: `hose-${q}`, maxPrice: null },
      { slot: 'shoes' as const, type: 'sneakers' as const, query: `schuh-${q}`, maxPrice: null },
    ],
  }));
  const searched: string[] = [];
  const checked: string[] = [];
  const provider: ProductProvider = {
    id: 'channel3',
    async search(q) {
      searched.push(q.text ?? '');
      return Array.from({ length: 6 }, (_, i) => toProduct(c3(`${q.slot}-${q.text}-${i}`, {}, 50), q)!);
    },
    async pickPhotos(products) {
      checked.push(...products.map((p) => p.id));
      return new Map(products.map((p) => [p.id, p.imageUrl ?? null]));
    },
  };
  const request = { ...defaultRequest(), gender: 'men' as const };
  // ohne Vorlauf: so viele Suchen wie bisher
  await fulfillPlans(plans, { request, provider, locale: 'de', generatedBy: 'demo' });
  const before = searched.length;
  searched.length = 0;
  checked.length = 0;

  const pre = await prefetchShoes(request, provider);
  expect(pre?.searches).toHaveLength(2);
  const preSearched = [...searched];
  const preChecked = new Set(checked);
  expect(preChecked.size).toBeGreaterThan(0);
  searched.length = 0;
  checked.length = 0;
  const outfits = await fulfillPlans(plans, {
    request,
    provider,
    locale: 'de',
    generatedBy: 'demo',
    prefetchedShoes: Promise.resolve(pre),
  });
  // die 2 Vorlauf-Suchen fallen nach dem Plan weg, und kein vorab geprüfter Schuh wird noch einmal geprüft
  expect(searched.length).toBe(before - 2);
  expect(searched.some((t) => preSearched.includes(t))).toBe(false);
  expect(checked.some((id) => preChecked.has(id))).toBe(false);
  expect(outfits).toHaveLength(3);
  outfits.forEach((o) => expect(o.items.some((p) => p.slot === 'shoes')).toBe(true));
});

it('Schuh-Vorlauf: die Kleidung wird sofort gesucht und geprüft, auch wenn die Schuh-Prüfung noch läuft', async () => {
  const plans = ['a', 'b', 'c'].map((q) => ({
    title: q,
    description: '',
    pieces: [
      { slot: 'top' as const, type: 'sweater' as const, query: `pulli-${q}`, maxPrice: null },
      { slot: 'bottom' as const, type: 'trousers' as const, query: `hose-${q}`, maxPrice: null },
      { slot: 'shoes' as const, type: 'sneakers' as const, query: `schuh-${q}`, maxPrice: null },
    ],
  }));
  const searched: string[] = [];
  const checked: string[] = [];
  let release: () => void = () => {};
  const slowShoes = new Promise<void>((r) => (release = r));
  let firstCall = true;
  const provider: ProductProvider = {
    id: 'channel3',
    async search(q) {
      searched.push(q.text ?? '');
      return Array.from({ length: 6 }, (_, i) => toProduct(c3(`${q.slot}-${q.text}-${i}`, {}, 50), q)!);
    },
    async pickPhotos(products) {
      checked.push(...products.map((p) => p.id));
      // die erste Prüfung ist die des Vorlaufs: sie dauert, bis wir sie freigeben
      if (firstCall) {
        firstCall = false;
        await slowShoes;
      }
      return new Map(products.map((p) => [p.id, p.imageUrl ?? null]));
    },
  };
  const request = { ...defaultRequest(), gender: 'men' as const };
  const pre = prefetchShoes(request, provider);
  const preChecked = new Set<string>();
  const done = fulfillPlans(plans, { request, provider, locale: 'de', generatedBy: 'demo', prefetchedShoes: pre });
  await new Promise((r) => setTimeout(r, 20));
  // Schuh-Prüfung des Vorlaufs hängt noch – trotzdem sind Pullover und Hosen schon gesucht und in der Prüfung
  expect(searched).toEqual(expect.arrayContaining(['pulli-a', 'hose-c']));
  expect(checked.some((id) => id.startsWith('c3-top-'))).toBe(true);
  (await pre)!.checking.forEach((id) => preChecked.add(id));
  release();
  const outfits = await done;
  // kein Vorlauf-Schuh wurde doppelt geprüft
  expect(checked.filter((id) => preChecked.has(id))).toHaveLength(preChecked.size);
  expect(outfits).toHaveLength(3);
  outfits.forEach((o) => expect(o.items.some((p) => p.slot === 'shoes')).toBe(true));
});

describe('Farb-Harmonie beim Zusammenstellen', () => {
  it('nimmt keine Hose, deren Farbe sich mit dem Oberteil beißt, wenn unter den ersten 3 eine passende ist', async () => {
    const plans = [
      {
        title: 'Look',
        description: '',
        pieces: [
          { slot: 'top' as const, type: 'sweater' as const, query: 'pulli', maxPrice: null },
          { slot: 'bottom' as const, type: 'trousers' as const, query: 'hose', maxPrice: null },
        ],
      },
    ];
    const hexes: Record<string, string[]> = { top: ['#C0392B'], bottom: ['#2E8B57', '#1F2A44', '#E5D9C3'] };
    const provider: ProductProvider = {
      id: 'channel3',
      async search(q) {
        return hexes[q.slot].map((hex, i) => toProduct(c3(`${q.slot}-${i}`, { colors: [{ hex, percentage: 90 }] }, 50), q)!);
      },
      async pickPhotos(products) {
        return new Map(products.map((p) => [p.id, p.imageUrl ?? null]));
      },
    };
    // nur Oberteil + Hose gewünscht (Schuhe sind sonst Pflicht)
    const request = { ...defaultRequest(), gender: 'men' as const, slots: ['top' as const, 'bottom' as const] };
    const outfits = await fulfillPlans(plans, { request, provider, locale: 'de', generatedBy: 'demo' });
    const bottom = outfits[0].items.find((p) => p.slot === 'bottom');
    expect(bottom?.colorHex).toBe('#1F2A44');
  });
});
