/**
 * Idee 2 (Davin 24.12.: „die KIs müssen schlauer sein … in dem Style“): das Stil-Wissen zählt auch beim Aussuchen der
 * Teile, nicht nur beim Planen. Ohne KI-Aufruf.
 * @jest-environment node
 */
import { STYLE_LIBRARY } from '@/data/styleLibrary';
import { hintFor } from '@/data/styleReading';
import { finishPlan } from '@/services/ai/claude-stylist.server';
import { demoProvider } from '@/services/products';
import { normalizePieces } from '@/services/products/fulfill';
import { byStyle, pieceScore } from '@/services/products/styleScore';
import { defaultRequest, type Product } from '@/services/types';

const styleHint = (words: string) => hintFor({ words });
const request = { ...defaultRequest(), gender: 'men' as const, temperature: null };
const jacket = (name: string, more: Partial<Product> = {}) =>
  ({
    id: name,
    slot: 'outer',
    type: 'jacket',
    name: { de: name, en: name },
    brand: 'Marke',
    colorHex: '#111111',
    colorName: { de: 'Schwarz', en: 'Black' },
    fabrics: [],
    price: 100,
    source: 'channel3',
    ...more,
  }) as unknown as Product;

it('liest aus jedem Stil, was typisch ist, was nicht passt und welche Marken dazugehören', () => {
  expect(styleHint('Goth')!.typical).toEqual(expect.arrayContaining(['lace', 'velvet', 'leather']));
  expect(styleHint('Goth')!.brands).toEqual(expect.arrayContaining(['newrock', 'drmartens']));
  expect(styleHint('oldmoney')).toMatchObject({ typical: expect.arrayContaining(['cable']), avoid: ['logo'] });
  // „no logo at all“ heißt: passt nicht
  expect(styleHint('Quiet luxury')!.avoid).toContain('logo');
  expect(styleHint('einfach was Schönes')).toBeUndefined();
  // nichts ist zugleich typisch und unpassend, Marken sind nie ganze Sätze
  STYLE_LIBRARY.forEach((s) => {
    const { typical, avoid, brands } = styleHint(s.name)!;
    expect([s.name, typical.filter((t) => avoid.includes(t))]).toEqual([s.name, []]);
    brands.forEach((b) => expect([s.name, b, b.length < 20]).toEqual([s.name, b, true]));
  });
});

it('nimmt von gleich guten Treffern den, der zum Stil passt', () => {
  const plain = jacket('Jacke schwarz');
  const typical = jacket('Velvet Jacket black');
  const brand = jacket('Jacke in schwarz', { brand: 'Killstar' });
  const query = { type: 'jacket' as const, query: 'Herren Jacke schwarz' };
  const first = (list: Product[], style?: string) => byStyle(list, { ...query, style: style ? styleHint(style) : undefined }, request)[0];
  expect(first([plain, typical])).toBe(plain);
  expect(first([plain, typical], 'Goth')).toBe(typical);
  expect(first([plain, brand], 'Goth')).toBe(brand);
});

it('Unpassendes rutscht nach hinten, fliegt aber nie raus; der Plan der KI geht immer vor', () => {
  const slim = jacket('Slim Fit Jacket black');
  const plain = jacket('Jacket black');
  const style = styleHint('Luxury street');
  const list = byStyle([slim, plain], { type: 'jacket', query: 'Herren Jacke schwarz', style }, request);
  expect(list).toEqual([plain, slim]);
  // hat die KI „slim“ selbst geplant, ist es kein Fehler
  const asked = { type: 'jacket' as const, query: 'Herren Jacke slim fit schwarz' };
  expect(pieceScore(slim, { ...asked, style }, request)).toBe(pieceScore(slim, asked, request));
  // die falsche Farbe wiegt schwerer als jedes typische Merkmal
  const red = jacket('Oversized Suede Jacket', { colorHex: '#C01818', brand: 'Represent' });
  expect(byStyle([red, plain], { type: 'jacket', query: 'Herren Jacke schwarz', style }, request)[0]).toBe(plain);
});

const outfit = (title: string) => ({
  title,
  description: '',
  pieces: [{ type: 'jacket' as const, query: 'Herren Jacke schwarz', maxPrice: null }],
});
const planned = async (body: object, style?: string, titles = ['Look']) => {
  const out = { outfits: titles.map(outfit), ...(style ? { style } : {}) };
  const res = await finishPlan(
    out as never,
    { locale: 'de', request, ...body } as never,
    { ...request, ...(body as { request?: object }).request },
    { ...demoProvider, defer: true },
    'gemini',
  );
  return res.deferred!.plans;
};

it('der Server legt den Stil der Anfrage bei: Fotos vor eigenen Worten vor Knöpfen', async () => {
  const photos = { images: [{ base64: 'AAAA', mimeType: 'image/png' }] };
  expect((await planned(photos, 'Goth: black lace'))[0].style).toEqual(styleHint('Goth'));
  expect((await planned({ request: { ...request, styleText: 'Western', styles: ['minimal'] } }))[0].style).toEqual(styleHint('Western'));
  expect((await planned({ request: { ...request, styles: ['oldmoney'] } }))[0].style).toEqual(styleHint('oldmoney'));
  expect((await planned({}))[0]).not.toHaveProperty('style');
  // „kein Streetwear“ ist kein Wunsch nach Streetwear, sondern schließt es aus
  expect((await planned({ message: 'bitte kein Streetwear' }))[0].style).toMatchObject({
    typical: [],
    avoid: expect.arrayContaining(['graphic', 'cargo']),
    brands: [],
  });
});

it('zeigen die Fotos verschiedene Stile, bekommt jedes Outfit seinen eigenen', async () => {
  const photos = { images: [{ base64: 'AAAA', mimeType: 'image/png' }] };
  const plans = await planned(photos, 'Photo 1: Goth, lace. Photo 2: Western, suede.', ['Goth Night', 'Western Tag', 'Mix']);
  expect(plans.map((p) => p.style)).toEqual([styleHint('Goth'), styleHint('Western'), hintFor({ seen: 'Goth | Western' })]);
  // auf dem Handy kommt der Stil bei jedem Teil an
  expect(normalizePieces(plans[0], { request })[0].style).toEqual(styleHint('Goth'));
});
