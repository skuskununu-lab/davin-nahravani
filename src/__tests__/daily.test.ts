/**
 * Outfit des Tages aus der Live-Suche: Schuhe nur mit geprüftem Paar-Foto, einmal pro Tag gebaut.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  dailyScore,
  GOOD_ENOUGH,
  liveDailyOutfit,
  rememberForDaily,
  styleFit,
  trendBonus,
  weatherBucket,
  weatherFit,
} from '@/services/daily';
import { toProduct } from '@/services/products/channel3.server';
import { rememberVerdicts } from '@/services/products/photoVerdicts';
import type { ProductQuery } from '@/services/products/types';
import { defaultRequest } from '@/services/types';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
// Freistellen braucht die Bild-Bibliothek des Handys: hier klappt es immer
jest.mock('@/utils/keyedImage', () => ({ keyedImageUri: async () => 'data:image/png;base64,AA', isUncuttable: () => false, isCropped: () => false }));

let n = 0;
const product = (q: ProductQuery) =>
  toProduct(
    {
      id: `p${n++}`,
      title: `Herren Teil ${n}`,
      brands: [{ id: 'b', name: 'B' }],
      images: [{ url: `https://cdn.trychannel3.com/x${n}`, is_main_image: true, shot_type: 'hero' }],
      offers: [{ url: 'https://shop.example/p', domain: 'shop', price: { price: 40, currency: 'EUR' }, availability: 'InStock' }],
      gender: 'male',
    } as never,
    q,
  );

function mockServer(pairShoes: boolean, sharedPool: unknown[] = []) {
  const calls = { search: 0, photo: 0, poolGet: 0, poolPost: 0 };
  global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}'));
    if (url.startsWith('/api/daily-pool')) {
      if (init?.method === 'POST') calls.poolPost++;
      else calls.poolGet++;
      return new Response(JSON.stringify({ outfits: sharedPool, ok: true }));
    }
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
        offers: [{ url: 'https://shop.example/p', domain: 'shop', price: { price: 40, currency: 'EUR' }, availability: 'InStock' }],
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
    expect(dailyScore(good)! + trendBonus(good)).toBeGreaterThanOrEqual(GOOD_ENOUGH);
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

  it('Trends zählen nur, wenn das Outfit zum gewählten Stil passt (Davin 21.12.)', () => {
    expect(trendBonus(good)).toBeGreaterThan(0);
    // Stil gewählt, Outfit passt nicht dazu → kein Trend-Bonus
    expect(trendBonus(good, ['streetwear'])).toBe(0);
    const fitting = { ...good, request: { ...good.request, styles: ['streetwear' as const] } };
    expect(trendBonus(fitting, ['streetwear'])).toBeGreaterThan(0);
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

  it('stark gedrehte Schuhe sind nur eine Notlösung: das Outfit kommt nicht in den Vorrat (Davin 24.12.)', async () => {
    const pair = good.items.find((p) => p.slot === 'shoes')!;
    const withPair = (id: string) => outfit(id, good.items.map((p) => (p === pair ? { ...pair, id: `c3-${id}` } : p)));
    const turned = withPair('gedreht');
    await rememberVerdicts([[turned.items.find((p) => p.slot === 'shoes')!, `${pair.imageUrl}#schraeg-158`]]);
    await rememberForDaily([turned, withPair('normal')], '2026-11-01');
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => !/verdict/i.test(k));
    const saved = (await Promise.all(keys.map((k) => AsyncStorage.getItem(k)))).join();
    expect(saved).toContain('c3-normal');
    expect(saved).not.toContain('c3-gedreht');
  });

  describe('Wetter und Stil (Davin 20.12.)', () => {
    const coat = item('outer', 'Herren Wollmantel camel', '#C19A6B', 'mantel');
    const withCoat = outfit('mantel', [coat, ...good.items]);

    it('ohne Jacke bei Kälte gar nicht, Wintermantel bei Hitze gar nicht', () => {
      // Typ „sweater“ im Test ist auch die Jacke → Wärme kommt aus der Art des Teils
      expect(weatherFit(good, 2, false)).toBeNull();
      expect(weatherFit(withCoat, 2, false)).not.toBeNull();
      expect(weatherFit(withCoat, 26, false)).toBeNull();
      expect(weatherFit(good, 26, false)).not.toBeNull();
      expect(weatherFit(good, null, false)).toBe(0);
    });

    it('bei Regen keine Wildleder-Schuhe bevorzugen', () => {
      expect(weatherFit(withCoat, 10, true)!).toBeLessThan(weatherFit(withCoat, 10, false)!);
    });

    it('Wetter-Stufen ändern sich nur bei deutlichem Unterschied', () => {
      expect(weatherBucket(8, false)).toBe(weatherBucket(9, false));
      expect(weatherBucket(3, false)).not.toBe(weatherBucket(15, false));
      expect(weatherBucket(9, true)).not.toBe(weatherBucket(9, false));
    });

    it('Stil des Nutzers zählt', () => {
      const classic = { ...withCoat, request: { ...withCoat.request, styles: ['classic' as const] } };
      expect(styleFit(classic, ['classic'])).toBeGreaterThan(0);
      expect(styleFit(classic, ['streetwear'])).toBe(0);
      expect(styleFit(classic, [])).toBe(0);
    });

    it('nimmt bei Frost kein Outfit ohne Jacke und baut höchstens einmal am Tag', async () => {
      const calls = mockServer(true);
      const cold = { ...defaultRequest(), gender: 'men' as const, temperature: 1, rain: false };
      const first = await liveDailyOutfit(cold, 'de', '2026-12-24', [good]);
      // „good“ hat keine Jacke → wird bei 1 °C nicht genommen, stattdessen neu gebaut
      expect(first?.id).not.toBe('gut');
      const built = calls.search;
      expect(built).toBeGreaterThan(0);
      // Wetter ändert sich am selben Tag: kein zweiter Bau
      const warm = { ...cold, temperature: 24 };
      await liveDailyOutfit(warm, 'de', '2026-12-24', [good]);
      expect(calls.search).toBe(built);
      // gleiche Wetter-Stufe: aus dem Speicher
      const again = await liveDailyOutfit({ ...cold, temperature: 2 }, 'de', '2026-12-24', [good]);
      expect(calls.search).toBe(built);
      expect(again).not.toBeNull();
    });
    it('zwei Aufrufe gleichzeitig bauen nur einmal', async () => {
      const calls = mockServer(true);
      const req = { ...defaultRequest(), gender: 'men' as const, temperature: 10, rain: false };
      const [a, b] = await Promise.all([
        liveDailyOutfit(req, 'de', '2026-12-26'),
        liveDailyOutfit({ ...req, temperature: 11 }, 'de', '2026-12-26'),
      ]);
      expect(a?.id).toBe(b?.id);
      const once = calls.search;
      await liveDailyOutfit(req, 'de', '2026-12-26');
      expect(calls.search).toBe(once);
    });

    it('bleibt beim Outfit von vorhin, wenn es zum neuen Wetter noch passt', async () => {
      mockServer(true);
      const mild = { ...defaultRequest(), gender: 'men' as const, temperature: 16, rain: false };
      const first = await liveDailyOutfit(mild, 'de', '2026-12-27', [withCoat]);
      expect(first?.id).toBe('mantel');
      // kühler (anderes Wetter-Stufe), Mantel passt immer noch → gleiches Outfit
      const cooler = await liveDailyOutfit({ ...mild, temperature: 9 }, 'de', '2026-12-27', [withCoat]);
      expect(cooler?.id).toBe('mantel');
    });
  });
});

describe('ein Teil der Suchen oder Foto-Prüfungen fällt aus (Mac-Prüfung 26.12.: ein Tag blieb leer)', () => {
  const request = { ...defaultRequest(), gender: 'men' as const };
  /** die ersten `times` Anfragen dieser Art zu Schuhen scheitern, alles andere klappt */
  const failing = (path: '/api/search' | '/api/photo-check', times: number) => {
    const calls = mockServer(true);
    const works = global.fetch;
    global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
      if (url !== path || !/"slot":"shoes"/.test(String(init?.body)) || times-- <= 0) return works(url, init);
      return new Response(JSON.stringify({ error: { reason: 'http', message: 'gestört' } }), {
        status: 502,
        headers: { 'content-type': 'application/json' },
      });
    }) as never;
    return calls;
  };
  const saved = (day: string) => AsyncStorage.getItem(`ob.daily.v5.${day}.men`);

  it.each(['/api/search', '/api/photo-check'] as const)('%s ganz gestört: der Tag gilt nicht als leer', async (path) => {
    const day = path === '/api/search' ? '2027-02-01' : '2027-02-02';
    failing(path, Infinity);
    expect(await liveDailyOutfit(request, 'de', day)).toBeNull();
    expect(await saved(day)).toBeNull();
    // beim nächsten Start geht es wieder
    failing(path, 0);
    expect((await liveDailyOutfit(request, 'de', day))?.items.some((p) => p.slot === 'shoes')).toBe(true);
  });

  it('nur kurz gestört: gleich noch einmal, ohne neuen Start', async () => {
    failing('/api/search', 3);
    expect(await liveDailyOutfit(request, 'de', '2027-02-03')).not.toBeNull();
  });

  it('nichts gestört, aber kein passendes Paar: der Tag bleibt leer und wird nicht noch einmal gesucht', async () => {
    const calls = mockServer(false);
    expect(await liveDailyOutfit(request, 'de', '2027-02-04')).toBeNull();
    expect(JSON.parse((await saved('2027-02-04'))!).outfit).toBeNull();
    const once = calls.search;
    await liveDailyOutfit(request, 'de', '2027-02-04');
    expect(calls.search).toBe(once);
  });
});

it('Tag nach Handy-Uhr, nicht UTC (Berlin 00:30 = schon der neue Tag)', () => {
  const { localDay } = jest.requireActual('@/services/daily') as typeof import('@/services/daily');
  expect(localDay(new Date(2026, 11, 21, 0, 30))).toBe('2026-12-21');
  expect(localDay(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
});

it('gemeinsamer Vorrat: fertiges Outfit eines anderen Handys wird genommen, nichts wird neu gesucht', async () => {
  const AsyncStorage = require('@react-native-async-storage/async-storage');
  // Handy A baut und stellt es in den Vorrat
  await AsyncStorage.clear();
  const a = mockServer(true);
  const request = { ...defaultRequest(), gender: 'men' as const };
  const built = await liveDailyOutfit(request, 'de', '2027-01-03');
  expect(built).not.toBeNull();
  // das Einstellen in den Vorrat läuft nebenbei (wartet nicht) – kurz abwarten
  await new Promise((r) => setTimeout(r, 0));
  expect(a.poolPost).toBe(1);
  // Handy B (leerer Speicher) bekommt es aus dem Vorrat
  await AsyncStorage.clear();
  const b = mockServer(true, [built]);
  const outfit = await liveDailyOutfit(request, 'de', '2027-01-03');
  expect(outfit?.id).toBe(built!.id);
  expect(b.search).toBe(0);
  expect(b.photo).toBe(0);
  expect(b.poolPost).toBe(0);
});
