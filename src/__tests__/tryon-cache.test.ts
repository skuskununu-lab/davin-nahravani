/**
 * „Am Model“: Prompt der von Davin gelobten Testbilder bleibt unverändert, und kein Outfit wird doppelt bezahlt.
 */
import { tryOnPrompt } from '@/services/tryon/geminiTryOn.server';
import { getTryOn, KEEP, savedTryOn, tryOnKey } from '@/services/tryon/tryonCache';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

it('Prompt ist genau der der Testbilder vom 17.12. (nicht umschreiben!)', () => {
  const text = tryOnPrompt(
    [
      { src: 'https://a', slot: 'top', label: 'Regular Fit Classic Oxford Hemd' },
      { src: 'https://b', slot: 'bottom', label: 'Hose (Barrel Leg, Lang)' },
      { src: 'https://c', slot: 'shoes', label: 'Penny Loafers aus Leder' },
    ],
    'men',
    30,
  );
  expect(text).toBe(
    'Photorealistic full-body fashion photo of a 30-year-old man, standing naturally, facing the camera, head to toe in frame, plain light-grey studio background, soft even light.\n' +
      'The person wears EXACTLY these 3 products, one per reference image (in this order):\n' +
      '1. top: Regular Fit Classic Oxford Hemd\n' +
      '2. trousers/skirt: Hose (Barrel Leg, Lang)\n' +
      '3. shoes: Penny Loafers aus Leder\n' +
      'Keep every product exactly as in its photo: same colour, pattern, material, logos, length and fit. Do not add any other clothing, bags or accessories. Shoes must be fully visible. Natural face and body proportions, neutral friendly expression. No text, no watermark, no collage – one single photo.',
  );
});

const outfit = (ids: string[], gender: 'men' | 'women' = 'men') =>
  ({ items: ids.map((id) => ({ id })), request: { gender } }) as never;

it('gleiche Teile = gleicher Schlüssel (Reihenfolge egal), anderes Geschlecht = anderer', () => {
  expect(tryOnKey(outfit(['a', 'b', 'c']))).toBe(tryOnKey(outfit(['c', 'a', 'b'])));
  expect(tryOnKey(outfit(['a', 'b']))).not.toBe(tryOnKey(outfit(['a', 'b'], 'women')));
});

it('zweimal tippen während das Foto entsteht → nur EINE bezahlte Anfrage, danach aus dem Speicher', async () => {
  const make = jest.fn(async () => 'data:image/jpeg;base64,AAA');
  const key = tryOnKey(outfit(['x1', 'x2']));
  const [a, b] = await Promise.all([getTryOn(key, make), getTryOn(key, make)]);
  expect(a).toBe('data:image/jpeg;base64,AAA');
  expect(b).toBe(a);
  expect(await getTryOn(key, make)).toBe(a);
  expect(make).toHaveBeenCalledTimes(1);
});

it('bleibt nach einem Neustart der App gespeichert', async () => {
  const key = tryOnKey(outfit(['n1']));
  await getTryOn(key, async () => 'data:image/jpeg;base64,NEU');
  let fresh: typeof import('@/services/tryon/tryonCache') | undefined;
  jest.isolateModules(() => {
    fresh = require('@/services/tryon/tryonCache');
  });
  const make = jest.fn(async () => 'teuer');
  expect(await fresh!.getTryOn(key, make)).toBe('data:image/jpeg;base64,NEU');
  expect(make).not.toHaveBeenCalled();
});

it('Fehler werden nicht gespeichert, nur die letzten KEEP Fotos bleiben', async () => {
  const bad = tryOnKey(outfit(['fail']));
  expect(await getTryOn(bad, async () => null)).toBeNull();
  expect(await savedTryOn(bad)).toBeNull();
  const keys = Array.from({ length: KEEP + 2 }, (_, i) => tryOnKey(outfit([`k${i}`])));
  for (const k of keys) await getTryOn(k, async () => `img-${k}`);
  let fresh: typeof import('@/services/tryon/tryonCache') | undefined;
  jest.isolateModules(() => {
    fresh = require('@/services/tryon/tryonCache');
  });
  expect(await fresh!.savedTryOn(keys[0])).toBeNull();
  expect(await fresh!.savedTryOn(keys[keys.length - 1])).toBe(`img-${keys[keys.length - 1]}`);
});
