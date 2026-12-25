/**
 * Davin 25.12.: „ich schicke manchmal Outfits rein und dann kommen Sachen in leicht anderem Stil und das geht nicht.“
 * Der Stil aus Fotos oder eigenen Worten hält bei Suche, Auswahl, Schuhen und Ersatzteilen. Ohne KI-Aufruf.
 * @jest-environment node
 */
import { alternativesFor } from '@/services/ai/engine';
import { buildSystemPrompt, buildUserText, finishPlan, guideFor } from '@/services/ai/claude-stylist.server';
import { demoProvider } from '@/services/products';
import { believablePrice, budgetSplit } from '@/services/products/budget';
import { toProduct } from '@/services/products/channel3.server';
import { fulfillPlans, shapeFound } from '@/services/products/fulfill';
import { plainText, shorterText } from '@/services/products/shopText';
import { byStyle } from '@/services/products/styleScore';
import type { ProductQuery } from '@/services/products/types';
import { colorsInText } from '@/services/products/userRules';
import { GARMENTS } from '@/data/garments';
import { learnFromSave } from '@/services/taste';
import { defaultRequest, emptyTaste, type GarmentType, type Outfit, type Product } from '@/services/types';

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
  ])('versteht die englische Farbe: „%s“', (text, colors) => {
    expect(colorsInText(text)).toEqual(colors);
  });
});

describe('Auswahl', () => {
  const studded = item('jacket', 'Studded Leather Biker Jacket', 320);
  const plain = item('jacket', 'Black Leather Jacket', 200);
  const wanted = { type: 'jacket' as const, query: "men's black studded leather biker jacket", aimPrice: 160 };

  it('die Einzelheiten vom Foto gehen vor dem Wunschpreis', () => {
    const first = (ownStyle: boolean) => byStyle([plain, studded], { ...wanted, aimPrice: 90, ownStyle }, request)[0];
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
    const first = (ownStyle: boolean) => byStyle([other, liked], { ...wanted, ownStyle }, request, taste)[0];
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
async function look(ownStyle: boolean, found: (q: ProductQuery) => Product[], view: Record<string, string | null> = {}) {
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
    ownStyle,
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

  it('fehlen passende, sucht die App zuerst weitere der geplanten Art', async () => {
    const extra = async (ownStyle: boolean) => (await look(ownStyle, (q) => clothes(q) ?? [])).asked.map((q) => q.text);
    const own = await extra(true);
    expect(own).toContain("men's leather platform boots");
    expect(own.join()).not.toMatch(/sneakers|loafers/);
    expect((await extra(false)).join()).toMatch(/sneakers|loafers/);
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
