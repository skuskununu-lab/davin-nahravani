/**
 * Gast → Konto (Davin 20.12.): nichts geht verloren, nichts doppelt. Handy + Cloud werden zusammengeführt.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { adoptGuestData, mergeBlob, toBlob } from '@/services/account/sync';
import { parseAuthReturn } from '@/services/auth';
import type { Outfit } from '@/services/types';
import { keys, loadJson, loadJsonSplit, saveJson, saveJsonSplit } from '@/state/storage';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

beforeEach(() => AsyncStorage.clear());

const outfit = (id: string, extra: Partial<Outfit> = {}) => ({ id, items: [], ...extra }) as unknown as Outfit;

test('Gast-Daten gehen ins Konto über und die Gast-Kopie verschwindet', async () => {
  await saveJsonSplit(keys.saved('demo'), [outfit('g1'), outfit('both')]);
  await saveJson(keys.wishlist('demo'), [{ id: 'w1' }]);
  await saveJsonSplit(keys.wardrobe('demo'), [{ id: 'shirt', imageUrl: `data:image/jpeg;base64,${'a'.repeat(30_000)}` }]);
  await saveJson(keys.prefs('demo'), { notes: 'keine Krawatten' });
  await saveJson(keys.onboarded('demo'), true);
  // auf diesem Handy gab es schon Daten zu diesem Konto
  await saveJsonSplit(keys.saved('apple:1'), [outfit('a1'), outfit('both')]);
  await saveJson(keys.prefs('apple:1'), { notes: 'Konto-Notiz' });

  await adoptGuestData('apple:1');

  const saved = await loadJsonSplit<Outfit[]>(keys.saved('apple:1'), []);
  expect(saved.map((o) => o.id)).toEqual(['a1', 'both', 'g1']);
  expect(await loadJson(keys.wishlist('apple:1'), [])).toEqual([{ id: 'w1' }]);
  expect((await loadJsonSplit<{ id: string }[]>(keys.wardrobe('apple:1'), []))[0].id).toBe('shirt');
  expect(await loadJson(keys.prefs('apple:1'), null)).toEqual({ notes: 'Konto-Notiz' });
  expect(await loadJson(keys.onboarded('apple:1'), false)).toBe(true);
  expect(await loadJsonSplit(keys.saved('demo'), [])).toEqual([]);
  expect(await loadJson(keys.prefs('demo'), null)).toBeNull();
});

test('zuletzt erstellte Outfits und Bewertungen gehen mit, nie zwei Runden gemischt', async () => {
  await saveJsonSplit(keys.looks('demo'), [outfit('n1'), outfit('n2'), outfit('n3')]);
  await saveJson(keys.ratings('demo'), { n1: 1 });
  await saveJsonSplit(keys.looks('apple:1'), [outfit('o1'), outfit('o2'), outfit('o3')]);
  await adoptGuestData('apple:1');
  expect((await loadJsonSplit<Outfit[]>(keys.looks('apple:1'), [])).map((o) => o.id)).toEqual(['n1', 'n2', 'n3']);
  expect(await loadJson(keys.ratings('apple:1'), null)).toEqual({ n1: 1 });
  expect((await AsyncStorage.getAllKeys()).filter((k) => k.includes('.demo'))).toEqual([]);
});

test('ohne Gast-Daten passiert nichts', async () => {
  await saveJsonSplit(keys.saved('google:2'), [outfit('x')]);
  await adoptGuestData('google:2');
  expect((await loadJsonSplit<Outfit[]>(keys.saved('google:2'), [])).map((o) => o.id)).toEqual(['x']);
});

test('Cloud + Handy zusammen: Handy zuerst, keine Doppelten, Handy-Fotos nie in die Cloud', () => {
  const cloud = toBlob({
    saved: [outfit('c1'), outfit('same')],
    wishlist: [],
    taste: null,
    prefs: { notes: 'aus der Cloud' } as never,
    form: null,
    onboarded: true,
  });
  const merged = mergeBlob(
    { saved: [outfit('same'), outfit('p1')], wishlist: [], taste: null, prefs: null, form: null, onboarded: false },
    cloud,
  );
  expect(merged.saved.map((o) => o.id)).toEqual(['same', 'p1', 'c1']);
  expect(merged.prefs).toEqual({ notes: 'aus der Cloud' });
  expect(merged.onboarded).toBe(true);
  const blob = toBlob({
    ...merged,
    saved: [outfit('own', { items: [{ id: 'i', imageUrl: 'data:image/png;base64,AAAA' }] } as never)],
  });
  expect(JSON.stringify(blob)).not.toContain('data:image');
});

test('Rücksprung-Adresse lesen', () => {
  expect(parseAuthReturn('outfitbuilder://auth#token=a.b&uid=google%3A1&name=Davin')).toEqual({
    token: 'a.b',
    uid: 'google:1',
    name: 'Davin',
  });
  expect(parseAuthReturn('outfitbuilder://auth')).toEqual({});
});
