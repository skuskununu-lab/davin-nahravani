/**
 * Teile tauschen beim Outfit des Tages (Davin 21.12.): Outfit ohne Tausch-Liste → einmal suchen,
 * getauschte Fassung wird für heute gemerkt.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { alternativesFor } from '@/services/ai/engine';
import { keepDailyChanges, localDay } from '@/services/daily';
import { rememberVerdicts } from '@/services/products/photoVerdicts';
import type { ProductProvider, ProductQuery } from '@/services/products/types';
import { needsSwapOptions, searchSwapOptions } from '@/services/swapOptions';
import { defaultRequest, type Outfit, type Product } from '@/services/types';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
// Freistellen braucht die Bild-Bibliothek des Handys: hier klappt es immer
jest.mock('@/utils/keyedImage', () => ({
  keyedImageUri: async () => 'data:image/png;base64,AA',
  isUncuttable: () => false,
  isCropped: () => false,
}));

const piece = (id: string, slot: Product['slot'], type: Product['type'], name = `Herren Teil ${id}`): Product =>
  ({
    id,
    slot,
    type,
    name: { de: name, en: name },
    brand: 'B',
    price: 50,
    currency: 'EUR',
    gender: 'men',
    source: 'channel3',
    photoOk: true,
    imageUrl: `https://cdn.trychannel3.com/${id}`,
    url: 'https://shop.example/p',
    colorHex: '#333333',
    formality: 2,
    warmth: 3,
  }) as unknown as Product;

const daily = (): Outfit =>
  ({
    id: 'daily-1',
    title: 'Ruhiger Herbst',
    request: { ...defaultRequest(), gender: 'men' },
    items: [piece('t1', 'top', 'sweater'), piece('b1', 'bottom', 'trousers'), piece('s1', 'shoes', 'sneakers')],
    generatedBy: 'demo',
  }) as unknown as Outfit;

function fakeProvider(results: Product[]) {
  const queries: ProductQuery[] = [];
  const provider: ProductProvider = {
    id: 'channel3',
    async search(q: ProductQuery) {
      queries.push(q);
      return results;
    },
  } as ProductProvider;
  return { provider, queries };
}

it('Outfit des Tages ohne Tausch-Liste braucht eine Suche, eins mit Liste nicht', () => {
  const o = daily();
  expect(needsSwapOptions(o, o.items[0])).toBe('now');
  expect(alternativesFor(o.items[0], o)).toEqual([]); // vorher: leere Tausch-Liste
  // vier Marken reichen; sonst sucht die App nebenbei weiter (Davin 27.12.: nicht immer dieselbe Marke)
  const brands = ['Aa', 'Bb', 'Cc', 'Dd'].map((brand) => ({ ...piece(brand, 'top', 'sweater'), brand }));
  expect(needsSwapOptions({ ...o, options: { top: brands } }, o.items[0])).toBeNull();
  expect(needsSwapOptions({ ...o, options: { top: brands.slice(1) } }, o.items[0])).toBe('later');
  // eigene Teile werden nie gesucht
  expect(needsSwapOptions(o, { ...o.items[0], source: 'own' })).toBeNull();
});

it('sucht passend (gleiche Art, Herren) und lässt Kinder-, falsche und doppelte Teile weg', async () => {
  const o = daily();
  const { provider, queries } = fakeProvider([
    piece('a', 'top', 'sweater', 'Herren Zopfpullover'),
    piece('t1', 'top', 'sweater', 'schon im Outfit'),
    piece('k', 'top', 'sweater', 'Kinder Pullover'),
    piece('h', 'top', 'sweater', 'Herren Chinohose'),
    piece('a', 'top', 'sweater', 'Herren Zopfpullover'),
    piece('c', 'top', 'sweater', 'Herren Rundhals Pullover'),
  ]);
  const found = await searchSwapOptions(o, o.items[0], provider);
  expect(queries[0]).toMatchObject({ gender: 'men', slot: 'top', type: 'sweater' });
  expect(queries[0].text).toBe("men's sweater");
  expect(found.map((p) => p.id).sort()).toEqual(['a', 'c']);
  // danach zeigt die Tausch-Liste diese Teile
  const withOptions = { ...o, options: { top: found } };
  expect(
    alternativesFor(o.items[0], withOptions)
      .map((p) => p.id)
      .sort(),
  ).toEqual(['a', 'c']);
});

describe('Davin 26.12.: beim Antippen wurde nichts angezeigt', () => {
  const many = (type: Product['type'], n: number, name: string, more: Partial<Product> = {}) =>
    Array.from({ length: n }, (_, i) => ({ ...piece(`${name}-${i}`, 'top', type, `${name} ${i}`), ...more }));

  it('genug Passendes: nur eine Suche; ist fast alles von einer Marke, höchstens zwei', async () => {
    const o = daily();
    const found = many('sweater', 6, 'Herren Pullover');
    const mixed = fakeProvider(found.map((p, i) => ({ ...p, brand: `Marke${i}` })));
    await expect(searchSwapOptions(o, o.items[0], mixed.provider)).resolves.toHaveLength(6);
    expect(mixed.queries).toHaveLength(1);
    const one = fakeProvider(found);
    await expect(searchSwapOptions(o, o.items[0], one.provider)).resolves.toHaveLength(6);
    expect(one.queries).toHaveLength(2);
  });

  it('zur Foto-Prüfung kommt nur, was zum Outfit passt und ins Budget passt', async () => {
    const o = daily();
    o.request = { ...o.request, maxBudget: 180, preferences: { avoidColors: ['red'] } as Outfit['request']['preferences'] };
    const { provider, queries } = fakeProvider([
      { ...piece('rot', 'top', 'sweater', 'Herren Pullover rot'), colorIds: ['red'] },
      { ...piece('teuer', 'top', 'sweater', 'Herren Pullover edel'), price: 90 },
      ...many('sweater', 4, 'Herren Pullover grau'),
    ]);
    const found = await searchSwapOptions(o, o.items[0], provider);
    expect(found.map((p) => p.id).sort()).toEqual([0, 1, 2, 3].map((i) => `Herren Pullover grau-${i}`));
    expect(queries[0].maxPrice).toBe(80);
  });

  it('passt von derselben Art nichts, sucht sie eine ähnliche statt leer zu bleiben', async () => {
    const o = daily();
    const queries: string[] = [];
    const provider = {
      id: 'channel3',
      async search(q: ProductQuery) {
        queries.push(q.type!);
        return q.type === 'sweater' ? [] : many(q.type!, 5, `Herren ${q.type === 'shirt' ? 'Hemd' : 'Hoodie'}`);
      },
    } as unknown as ProductProvider;
    const found = await searchSwapOptions(o, o.items[0], provider);
    expect(queries[0]).toBe('sweater');
    expect(found.length).toBeGreaterThanOrEqual(5);
    expect(found.every((p) => p.slot === 'top' && p.type !== 'sweater')).toBe(true);
  });

  it('sind alle Fotos abgelehnt oder alle Teile weg, sucht der nächste Tipp weiter und bringt andere Teile', async () => {
    const o = daily();
    const first = many('sweater', 4, 'Herren Pullover');
    const { provider } = fakeProvider([...first, ...many('sweater', 3, 'Herren Strickpullover')]);
    await rememberVerdicts(first.slice(0, 2).map((p) => [p, null]));
    const gone = new Set(first.slice(2).map((p) => p.id));
    const listed = { ...o, options: { top: first } };
    expect(needsSwapOptions(listed, o.items[0])).toBe('later');
    expect(needsSwapOptions(listed, o.items[0], undefined, gone)).toBe('now');
    const found = await searchSwapOptions(listed, o.items[0], provider, undefined, gone);
    expect(found.map((p) => p.id).sort()).toEqual([0, 1, 2].map((i) => `Herren Strickpullover-${i}`));
  });

  it('eine gespeicherte Liste, aus der nichts mehr passt, wird neu gesucht', () => {
    const o = { ...daily(), options: { top: [{ ...piece('weg', 'top', 'sweater'), soldOut: true }] } };
    expect(needsSwapOptions(o, o.items[0])).toBe('now');
  });

  it('beißt sich schon das jetzige Teil mit dem Rest, gibt es trotzdem Alternativen, nur nichts Schlechteres', () => {
    // Trainingsjacke zur Anzughose: ein Stilbruch, den jede andere Trainingsjacke auch hat
    const track = (id: string) => piece(id, 'outer', 'jacket', `Men's track jacket ${id}`);
    const o = {
      ...daily(),
      items: [
        piece('t', 'top', 'shirt', "Men's white dress shirt"),
        piece('b', 'bottom', 'trousers', "Men's tailored suit trousers"),
        track('jetzt'),
        piece('s', 'shoes', 'loafers', "Men's leather loafers"),
      ],
      options: { outer: [track('andere')] },
    } as Outfit;
    expect(alternativesFor(o.items[2], o).map((p) => p.id)).toEqual(['andere']);
    // gibt es etwas Stimmiges, steht nur das da
    const wool = piece('wolle', 'outer', 'blazer', "Men's wool blazer");
    expect(alternativesFor(o.items[2], { ...o, options: { outer: [track('andere'), wool] } }).map((p) => p.id)).toEqual([
      'wolle',
    ]);
  });
});

it('Suche nicht erreichbar → leere Auswahl statt Absturz', async () => {
  const o = daily();
  const provider = {
    id: 'channel3',
    async search() {
      throw new Error('offline');
    },
  } as unknown as ProductProvider;
  await expect(searchSwapOptions(o, o.items[0], provider)).resolves.toEqual([]);
});

it('getauschtes Teil im Outfit des Tages wird für heute gemerkt, andere Outfits ändern nichts', async () => {
  const day = localDay();
  const k = `ob.daily.v5.${day}.men`;
  const o = daily();
  await AsyncStorage.setItem(k, JSON.stringify({ ctx: 'cool', outfit: o, built: false }));
  const swapped = { ...o, items: [piece('t2', 'top', 'sweater'), o.items[1], o.items[2]] };
  await keepDailyChanges({ ...swapped, id: 'anderes-outfit' }, day);
  expect(JSON.parse((await AsyncStorage.getItem(k))!).outfit.items[0].id).toBe('t1');
  await keepDailyChanges(swapped, day);
  const saved = JSON.parse((await AsyncStorage.getItem(k))!);
  expect(saved.outfit.items[0].id).toBe('t2');
  expect(saved.ctx).toBe('cool');
});
