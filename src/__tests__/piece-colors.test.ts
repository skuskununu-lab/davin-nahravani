/**
 * Farben und Merkmale der Teile (Davin 25.12., Phase 3 und 4). Farbwerte und Anteile wie in der echten Shop-Suche:
 * Anteile von 0 bis 1.
 * @jest-environment node
 */
import { COLORS } from '@/data/catalog';
import { nearestColorId, pieceColors } from '@/data/colorId';
import { PREF_COLORS } from '@/data/options';
import { toProduct, type C3Product } from '@/services/products/channel3.server';
import { pieceScore, traitsOf } from '@/services/products/styleScore';
import type { ProductQuery } from '@/services/products/types';
import { byPlannedColor, colorIdsOf, hitsNoGoColor } from '@/services/products/userRules';
import { normalizeRequest, defaultRequest, emptyPreferences } from '@/services/types';

const query: ProductQuery = { gender: 'men', slot: 'top', type: 'sweater' };
const shop = (patch: Partial<C3Product> = {}, q: ProductQuery = query) =>
  toProduct(
    {
      id: 'x',
      title: 'Pullover',
      brands: [{ name: 'Marke' }],
      images: [{ url: 'https://img.example/x.jpg', is_main_image: true, shot_type: 'hero' }],
      gender: 'male',
      offers: [
        { url: 'https://shop.example/x', domain: 'shop.example', price: { price: 50, currency: 'EUR' }, availability: 'InStock' },
      ],
      ...patch,
    },
    q,
  )!;
const photo = (...colors: [string, number][]) => colors.map(([hex, percentage]) => ({ hex, percentage }));

describe('Farben auseinanderhalten', () => {
  it('jede Farbe der Auswahl erkennt sich selbst, und jede lässt sich antippen', () => {
    Object.values(COLORS).forEach((c) => expect([c.id, nearestColorId(c.hex)]).toEqual([c.id, c.id]));
    expect([...PREF_COLORS].sort()).toEqual(Object.keys(COLORS).sort());
  });

  it('die Paare aus Davins Auftrag', () => {
    const cases: [string, string][] = [
      ['#17151a', 'black'],
      ['#3a2a20', 'brown'],
      ['#d9c7a8', 'beige'],
      ['#f1e9d8', 'cream'],
      ['#1d2a44', 'navy'],
      ['#8f8f92', 'grey'],
      ['#45464a', 'charcoal'],
      ['#5a1a27', 'burgundy'],
      ['#c4161c', 'red'],
      ['#55613a', 'olive'],
      ['#b8a983', 'khaki'],
      ['#b98650', 'camel'],
      ['#f4f4f2', 'white'],
    ];
    cases.forEach(([hex, id]) => expect([hex, nearestColorId(hex)]).toEqual([hex, id]));
  });

  it('der Shop-Text hilft, wenn das Foto mehrdeutig ist, aber nicht dagegen', () => {
    // fast schwarz fotografiert, laut Text dunkelbraun
    expect(pieceColors([{ hex: '#201c1b', share: 0.9 }], ['brown']).ids[0]).toBe('brown');
    // die genannte Farbe ist kleiner als der Hintergrund oder die andere Kleidung
    expect(pieceColors([{ hex: '#e5e8eb', share: 0.6 }, { hex: '#1d2a44', share: 0.3 }], ['navy'])).toMatchObject({
      ids: ['navy', 'white'],
      hex: '#1d2a44',
    });
    // „Red Wing“ ist eine Marke
    expect(shop({ title: 'Red Wing Boots', colors: photo(['#57372b', 1]) }, { ...query, slot: 'shoes', type: 'boots' }).colorIds).toEqual([
      'brown',
    ]);
  });

  it('die Farbe des Hintergrunds gehört nicht zum Teil', () => {
    const p = shop({
      images: [
        { url: 'https://img.example/x.jpg', is_main_image: true, shot_type: 'hero', alt_text: 'Brown sweater on a white background' },
      ],
      colors: photo(['#231c19', 0.9]),
    });
    expect(p.colorIds).toEqual(['brown']);
    expect(p.colorName.de).toBe('Braun');
  });
});

describe('Bild-Beschreibung: nur die Worte zu diesem Teil zählen', () => {
  const ids = (alt_text: string, hex: string, slot: ProductQuery['slot'], type: string) =>
    shop({ title: 'Michigan', colors: photo([hex, 1]), ...alt(alt_text) }, { gender: 'men', slot, type } as ProductQuery).colorIds;
  it('die Farbe der anderen Kleidung gehört nicht zum Teil', () => {
    // auf dem Foto ist am meisten Schwarz zu sehen, die Jacke ist braun
    const text = 'Male model wearing a brown suede jacket and black trousers.';
    expect(ids(text, '#17151a', 'outer', 'jacket')).toEqual(['brown']);
    expect(ids(text, '#17151a', 'bottom', 'trousers')).toEqual(['black']);
    expect(ids('Woman standing in a cream top and black lace skirt.', '#57372b', 'bottom', 'skirt')?.[0]).toBe('black');
    expect(ids('Zip jacket in navy with a white shirt', '#17151a', 'outer', 'jacket')?.[0]).toBe('navy');
  });
  it('jede genannte Farbe des Teils zählt für die No-Go-Farben', () => {
    expect(ids('Man wearing a black and white track jacket, red cap', '#17151a', 'outer', 'jacket')).toEqual(['black', 'white']);
  });
});

describe('No-Go-Farbe Rot', () => {
  const red = (patch: Partial<C3Product>) => hitsNoGoColor(shop(patch), ['red']);
  it('rot, rot gemustert oder mit deutlich roter zweiter Farbe: raus', () => {
    expect(red({ colors: photo(['#c4161c', 0.9]) })).toBe(true);
    expect(red({ colors: photo(['#f4f4f2', 0.7], ['#c4161c', 0.2]) })).toBe(true);
    expect(red({ title: 'Red checked sweater', colors: photo(['#17151a', 0.9]) })).toBe(true);
    // der Shop nennt Rot, auf dem Foto ist wenig davon zu sehen
    expect(red({ title: 'Striped sweater', colors: photo(['#1d2a44', 0.8], ['#c4161c', 0.08]), ...alt('Navy and red striped sweater') })).toBe(
      true,
    );
  });
  it('kleine Details, Schatten und Bordeaux: okay', () => {
    expect(red({ colors: photo(['#f4f4f2', 0.9], ['#c4161c', 0.04]) })).toBe(false);
    expect(red({ title: 'Pullover mit rotem Logo', colors: photo(['#17151a', 0.9]) })).toBe(false);
    expect(red({ colors: photo(['#5a1a27', 0.9]) })).toBe(false);
    expect(red({ title: 'Red Wing Hemd', colors: photo(['#57372b', 1]) })).toBe(false);
    // Falten: dieselbe Farbe, nur dunkler
    expect(hitsNoGoColor(shop({ colors: photo(['#9a9a9c', 0.6], ['#707072', 0.35]) }), ['charcoal'])).toBe(false);
  });
  it('mehr als zwölf Farben gehen nicht verloren', () => {
    const avoidColors = PREF_COLORS.slice(0, 20);
    const r = normalizeRequest({ ...defaultRequest(), preferences: { ...emptyPreferences(), avoidColors } });
    expect(r.preferences!.avoidColors).toEqual(avoidColors);
  });
});
const alt = (alt_text: string): Partial<C3Product> => ({
  images: [{ url: 'https://img.example/x.jpg', is_main_image: true, shot_type: 'hero', alt_text }],
});

it('geplante Farbe: genau vor nah verwandt vor falsch', () => {
  const [beige, cream, black] = ['#d9c7a8', '#f1e9d8', '#17151a'].map((hex, i) => ({ ...shop({ colors: photo([hex, 1]) }), id: `${i}` }));
  const query = "men's beige knit sweater";
  expect(byPlannedColor([black, cream, beige], query)).toEqual([beige, cream, black]);
  const points = [beige, cream, black].map((p) => pieceScore(p, { type: 'sweater', query }, { temperature: null } as never));
  expect(points[0]).toBeGreaterThan(points[1]);
  expect(points[1]).toBeGreaterThan(points[2]);
  // eigene Teile haben nur eine Farbe
  expect(colorIdsOf({ colorHex: COLORS.navy.hex })).toEqual(['navy']);
});

describe('Merkmale aus dem Shop-Katalog', () => {
  const traits = (structured_attributes: C3Product['structured_attributes'], patch: Partial<C3Product> = {}, q = query) =>
    traitsOf(shop({ structured_attributes, ...patch }, q));
  it('Schnitt, Muster, Material und Sport', () => {
    expect(traits({ 'top-fit': ['Oversized'], pattern: ['Striped'], fabric: ['Velvet', 'Cotton'] }).sort()).toEqual([
      'oversized',
      'striped',
      'velvet',
    ]);
    const pants: ProductQuery = { gender: 'men', slot: 'bottom', type: 'trousers' };
    expect(traits({ fit: ['Slim'], 'front-style': ['Single pleat'] }, { title: 'Hose' }, pants).sort()).toEqual(['pleated', 'slim']);
    expect(traits({ activity: ['Training'] }, { title: 'Hose' }, pants)).toEqual(['sporty']);
  });
  it('rät nichts: ohne Angabe, bei Widerspruch und bei Schuhsohlen bleibt es offen', () => {
    expect(traits(null)).toEqual([]);
    expect(traits({ pattern: ['Solid', 'Striped'], 'top-fit': ['Regular'], activity: ['Universal', 'Walking'] })).toEqual([]);
    expect(traits({ 'top-fit': ['Slim', 'Oversized'] })).toEqual([]);
    // der Name geht vor
    expect(traits({ 'top-fit': ['Slim'] }, { title: 'Oversized Pullover' })).toEqual(['oversized']);
    const shoes: ProductQuery = { gender: 'men', slot: 'shoes', type: 'boots' };
    expect(traits({ pattern: ['Logo', 'Text'], fabric: ['Leather'], 'boot-style': ['Cowboy'] }, { title: 'Boots' }, shoes)).toEqual(['western']);
  });
});
