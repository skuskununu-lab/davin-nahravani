/** Ganze Outfits als Favorit (Davin 22.12.): nie doppelt, immer vollständig, Model-Bild bleibt. */
import { addFavourite, favouritesToStore, findFavourite, FULL_FAVOURITES } from '@/services/favourites';
import { getTryOn, KEEP, pinTryOns, savedTryOn, tryOnKey } from '@/services/tryon/tryonCache';
import type { Outfit, Product } from '@/services/types';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const piece = (id: string) =>
  ({ id, slot: 'top', brand: 'Marke', price: 10, url: `https://shop.test/${id}`, imageUrl: `https://img.test/${id}` }) as Product;
const look = (id: string, items: string[]) =>
  ({
    id,
    title: id,
    items: items.map(piece),
    request: { gender: 'men' },
    createdAt: 1,
    options: { top: Array.from({ length: 30 }, (_, i) => piece(`o${i}`)) },
  }) as unknown as Outfit;

it('dasselbe Outfit wird nie doppelt gespeichert (gleiche ID oder gleiche Teile)', () => {
  const a = addFavourite([], look('a', ['1', '2']), 5);
  expect(a[0]).toMatchObject({ id: 'a', savedAt: 5 });
  expect(addFavourite(a, look('a', ['1', '3']))).toBe(a);
  expect(addFavourite(a, look('b', ['2', '1']))).toBe(a);
  expect(findFavourite(a, look('b', ['2', '1']))?.id).toBe('a');
  expect(addFavourite(a, look('c', ['1', '3'])).map((o) => o.id)).toEqual(['c', 'a']);
});

it('alle Teile mit Link und Bild bleiben bei jedem Favoriten; nur ältere verlieren die lange Tausch-Liste', () => {
  const many = Array.from({ length: 300 }, (_, i) => look(`x${i}`, [`${i}a`, `${i}b`]));
  const stored = favouritesToStore(many);
  stored.forEach((o, i) => expect(o.items).toEqual(many[i].items));
  expect(stored[0].options?.top).toHaveLength(12);
  expect(stored[FULL_FAVOURITES].options).toBeUndefined();
});

it('300 Favoriten mit echten Datenmengen bleiben unter der Android-Grenze von 2 MB', () => {
  const big = (id: string) => ({ ...piece(id), text: 'x'.repeat(700) }) as unknown as Product;
  const many = Array.from({ length: 300 }, (_, i) => ({
    ...look(`x${i}`, []),
    items: Array.from({ length: 5 }, (_, k) => big(`${i}-${k}`)),
    options: { shoes: Array.from({ length: 80 }, (_, k) => big(`s${k}`)), top: Array.from({ length: 30 }, (_, k) => big(`t${k}`)) },
  })) as Outfit[];
  expect(JSON.stringify(favouritesToStore(many)).length).toBeLessThan(2_000_000);
});

it('Model-Bilder der Favoriten werden nicht weggeräumt', async () => {
  const fav = tryOnKey(look('f', ['fav']));
  pinTryOns([fav]);
  await getTryOn(fav, async () => 'bild');
  for (let i = 0; i < KEEP + 3; i++) await getTryOn(tryOnKey(look('n', [`n${i}`])), async () => `n${i}`);
  let fresh: typeof import('@/services/tryon/tryonCache') | undefined;
  jest.isolateModules(() => {
    fresh = require('@/services/tryon/tryonCache');
  });
  expect(await fresh!.savedTryOn(fav)).toBe('bild');
  expect(await fresh!.savedTryOn(tryOnKey(look('n', ['n0'])))).toBeNull();
  expect(await savedTryOn(fav)).toBe('bild');
});
