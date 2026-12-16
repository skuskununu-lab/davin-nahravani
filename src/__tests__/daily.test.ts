/**
 * Outfit des Tages aus der Live-Suche: Schuhe nur mit geprüftem Paar-Foto, einmal pro Tag gebaut.
 */
import { liveDailyOutfit } from '@/services/daily';
import { toProduct } from '@/services/products/channel3.server';
import type { ProductQuery } from '@/services/products/types';
import { defaultRequest } from '@/services/types';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

let n = 0;
const product = (q: ProductQuery) =>
  toProduct(
    {
      id: `p${n++}`,
      title: `Herren Teil ${n}`,
      brands: [{ id: 'b', name: 'B' }],
      images: [{ url: `https://cdn.trychannel3.com/x${n}`, is_main_image: true, shot_type: 'hero' }],
      offers: [{ url: 'https://shop/p', domain: 'shop', price: { price: 40, currency: 'EUR' }, availability: 'InStock' }],
      gender: 'male',
    } as never,
    q,
  );

function mockServer(pairShoes: boolean) {
  const calls = { search: 0, photo: 0 };
  global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}'));
    if (url === '/api/search') {
      calls.search++;
      return new Response(JSON.stringify({ products: [1, 2, 3].map(() => product(body.query)) }));
    }
    calls.photo++;
    const results = Object.fromEntries(
      (body.products as { id: string; slot: string; imageUrl: string }[]).map((p) => [
        p.id,
        p.slot === 'shoes' && !pairShoes ? null : p.imageUrl,
      ]),
    );
    return new Response(JSON.stringify({ results }));
  }) as unknown as typeof fetch;
  return calls;
}

it('baut das Outfit des Tages aus echten Teilen mit Paar-Schuhen und merkt es sich für den Tag', async () => {
  const calls = mockServer(true);
  const request = { ...defaultRequest(), gender: 'men' as const };
  const outfit = await liveDailyOutfit(request, 'de', '2026-12-16');
  expect(outfit).not.toBeNull();
  const shoes = outfit!.items.find((p) => p.slot === 'shoes');
  expect(shoes?.photoOk).toBe(true);
  expect(calls.search).toBeLessThanOrEqual(6);
  const searches = calls.search;
  await liveDailyOutfit(request, 'de', '2026-12-16');
  expect(calls.search).toBe(searches);
});

it('ohne Paar-Foto bei den Schuhen gibt es kein Outfit des Tages (nie ein einzelner Schuh)', async () => {
  mockServer(false);
  const outfit = await liveDailyOutfit({ ...defaultRequest(), gender: 'women' }, 'de', '2026-12-17');
  expect(outfit).toBeNull();
});
