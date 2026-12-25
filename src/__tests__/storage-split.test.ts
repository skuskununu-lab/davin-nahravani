/**
 * F2 (Davin 17.12.): Fotos liegen in eigenen Einträgen, damit Android (ca. 2 MB pro Eintrag) den Schrank lesen kann.
 * F4: „Alle Daten löschen“ löscht alles außer der Geräte-Nummer.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { loadJson, loadJsonSplit, removeAllAppData, saveJson, saveJsonSplit } from '@/state/storage';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

beforeEach(() => AsyncStorage.clear());

const photo = (n: number) => `data:image/jpeg;base64,${String(n).repeat(30_000)}`;

test('30 Schrank-Teile: jeder Eintrag bleibt klein, Laden gibt alles genau zurück', async () => {
  const items = Array.from({ length: 30 }, (_, i) => ({ id: `w${i}`, imageUrl: photo(i % 10), name: { de: 'Hemd' } }));
  await saveJsonSplit('ob.wardrobe.u1', items);
  const keys = await AsyncStorage.getAllKeys();
  const sizes = await AsyncStorage.multiGet(keys);
  sizes.forEach(([, v]) => expect((v ?? '').length).toBeLessThan(400_000));
  expect(await loadJsonSplit('ob.wardrobe.u1', [])).toEqual(items);
  // gleiche Fotos nur einmal gespeichert
  expect(keys.filter((k) => k.startsWith('ob.wardrobe.u1.big.'))).toHaveLength(10);
});

test('gelöschtes Teil: sein Foto verschwindet auch', async () => {
  await saveJsonSplit('ob.wardrobe.u1', [
    { id: 'a', imageUrl: photo(1) },
    { id: 'b', imageUrl: photo(2) },
  ]);
  await saveJsonSplit('ob.wardrobe.u1', [{ id: 'a', imageUrl: photo(1) }]);
  const big = (await AsyncStorage.getAllKeys()).filter((k) => k.includes('.big.'));
  expect(big).toHaveLength(1);
  expect(await loadJsonSplit('ob.wardrobe.u1', [])).toEqual([{ id: 'a', imageUrl: photo(1) }]);
});

test('alte Daten (vor dem Update gespeichert) werden weiter gelesen', async () => {
  const old = [{ id: 'a', imageUrl: photo(3) }];
  await saveJson('ob.wardrobe.u1', old);
  expect(await loadJsonSplit('ob.wardrobe.u1', [])).toEqual(old);
});

test('schnell hintereinander gespeichert: der letzte Stand gewinnt, kein Foto fehlt', async () => {
  const a = [{ id: 'a', imageUrl: photo(1) }];
  const b = [{ id: 'b', imageUrl: photo(2) }];
  await Promise.all([saveJsonSplit('ob.saved.u1', a), saveJsonSplit('ob.saved.u1', b)]);
  expect(await loadJsonSplit('ob.saved.u1', [])).toEqual(b);
});

test('Alle Daten löschen: alles weg, nur die Geräte-Nummer bleibt', async () => {
  await saveJsonSplit('ob.wardrobe.u1', [{ id: 'a', imageUrl: photo(1) }]);
  await saveJson('ob.tryon.v2.img.x', 'bild');
  await saveJson('ob.photoVerdicts.v1', [['k', null]]);
  await saveJson('ob.daily.v3.2026-12-17.men', {});
  await saveJson('ob.closetBuys.v1', []); // alter Speicher, gibt es seit 25.12. nicht mehr
  await AsyncStorage.setItem('ob.device.v1', 'd-abc-123');
  await AsyncStorage.setItem('other.app', 'x');
  await removeAllAppData();
  expect([...(await AsyncStorage.getAllKeys())].sort()).toEqual(['ob.device.v1', 'other.app']);
  expect(await loadJson('ob.wardrobe.u1', null)).toBeNull();
});
