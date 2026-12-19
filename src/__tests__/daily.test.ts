/**
 * Outfit des Tages aus der Live-Suche: Schuhe nur mit geprüftem Paar-Foto, einmal pro Tag gebaut.
 */
import { dailyScore, GOOD_ENOUGH, liveDailyOutfit, rememberForDaily } from '@/services/daily';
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

describe('früheres gutes Outfit wiederverwenden', () => {
  const item = (slot: 'top' | 'bottom' | 'shoes' | 'outer', name: string, colorHex: string, id = `${slot}-${name}`) => ({
    ...toProduct(
      {
        id,
        title: name,
        brands: [{ id: 'b', name: 'B' }],
        images: [{ url: `https://cdn.trychannel3.com/${id}`, is_main_image: true, shot_type: 'hero' }],
        offers: [{ url: 'https://shop/p', domain: 'shop', price: { price: 40, currency: 'EUR' }, availability: 'InStock' }],
        gender: 'male',
      } as never,
      { slot, type: slot === 'shoes' ? 'loafers' : slot === 'bottom' ? 'trousers' : 'sweater', gender: 'men', text: name },
    )!,
    id,
    colorHex,
    photoOk: true,
  });
  const outfit = (id: string, items: ReturnType<typeof item>[]) => ({
    id,
    title: id,
    description: '',
    items,
    createdAt: 0,
    request: { ...defaultRequest(), gender: 'men' as const },
    generatedBy: 'demo' as const,
  });
  const good = outfit('gut', [
    item('top', 'Herren Zopfstrickpullover creme', '#F3EBDD'),
    item('bottom', 'Herren Straight Jeans', '#4C6C92'),
    item('shoes', 'Herren Loafer Wildleder braun', '#6B4A2E'),
  ]);

  it('bewertet Farben, Fotos und Trends', () => {
    expect(dailyScore(good)).toBeGreaterThanOrEqual(GOOD_ENOUGH);
    const clash = outfit('clash', [
      item('top', 'Herren Pullover rot', '#C0392B'),
      item('bottom', 'Herren Hose grün', '#2E8B57'),
      item('shoes', 'Herren Sneaker', '#FFFFFF'),
    ]);
    expect(dailyScore(clash)).toBeNull();
    const noPhoto = outfit('foto', [...good.items.slice(0, 2), { ...good.items[2], photoOk: false }]);
    expect(dailyScore(noPhoto)).toBeNull();
    const noShoes = outfit('ohne', good.items.slice(0, 2));
    expect(dailyScore(noShoes)).toBeNull();
  });

  it('nimmt ein gespeichertes gutes Outfit ohne neue Suche und zeigt es nicht gleich wieder', async () => {
    const calls = mockServer(true);
    const request = { ...defaultRequest(), gender: 'men' as const };
    const day1 = await liveDailyOutfit(request, 'de', '2026-12-20', [good]);
    expect(day1?.id).toBe('gut');
    expect(calls.search).toBe(0);
    // nächster Tag: dasselbe nicht nochmal → ein anderes (hier neu gebaut)
    const day2 = await liveDailyOutfit(request, 'de', '2026-12-21', [good]);
    expect(day2?.id).not.toBe('gut');
    expect(calls.search).toBeGreaterThan(0);
  });

  it('merkt sich gute Live-Outfits und nimmt sie an einem späteren Tag (ohne Teile von gestern)', async () => {
    const calls = mockServer(true);
    const request = { ...defaultRequest(), gender: 'men' as const };
    const second = outfit('zweites', [
      item('top', 'Herren Troyer grau', '#8A8A8A'),
      item('bottom', 'Herren Cordhose braun', '#6B4A2E'),
      item('shoes', 'Herren Chelsea Boots schwarz', '#111111'),
    ]);
    await rememberForDaily([second], '2026-12-22');
    const day = await liveDailyOutfit(request, 'de', '2026-12-23');
    expect(day?.id).toBe('zweites');
    expect(calls.search).toBe(0);
  });
});
