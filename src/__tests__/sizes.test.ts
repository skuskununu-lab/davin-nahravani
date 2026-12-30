/**
 * Größen und Ausverkauftes (Davin 24.12.: „es sollen keine ausverkauften Artikel mehr vorgeschlagen werden … immer nur
 * die Artikel, die auch in den Größen vorhanden sind, die man haben möchte“). Die Bezeichnungen sind echte Shop-Angaben.
 */
import { alternativesFor } from '@/services/ai/engine';
import { buildUserText } from '@/services/ai/claude-stylist.server';
import { clearFreshCache, refreshProducts, toProduct } from '@/services/products/channel3.server';
import { applyFresh } from '@/services/products/fresh';
import { shapeFound } from '@/services/products/fulfill';
import { wrongKind } from '@/services/products/pieceKind';
import { appSizes, inSize, kidsSizes, shopSizes, wishedSize, type ShopSize } from '@/services/products/sizes';
import { pieceScore } from '@/services/products/styleScore';
import { resetSubrequests } from '@/services/subrequests.server';
import { defaultRequest, normalizeRequest, type Outfit, type Product } from '@/services/types';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

/** „-M“ = ausverkauft */
const sizes = (text: string): ShopSize[] => text.split(' , ').map((l) => [l.replace(/^-/, ''), !l.startsWith('-')]);
const men = (slot: Product['slot'], text: string) => appSizes({ slot, gender: 'men' }, sizes(text));
const women = (slot: Product['slot'], text: string) => appSizes({ slot, gender: 'women' }, sizes(text));

describe('Größen der Shops lesen', () => {
  it('Buchstaben, auch mit Zusatz', () => {
    expect(men('top', '-XS , S , M , L , XL , XXL , -XXXL')).toEqual({ in: ['S', 'M', 'L', 'XL', 'XXL'], out: ['XS', '3XL'] });
    expect(men('outer', '2XL , 3XL , 4XL , 5XL')?.in).toEqual(expect.arrayContaining(['XXL', '3XL']));
    expect(men('top', 'S Small , M Medium , XL Extra large')?.in).toEqual(['S', 'M', 'XL']);
    expect(men('outer', 'XS - Chest 92cm , S - Chest 96cm , -M - Chest 100cm')).toEqual({ in: ['XS', 'S'], out: ['M'] });
    // „L32“ ist die Beinlänge, nicht die Größe L
    expect(men('bottom', 'W32 L32')?.in).not.toContain('L');
  });

  it('Zahlen: Konfektion, Bund in Zoll, Herren und Damen', () => {
    expect(men('outer', '46 , -48 , -50 , 54')).toEqual({ in: ['S', 'XL'], out: ['M', 'L'] });
    expect(men('bottom', '-W28 L30 , W30 L32 , -W32 L32 , W34 L32')).toEqual({ in: ['S', 'L'], out: ['XS', 'M'] });
    expect(men('bottom', '29/32 , 32/32 , 32/34')?.in).toEqual(expect.arrayContaining(['S', 'M']));
    expect(women('top', '34 , 36 , -38 , -40')).toEqual({ in: ['XS', 'S'], out: ['M', 'L'] });
    expect(women('bottom', '26 , 28 , 30')?.in).toEqual(['S', 'M', 'L']);
  });

  it('Schuhe in EU-Größen; halbe Größen passen zu beiden Nachbarn', () => {
    expect(men('shoes', '-41 , 42 , 43')).toEqual({ in: ['42', '43'], out: ['41'] });
    expect(men('shoes', 'US 9 (EU 42.5)')?.in).toEqual(['42', '43']);
    expect(men('shoes', '42 2/3')?.in).toEqual(['43']);
  });

  it('nicht sicher lesbar → keine Aussage', () => {
    expect(men('outer', '9 , 18')).toBeUndefined();
    expect(men('bottom', '36 , 38 , 40 , 42 , 44 , 46 , 48')).toBeUndefined();
    expect(men('shoes', '8 , 8.5 , 9')).toBeUndefined();
    expect(men('accessory', 'S , M')).toBeUndefined();
    expect(shopSizes({ options: [{ name: 'Farbe', values: [{ label: 'M' }] }] })).toBeUndefined();
    expect(shopSizes(null)).toBeUndefined();
  });

  it('Kindergrößen (98 bis 152) erkennen, Herrengrößen nicht', () => {
    expect(kidsSizes(sizes('98 , 104 , 110 , 116 , 122'))).toBe(true);
    expect(kidsSizes(sizes('44 , 46 , 48 , 50 , 52 , 54'))).toBe(false);
    expect(kidsSizes(sizes('S , M , L'))).toBe(false);
  });
});

const offer = (extra: Record<string, unknown> = {}) => ({
  url: 'https://shop.example/p',
  domain: 'shop.example',
  price: { price: 50, currency: 'EUR' },
  availability: 'InStock',
  ...extra,
});
const variants = (labels: Record<string, string | null>) => ({
  options: [
    { name: 'Farbe', values: [{ label: 'Blau', exists: true, available: null }] },
    { name: 'Größe', values: Object.entries(labels).map(([label, available]) => ({ label, exists: true, available })) },
  ],
});
const raw = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  title: 'Pullover Wolle',
  brands: [{ id: 'b', name: 'B' }],
  images: [{ url: `https://img.example/${id}`, is_main_image: true, shot_type: 'hero' }],
  offers: [offer()],
  gender: 'male',
  ...extra,
});
const query = { gender: 'men', slot: 'top', type: 'sweater', text: 'Herren Pullover', limit: 30 } as never;

describe('nur sofort Kaufbares', () => {
  it.each(['SoldOut', 'Discontinued', 'PreOrder', 'BackOrder', 'OutOfStock'])('Angebot „%s“ zählt nicht', (availability) => {
    expect(toProduct(raw('x', { offers: [offer({ availability })] }) as never, query)).toBeNull();
  });

  it('letzte Stücke zählen', () => {
    expect(toProduct(raw('x', { offers: [offer({ availability: 'LimitedAvailability' })] }) as never, query)).not.toBeNull();
  });

  it('Angebot lieferbar, aber keine Größe mehr da → ausverkauft; sonst kommen die Größen mit', async () => {
    resetSubrequests();
    clearFreshCache();
    const answers: Record<string, unknown> = {
      a: raw('a', { variants: variants({ S: 'OutOfStock', M: 'SoldOut' }) }),
      b: raw('b', { variants: variants({ S: 'InStock', M: 'OutOfStock' }) }),
    };
    const fetchImpl = (async (url: string) => Response.json(answers[/products\/(\w+)/.exec(url)![1]])) as never;
    const [a, b] = await refreshProducts(['c3-a', 'c3-b'], { apiKey: 'k', fetchImpl });
    expect(a.status).toBe('soldout');
    expect(b).toMatchObject({ status: 'ok', sizes: [['S', true], ['M', false]] });
    expect(applyFresh({ id: 'c3-b', slot: 'top', gender: 'men' } as Product, b as never).sizes).toEqual({ in: ['S'], out: ['M'] });
  });

  it('Suche: Kinderteile fallen weg, Größen stehen am Teil', () => {
    expect(toProduct(raw('k', { variants: variants({ 98: null, 104: null, 110: null }) }) as never, query)).toBeNull();
    expect(toProduct(raw('m', { variants: variants({ S: null, M: null }) }) as never, query)?.sizes?.in).toEqual(['S', 'M']);
  });
});

const piece = (id: string, sizesOf?: Product['sizes'], extra: Partial<Product> = {}) =>
  ({
    id, slot: 'top', type: 'sweater', name: { de: 'Pullover', en: 'Sweater' }, brand: 'B', source: 'channel3', gender: 'men',
    price: 50, currency: 'EUR', colorHex: '#222222', colorName: { de: 'Schwarz', en: 'Black' }, fabrics: [], styles: [],
    formality: 3, ...(sizesOf ? { sizes: sizesOf } : {}), ...extra,
  }) as unknown as Product;

describe('nur in der eigenen Größe', () => {
  const wish = { ...defaultRequest(), gender: 'men' as const, size: 'M' as const, shoeSize: 42 };

  it('gewünschte Größe je Teil: Schuhe haben ihre eigene, Mützen keine, Marken-Größe geht vor', () => {
    expect(wishedSize({ slot: 'top', brand: 'B' }, wish)).toBe('M');
    expect(wishedSize({ slot: 'shoes', brand: 'B' }, wish)).toBe('42');
    expect(wishedSize({ slot: 'head', brand: 'B' }, wish)).toBeNull();
    const own = normalizeRequest({ ...wish, preferences: { brandSizes: { zara: 'L' } } as never });
    expect(wishedSize({ slot: 'top', brand: 'Zara' }, own)).toBe('L');
  });

  it('ohne eingestellte Größe oder ohne Angabe im Shop wird nichts ausgeschlossen', () => {
    expect(inSize(piece('a', { in: ['S'], out: ['M'] }), defaultRequest())).toBeNull();
    expect(inSize(piece('a'), wish)).toBeNull();
    expect(inSize(piece('a', { in: ['S'], out: [] }), wish)).toBe(false);
  });

  it('Suche und Tausch-Liste zeigen nur Teile in der Größe', () => {
    const list = [piece('weg', { in: ['S'], out: ['M'] }), piece('da', { in: ['M'], out: [] }), piece('unbekannt')];
    expect(shapeFound(list, 'top', 'sweater', wish, null).map((p) => p.id)).toEqual(['da', 'unbekannt']);
    const outfit = { id: 'o', items: [piece('jetzt')], options: { top: list }, request: wish } as unknown as Outfit;
    expect(alternativesFor(outfit.items[0], outfit).map((p) => p.id).sort()).toEqual(['da', 'unbekannt']);
  });

  it('Marken-Größen kommen nicht in den KI-Text (gleiche Kosten wie vorher)', () => {
    const request = normalizeRequest({ ...wish, preferences: { notes: 'kein Rot', brandSizes: { zara: 'L' } } as never });
    const text = buildUserText({ request } as never, request);
    expect(text).toContain('kein Rot');
    expect(text).not.toContain('zara');
  });
});

describe('Auswahl passt zur Person', () => {
  it.each(['Karierte Pyjamahose aus Flanell', 'Tartan Pajama Pants', 'Schlafanzughose', 'Lounge Pants Check'])(
    '„%s“ ist keine Hose zum Ausgehen',
    (name) => expect(wrongKind({ name: { de: name, en: name }, slot: 'bottom', type: 'trousers' })).toBe(true),
  );

  it('Shop-Kategorie Schlafkleidung: nur Jogginghose und Sweatshirt bleiben', () => {
    const path = ['apparel-accessories', 'clothing', 'sleepwear-loungewear', 'loungewear'];
    const pants = (name: string) => wrongKind({ name: { de: name, en: name }, slot: 'bottom', type: 'trousers' }, path);
    expect(pants('Flannel Trousers Tartan')).toBe(true);
    expect(pants('Jogginghose Baumwolle')).toBe(false);
  });

  it('Lieblings-Farbe und -Marke aus den Einstellungen zählen bei der Auswahl', () => {
    const wanted = { type: 'sweater' as const, query: 'Herren Pullover' };
    const prefs = { notes: '', likeColors: ['navy'], avoidColors: [], likeBrands: ['COS'] };
    const score = (p: Product) => pieceScore(p, wanted, { temperature: null, preferences: prefs });
    const plain = score(piece('a'));
    expect(score(piece('b', undefined, { colorHex: '#1F2A44' }))).toBeGreaterThan(plain);
    expect(score(piece('c', undefined, { brand: 'Cos' }))).toBeGreaterThan(plain);
  });
});
