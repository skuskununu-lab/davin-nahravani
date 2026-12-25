/**
 * Teile tauschen beim Outfit des Tages (Davin 21.12.): Outfit ohne Tausch-Liste → einmal suchen,
 * getauschte Fassung wird für heute gemerkt.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { alternativesFor } from '@/services/ai/engine';
import { keepDailyChanges, localDay } from '@/services/daily';
import type { ProductProvider, ProductQuery } from '@/services/products/types';
import { needsSwapOptions, searchSwapOptions } from '@/services/swapOptions';
import { defaultRequest, type Outfit, type Product } from '@/services/types';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
// Freistellen braucht die Bild-Bibliothek des Handys: hier klappt es immer
jest.mock('@/utils/keyedImage', () => ({ keyedImageUri: async () => 'data:image/png;base64,AA', isUncuttable: () => false, isCropped: () => false }));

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
  expect(needsSwapOptions(o, o.items[0])).toBe(true);
  expect(alternativesFor(o.items[0], o)).toEqual([]); // vorher: leere Tausch-Liste
  const withOptions = { ...o, options: { top: [piece('x', 'top', 'sweater')] } };
  expect(needsSwapOptions(withOptions, o.items[0])).toBe(false);
  // eigene Teile werden nie gesucht
  expect(needsSwapOptions(o, { ...o.items[0], source: 'own' })).toBe(false);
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
  expect(queries).toHaveLength(1);
  expect(queries[0]).toMatchObject({ gender: 'men', slot: 'top', type: 'sweater' });
  expect(queries[0].text).toBe("men's sweater");
  expect(found.map((p) => p.id)).toEqual(['a', 'c']);
  // danach zeigt die Tausch-Liste diese Teile
  const withOptions = { ...o, options: { top: found } };
  expect(alternativesFor(o.items[0], withOptions).map((p) => p.id).sort()).toEqual(['a', 'c']);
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
  const k = `ob.daily.v4.${day}.men`;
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
