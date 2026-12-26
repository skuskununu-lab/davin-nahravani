/**
 * Davin 25.12.: „ich schicke manchmal Outfits rein und dann kommen Sachen in leicht anderem Stil und das geht nicht.“
 * Der Stil aus Fotos oder eigenen Worten hält bei Suche, Auswahl, Schuhen und Ersatzteilen. Ohne KI-Aufruf.
 * @jest-environment node
 */
import { askStylist } from '@/services/ai';
import { alternativesFor } from '@/services/ai/engine';
import { buildSystemPrompt, buildUserText, finishPlan, guideFor } from '@/services/ai/claude-stylist.server';
import { demoProvider } from '@/services/products';
import { believablePrice, budgetSplit } from '@/services/products/budget';
import { toProduct } from '@/services/products/channel3.server';
import { fulfillInBudget, fulfillPlans, normalizePieces, shapeFound } from '@/services/products/fulfill';
import { plainText, shorterText } from '@/services/products/shopText';
import { byStyle } from '@/services/products/styleScore';
import type { ProductQuery } from '@/services/products/types';
import { colorsInText, hitsNoGoColor } from '@/services/products/userRules';
import { GARMENTS } from '@/data/garments';
import { learnFromSave } from '@/services/taste';
import { defaultRequest, emptyTaste, type GarmentType, type Outfit, type Product } from '@/services/types';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/services/products/fulfill', () => {
  const real = jest.requireActual('@/services/products/fulfill');
  return { ...real, fulfillInBudget: jest.fn(real.fulfillInBudget) };
});

const request = { ...defaultRequest(), gender: 'men' as const, temperature: null };
const images = [{ base64: 'AAAA', mimeType: 'image/png' as const }];
let brands = 0;
const item = (type: GarmentType, name: string, price = 100, more: Partial<Product> = {}) =>
  ({
    id: name,
    slot: GARMENTS[type].slot,
    type,
    gender: 'men',
    name: { de: name, en: name },
    // eigene Marke, sonst gilt es als dasselbe Teil (samePiece.ts)
    brand: `Marke ${'abcdefghijklmnopqrstuvwxyz'[brands++ % 26]}${'xyz'[brands % 3]}`,
    colorHex: '#111111',
    colorName: { de: 'Schwarz', en: 'Black' },
    fabrics: [],
    styles: [],
    occasions: [],
    tier: 'mid',
    price,
    source: 'live',
    url: `https://shop.example/${encodeURIComponent(name)}`,
    imageUrl: `https://img.example/${encodeURIComponent(name)}.jpg`,
    ...more,
  }) as unknown as Product;

describe('Suchtexte', () => {
  it('die KI schreibt sie auf Englisch, die Beispiele auch', () => {
    [
      buildSystemPrompt('de'),
      buildSystemPrompt('de', guideFor({ locale: 'de', request, images }, request, 'STYLE: Goth')),
    ].forEach((p) => {
      expect(p).toContain('The search text is always in English');
      expect(p).not.toMatch(/"(?:Herren|Damen)/);
    });
  });
  it('der zweite Versuch behält Material und Schnitt, erst danach zählt nur die Art', () => {
    expect(plainText('men', 'coat')).toBe("men's coat");
    expect(plainText('women', 'shirt')).toBe("women's blouse");
    expect(shorterText("men's black studded leather biker jacket with fringes", 'men', 'jacket')).toBe(
      "men's studded leather biker jacket",
    );
    expect(shorterText("men's Fendi dark brown suede jacket", 'men', 'jacket')).toBe("men's suede jacket");
    expect(shorterText("men's black suede Chelsea boots", 'men', 'boots')).toBe("men's suede Chelsea boots");
    // nichts mehr zum Weglassen, oder ein alter deutscher Text
    expect(shorterText("men's leather jacket", 'men', 'jacket')).toBe(plainText('men', 'jacket'));
    expect(shorterText('Herren Lederjacke schwarz', 'men', 'jacket')).toBe(plainText('men', 'jacket'));
  });
  it.each([
    ["men's dark blue wool coat", ['navy']],
    ["men's dark grey trousers", ['charcoal']],
    ["women's tan suede boots", ['camel']],
    ["women's maroon velvet skirt", ['burgundy']],
    ["women's wine red velvet skirt", ['burgundy']],
    ["men's olive green parka", ['olive']],
    ["women's green dress", ['green']],
    ["men's navy blue suit", ['navy']],
    ["women's burgundy red dress", ['burgundy']],
    ["men's sky blue shirt", ['sky']],
    ["men's charcoal grey coat", ['charcoal']],
    ["men's khaki green parka", ['khaki']],
  ])('versteht die englische Farbe: „%s“', (text, colors) => {
    expect(colorsInText(text)).toEqual(colors);
  });
  it('Grau als No-Go gilt weiter auch für „dark grey“', () => {
    expect(hitsNoGoColor(item('trousers', 'Dark Grey Trousers'), ['grey'])).toBe(true);
  });
  // Mac-Prüfung 25.12.: „mach es günstiger“ schaltete die strengen Stil-Regeln ein
  it.each([
    ['nur eine Nachricht', { message: 'mach es günstiger' }, false],
    ['Anlass in der Nachricht', { message: 'Outfit fürs Büro' }, false],
    ['Fotos', { images }, true],
    ['Fotos und Nachricht', { images, message: 'mach es günstiger' }, true],
    ['eigene Stil-Worte im Formular', { request: { ...request, styleText: 'Goth' } }, true],
  ])('genau dieser Stil gilt nur bei Fotos und Stil-Worten: %s', async (_, over, exactStyle) => {
    const body = { locale: 'de' as const, request, ...over };
    const answer = { mode: 'gemini', products: 'channel3', reply: '', outfits: [], suggestions: [] };
    const realFetch = global.fetch;
    global.fetch = (async () =>
      Response.json({ ...answer, request: body.request, deferred: { plans: [], usePlanText: true } })) as typeof fetch;
    await askStylist(body).finally(() => (global.fetch = realFetch));
    expect(jest.mocked(fulfillInBudget).mock.lastCall![1]).toMatchObject({ ownStyle: true, exactStyle });
  });
});

describe('Auswahl', () => {
  const studded = item('jacket', 'Studded Leather Biker Jacket', 320);
  const plain = item('jacket', 'Black Leather Jacket', 200);
  const wanted = { type: 'jacket' as const, query: "men's black studded leather biker jacket", aimPrice: 160 };

  it('die Einzelheiten vom Foto gehen vor dem Wunschpreis', () => {
    const first = (exactStyle: boolean) => byStyle([plain, studded], { ...wanted, aimPrice: 90, exactStyle }, request)[0];
    expect(first(true)).toBe(studded);
    expect(first(false)).toBe(plain);
  });

  it('Stil-Wörter aus dem ersten Satz der Beschreibung zählen, Muster und Werbung daraus nicht', () => {
    const seen = (description: string) =>
      toProduct(
        {
          id: 'x',
          title: 'Ronnet Jacket',
          description,
          images: [{ url: 'https://img.example/x.jpg', is_main_image: true, shot_type: 'hero', alt_text: 'Black jacket' }],
          offers: [
            {
              url: 'https://shop.example/x',
              domain: 'shop.example',
              price: { price: 300, currency: 'EUR' },
              availability: 'InStock',
            },
          ],
        } as never,
        { gender: 'men', slot: 'outer', type: 'jacket' },
      )!.seen;
    expect(seen('A black leather biker jacket featuring push stud closure. Wear it with suede boots.')).toEqual([
      'leather',
      'biker',
    ]);
    expect(seen('A sporty jacket with a striped lining, please check your size. Real leather.')).toBeUndefined();
  });

  it('gelernte Vorlieben ziehen nicht vom Foto weg', () => {
    const liked = item('jacket', 'Leather Biker Jacket', 160, { brand: 'Lieblingsmarke' });
    let taste = emptyTaste();
    for (let i = 0; i < 6; i++) taste = learnFromSave(taste, [liked]);
    const other = item('jacket', 'Leather Biker Jacket black', 160);
    const first = (exactStyle: boolean) => byStyle([other, liked], { ...wanted, exactStyle }, request, taste)[0];
    expect(first(false)).toBe(liked);
    expect(first(true)).toBe(other);
  });

  it('auch der Plan-Text für die KI bleibt frei davon, und die Knöpfe zählen neben Fotos nicht', async () => {
    const taste = learnFromSave(emptyTaste(), [plain]);
    expect(buildUserText({ locale: 'de', request, taste }, request)).toContain('Learned taste');
    expect(buildUserText({ locale: 'de', request, taste, images }, request)).not.toContain('Learned taste');
    const chosen = { ...request, styles: ['oldmoney' as const] };
    const res = await finishPlan(
      {
        style: 'something nobody knows',
        outfits: [{ title: 'A', description: '', pieces: [{ type: 'jacket', query: 'x', maxPrice: null }] }],
      } as never,
      { locale: 'de', request: chosen, images },
      chosen,
      { ...demoProvider, defer: true },
      'gemini',
    );
    expect(res.deferred!.plans[0]).not.toHaveProperty('style');
  });

  it('die Tausch-Liste zeigt zuerst Teile im gleichen Stil', () => {
    const others = [item('tshirt', 'Black T-Shirt'), item('jeans', 'Black Jeans'), item('boots', 'Black Boots')];
    const swaps = [plain, item('jacket', 'Studded Leather Jacket black', 200)];
    const outfit = { id: 'o', items: [studded, ...others], request, options: { outer: swaps } } as unknown as Outfit;
    expect(alternativesFor(studded, outfit)[0]).toBe(swaps[1]);
  });
});

/** ein Look, Suche und Foto-Prüfung nachgebaut: `view` = Kennzeichen am Foto (s. types.ts) */
async function look(exactStyle: boolean, found: (q: ProductQuery) => Product[], view: Record<string, string | null> = {}) {
  const asked: ProductQuery[] = [];
  const plan = {
    title: 'Goth',
    description: '',
    pieces: [
      { slot: 'top', type: 'tshirt', query: "men's black band t-shirt", maxPrice: null },
      { slot: 'bottom', type: 'jeans', query: "men's black skinny jeans", maxPrice: null },
      { slot: 'shoes', type: 'boots', query: "men's black leather platform boots with buckles", maxPrice: null },
    ],
  };
  const out = await fulfillPlans([plan] as never, {
    request,
    exactStyle,
    locale: 'de',
    generatedBy: 'gemini',
    provider: {
      id: 'channel3',
      search: async (q: ProductQuery) => {
        asked.push(q);
        return found(q);
      },
      pickPhotos: async (list: Product[]) =>
        new Map(list.map((p) => [p.id, p.name.de in view ? view[p.name.de] : `https://img.example/${p.id}.jpg`])),
    } as never,
  });
  return { shoes: out[0]?.items.find((p) => p.slot === 'shoes'), asked: asked.filter((q) => q.slot === 'shoes') };
}

describe('Schuhe', () => {
  const clothes = (q: ProductQuery) => (q.slot === 'shoes' ? null : [item(q.type!, `Black ${q.type}`)]);

  it('fehlen passende, sucht die App zuerst weitere der geplanten Art, dann eine andere', async () => {
    const extra = async (exactStyle: boolean) => (await look(exactStyle, (q) => clothes(q) ?? [])).asked.map((q) => q.text);
    expect((await extra(true)).slice(-2)).toEqual(["men's leather platform boots", "men's sneakers"]);
    expect((await extra(false)).slice(-2)).toEqual(["men's sneakers", "men's Chelsea boots"]);
  });

  // Mac-Prüfung 25.12.: dann kam gar kein Outfit
  it.each([
    [3, true],
    [60, true],
    [60, false],
  ])(
    'kein Stiefel-Foto passt (%i Stiefel, genauer Stil %s): ein Paar einer anderen Art statt keinem Outfit',
    async (n, exact) => {
      const boots = Array.from({ length: n }, (_, i) => item('boots', `Boots ${i}`, 100, { brand: `Stiefel${i}` }));
      const sneaker = item('sneakers', 'Black Sneakers', 100, { type: 'sneakers' });
      const found = (q: ProductQuery) => clothes(q) ?? (q.type === 'sneakers' ? [sneaker] : boots);
      const bad = Object.fromEntries(boots.map((p) => [p.name.de, null]));
      expect((await look(exact, found, bad)).shoes?.name.de).toBe(sneaker.name.de);
    },
  );

  it('auch ein Oberteil: findet der einfachere Text nur abgelehnte Teile, zählt zuletzt nur die Art', async () => {
    const boots = item('boots', 'Leather Platform Boots black');
    const [band, basic] = [item('tshirt', 'Band T-Shirt'), item('tshirt', 'Black T-Shirt')];
    const found = (q: ProductQuery) =>
      q.slot === 'shoes' ? [boots] : q.type === 'tshirt' ? [q.text === plainText('men', 'tshirt') ? basic : band] : clothes(q)!;
    expect((await look(true, found, { [band.name.de]: null })).shoes?.name.de).toBe(boots.name.de);
  });

  it('Stiefel zum Stiefel-Look: kein Sneaker, nur weil er gerader von vorne zu sehen ist', async () => {
    const boots = item('boots', 'Leather Platform Boots black');
    const sneaker = item('sneakers', 'Black Sneakers', 100, { type: 'sneakers' });
    const angled = { [boots.name.de]: `https://img.example/b.jpg#schraeg-45` };
    const found = (q: ProductQuery) => clothes(q) ?? (q.type === 'sneakers' ? [sneaker] : [boots]);
    expect((await look(true, found, angled)).shoes?.name.de).toBe(boots.name.de);
  });
});

describe('sehr teure Outfits (Davin 25.12.: „15.000 bis 30.000 €, auch ohne Schmuck“)', () => {
  it('der Mantel trägt, was die anderen Teile nicht kosten können; kleine Budgets bleiben wie vorher', () => {
    const slots = ['outer', 'top', 'bottom', 'shoes'] as const;
    expect(budgetSplit([...slots], 30000)).toEqual({ outer: 20300, top: 5000, bottom: 2200, shoes: 2500 });
    expect(budgetSplit([...slots], 900)).toEqual({ outer: 320, top: 180, bottom: 180, shoes: 220 });
  });
  it('die KI erfährt es nur, wenn keine Uhr und kein Schmuck kommt', () => {
    const avoid = {
      notes: '',
      likeColors: [],
      avoidColors: [],
      likeTypes: [],
      avoidTypes: ['watch', 'jewelry', 'bag'],
      likeBrands: [],
    };
    const text = (over: object) => {
      const r = { ...request, maxBudget: 30000, ...over };
      return buildUserText({ locale: 'de', request: r }, r);
    };
    expect(text({ preferences: avoid })).toContain('the coat or jacket carries the budget');
    expect(text({ preferences: avoid })).toContain('about 20300 €');
    expect(text({})).not.toContain('carries the budget: plan one');
    expect(text({ slots: ['top', 'bottom', 'shoes'] })).not.toContain('carries the budget: plan one');
    expect(text({ preferences: avoid, maxBudget: 3000 })).not.toContain('carries the budget: plan one');
  });
  it('mit Uhr, Schmuck oder Tasche trägt nicht der Mantel, auch unter 15.000 €', () => {
    const coat = (accessory: GarmentType) => {
      const types: GarmentType[] = ['coat', 'sweater', 'trousers', 'loafers', accessory];
      const pieces = types.map((type) => ({ slot: GARMENTS[type].slot, type, query: type, maxPrice: null }));
      return normalizePieces({ title: '', description: '', pieces }, { request: { ...request, maxBudget: 10000 } })[0];
    };
    // so viel wie nach den festen Anteilen (32 von 104), angepeilt werden 92 %
    expect(coat('watch')).toMatchObject({ aimPrice: 2831, maxPrice: 4615 });
    expect(coat('scarf').aimPrice).toBeGreaterThan(2831);
  });
  it('über 2.500 € zählt auch ein Haus oder ein seltener Stoff im Namen (Vintage-Läden)', () => {
    const ok = (brand: string, name: string) => believablePrice(item('coat', name, 6000, { brand }));
    expect(ok('Vestiaire Collective', 'Loro Piana cashmere coat')).toBe(true);
    expect(ok('Loropiana', 'Coat')).toBe(true);
    expect(ok('', 'Vintage mink coat')).toBe(true);
    expect(ok('1stDibs', 'Vicuña coat')).toBe(true);
    expect(ok('Vintage', 'Faux mink coat')).toBe(false);
    expect(ok('Vintage', 'Wool coat')).toBe(false);
  });
  it('falsche Preise aus dem Katalog fallen raus, echte Luxus-Teile bleiben', () => {
    const at = (brand: string, price: number, type: GarmentType = 'coat') => item(type, `${brand} ${price}`, price, { brand });
    const list = [
      at('Odlo', 12595),
      at('InWear', 12498),
      at('Gucci', 16072025),
      at('Fendi', 35000),
      at('ALAÏA', 9800),
      at('Dolce & Gabbana', 15500),
      at("Tod's", 2900),
      at('Odlo', 250),
    ];
    const kept = shapeFound(list, 'outer', 'coat', request, null).map((p) => `${p.brand} ${p.price}`);
    expect(kept).toEqual(['Fendi 35000', 'ALAÏA 9800', 'Dolce & Gabbana 15500', "Tod's 2900", 'Odlo 250']);
    // Uhren und Schmuck kosten bei vielen Marken so viel
    expect(believablePrice(at('Patek Philippe', 430000, 'watch'))).toBe(true);
  });
});
