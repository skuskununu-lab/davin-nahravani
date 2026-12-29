/**
 * Davin 16.12. 23:08–23:12: Foto-Prüfungen merkt sich das Handy (kein Gemini für dasselbe Teil),
 * Tausch-Liste ohne alte Demo-Schuhe.
 * @jest-environment node
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { CATALOG } from '@/data/catalog';
import { checkPhoto } from '@/services/ai';
import { alternativesFor } from '@/services/ai/engine';
import { knownVerdict, resetDeviceVerdicts } from '@/services/products/photoVerdicts';
import { remoteProvider } from '@/services/products/remote';
import type { Outfit, Product } from '@/services/types';
import { defaultRequest } from '@/services/types';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const shoe = (id: string): Product => ({
  ...CATALOG.find((p) => p.slot === 'shoes')!,
  id,
  source: 'channel3',
  gender: 'men',
  forGender: 'men',
  gallery: [`https://cdn.trychannel3.com/${id}.jpg`],
});

let checks = 0;
const realFetch = global.fetch;
beforeEach(async () => {
  resetDeviceVerdicts();
  await AsyncStorage.clear();
  checks = 0;
  global.fetch = (async (url: string, init?: RequestInit) => {
    if (url === '/api/photo-check') {
      checks++;
      const { products } = JSON.parse(String(init?.body)) as { products: Product[] };
      return new Response(
        JSON.stringify({
          results: Object.fromEntries(products.map((p) => [p.id, p.id.startsWith('ok') ? `${p.gallery![0]}#turn-10` : null])),
        }),
      );
    }
    throw new Error(`unexpected ${url}`);
  }) as typeof fetch;
});
afterAll(() => {
  global.fetch = realFetch;
});

it('prüft jedes Teil nur einmal – beim zweiten Mal kommt das Ergebnis vom Handy', async () => {
  const items = [shoe('ok1'), shoe('bad1')];
  const first = await remoteProvider().pickPhotos!(items);
  expect(checks).toBe(1);
  expect(first?.get('bad1')).toBeNull();
  resetDeviceVerdicts(); // App neu gestartet: aus dem Speicher laden
  const second = await remoteProvider().pickPhotos!(items);
  expect(checks).toBe(1);
  expect(second?.get('ok1')).toBe('https://cdn.trychannel3.com/ok1.jpg#turn-10');
  expect(second?.get('bad1')).toBeNull();
  expect(knownVerdict(items[1])).toBeNull();
  // Tauschen: schon geprüft → sofort, ohne Server
  expect(await checkPhoto(items[0])).toBe('https://cdn.trychannel3.com/ok1.jpg');
  expect(checks).toBe(1);
});

it('dasselbe Teil wird nie zweimal gleichzeitig geprüft (Davin 29.12.): zwei Runden, Tauschen und ein neues Teil', async () => {
  const a = shoe('ok1');
  const b = shoe('bad1');
  const c = shoe('ok2');
  const parts: string[] = [];
  const [first, second, swapped] = await Promise.all([
    remoteProvider().pickPhotos!([a, b]),
    remoteProvider().pickPhotos!([a, b, c], (part) => parts.push(...part.keys())),
    checkPhoto(a),
  ]);
  // a und b einmal, c einmal
  expect(checks).toBe(2);
  expect(first?.get('ok1')).toBe('https://cdn.trychannel3.com/ok1.jpg#turn-10');
  expect(second).toEqual(new Map([...first!, ['ok2', 'https://cdn.trychannel3.com/ok2.jpg#turn-10']]));
  // jedes Teil wird auch der zweiten Runde gemeldet, das neue wartet nicht auf die anderen
  expect(parts.sort()).toEqual(['bad1', 'ok1', 'ok2']);
  expect(swapped).toBe('https://cdn.trychannel3.com/ok1.jpg');
});

it('schlägt die laufende Prüfung fehl, fragt der Zweite selbst noch einmal', async () => {
  const works = global.fetch;
  let calls = 0;
  global.fetch = (async (url: string, init?: RequestInit) => {
    if (url === '/api/photo-check' && ++calls === 1) throw new Error('Netz weg');
    return works(url, init);
  }) as typeof fetch;
  const [first, second] = await Promise.all([remoteProvider().pickPhotos!([shoe('ok1')]), checkPhoto(shoe('ok1'))]);
  expect(first).toBeNull();
  expect(second).toBe('https://cdn.trychannel3.com/ok1.jpg');
  expect(calls).toBe(2);
});

it('Tausch-Liste eines Live-Outfits füllt nie mit den alten Demo-Schuhen auf', () => {
  const current = { ...shoe('ok1'), photoOk: true };
  const outfit: Outfit = {
    id: 'o',
    title: 't',
    description: '',
    items: [current],
    createdAt: 0,
    request: { ...defaultRequest(), gender: 'men' },
    generatedBy: 'gemini',
    options: { shoes: [] },
  };
  expect(alternativesFor(current, outfit)).toEqual([]);
});
