/**
 * Davin 27.12.: „Herausfinden, warum die KI manchmal keine passenden Outfits für das aktuelle Wetter erstellt.“ Hier läuft der
 * ganze Weg: Antwort des Wetterdienstes → gefühlte Temperatur → Angaben für die KI → Plan (die KI vergisst die Jacke) →
 * Suche in einem Laden, der alles durcheinander anbietet → fertige Outfits und Tausch-Liste. Ohne echte KI.
 */
import { buildUserText, finishPlan } from '@/services/ai/claude-stylist.server';
import { ratedAlternatives, tooThin, wrongOuter } from '@/services/ai/engine';
import { weatherFit } from '@/services/daily';
import { demoProvider } from '@/services/products';
import { emptyDiag, fulfillInBudget } from '@/services/products/fulfill';
import { pieceScore } from '@/services/products/styleScore';
import type { ProductProvider, ProductQuery } from '@/services/products/types';
import { summarizeDays } from '@/services/tripWeather';
import {
  feelsLike,
  localWeather,
  seasonTemperature,
  summarizeWeather,
  withWeather,
  type BrightSkyHour,
} from '@/services/weather';
import { COLORS } from '@/data/catalog';
import { GARMENTS } from '@/data/garments';
import {
  defaultRequest,
  normalizeRequest,
  type GarmentType,
  type Outfit,
  type OutfitRequest,
  type Product,
} from '@/services/types';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/utils/keyedImage', () => ({
  keyedImageUri: async () => 'data:',
  isUncuttable: () => false,
  isCropped: () => false,
}));
const mockGranted = { now: true };
jest.mock('expo-location', () => ({
  Accuracy: { Low: 2 },
  getForegroundPermissionsAsync: async () => ({ granted: mockGranted.now, canAskAgain: true }),
  getLastKnownPositionAsync: async () => ({ coords: { latitude: 53.5511, longitude: 9.9937 } }),
  getCurrentPositionAsync: async () => null,
  reverseGeocodeAsync: async () => [],
}));

const AsyncStorage = jest.requireMock('@react-native-async-storage/async-storage');
const base = (over: Partial<OutfitRequest> = {}) => normalizeRequest({ ...defaultRequest(), gender: 'men', ...over });
const NOW = new Date('2026-12-27T09:30:00+01:00').getTime();
type Sky = Partial<Omit<BrightSkyHour, 'timestamp'>>;
/** so antwortet Bright Sky für einen ganzen Tag */
const dayOf = (sky: Sky): BrightSkyHour[] =>
  Array.from({ length: 24 }, (_, h) => ({
    timestamp: `2026-12-27T${String(h).padStart(2, '0')}:00:00+01:00`,
    temperature: 5,
    precipitation: 0,
    condition: 'dry',
    wind_speed: 0,
    ...sky,
  }));
const answer = (sky: Sky) => {
  global.fetch = jest.fn(async () => Response.json({ weather: dayOf(sky) })) as unknown as typeof fetch;
};

beforeEach(async () => {
  await AsyncStorage.clear();
  mockGranted.now = true;
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
});
afterEach(() => jest.restoreAllMocks());

let n = 0;
const item = (type: GarmentType, name: string, price: number, color = 'black'): Product =>
  ({
    id: `p${n++}`,
    slot: GARMENTS[type].slot,
    type,
    gender: 'men',
    name: { de: name, en: name },
    brand: name.split(' ')[0],
    colorHex: COLORS[color].hex,
    colorName: COLORS[color].name,
    fabrics: [],
    warmth: 3,
    formality: 3,
    styles: [],
    occasions: [],
    tier: 'mid',
    price,
    currency: 'EUR',
    shop: 'shop.example',
    source: 'channel3',
    url: 'https://shop.example/x',
    imageUrl: `https://img.example/${n}.jpg`,
  }) as Product;
const four = (type: GarmentType, name: string, price: number, color?: string) =>
  ['Milano', 'Oslo', 'Porto', 'Lyon'].map((brand, i) => item(type, `${brand} ${name}`, price + i, color));

const WARM = /Down|Padded|Wool Coat/;
const THIN = /Denim|pile|Vest/;
/** der Laden nennt das Falsche immer zuerst */
const stock = () => [
  ...four('sweater', 'Navy Merino Sweater', 40, 'navy'),
  ...four('trousers', 'Grey Wool Trousers', 50, 'grey'),
  ...four('loafers', 'Brown Suede Loafers', 60, 'brown'),
  ...four('loafers', 'Brown Leather Loafers', 60, 'brown'),
  ...four('jacket', 'Denim Jacket', 80, 'navy'),
  ...four('jacket', 'Giacca in pile', 80, 'navy'),
  ...four('jacket', 'Quilted Vest', 80, 'navy'),
  ...four('jacket', 'Down Winter Jacket', 90, 'navy'),
  ...four('jacket', 'Bomber Jacket', 90, 'navy'),
  ...four('jacket', 'Waterproof Rain Jacket', 90, 'navy'),
  ...four('coat', 'Wool Coat', 120, 'navy'),
  ...four('coat', 'Trench Coat', 120, 'navy'),
];

const looksFor = async (asked: OutfitRequest) => {
  // die KI vergisst die Jacke in jedem Outfit
  const pieces = [
    { type: 'sweater', query: "men's navy merino sweater", maxPrice: null },
    { type: 'trousers', query: "men's grey wool trousers", maxPrice: null },
    { type: 'loafers', query: "men's brown loafers", maxPrice: null },
  ];
  const outfits = [1, 2, 3].map((i) => ({ title: `Look ${i}`, description: '', pieces }));
  const out = { reply: '', suggestions: [], outfits };
  const res = await finishPlan(out as never, { locale: 'de', request: asked }, asked, { ...demoProvider, defer: true }, 'gemini');
  const all = stock();
  const queries: ProductQuery[] = [];
  const provider: ProductProvider = {
    id: 'channel3',
    async search(q) {
      queries.push(q);
      return all.filter((p) => p.type === q.type);
    },
    async pickPhotos(list) {
      return new Map(list.map((p) => [p.id, p.imageUrl ?? null]));
    },
  };
  const looks = await fulfillInBudget(res.deferred!.plans, {
    request: res.request,
    provider,
    diag: emptyDiag(),
    locale: 'de',
    generatedBy: 'gemini',
    usePlanText: true,
    extraShoes: false,
  });
  return { looks, queries: queries.filter((q) => q.slot === 'outer').map((q) => q.text) };
};
const nameOf = (o: Outfit, slot: string) => o.items.find((p) => p.slot === slot)?.name.en ?? null;

/** Wetter → gemessen, gefühlt, nass; `outer`: so muss die Jacke heißen (null = keine nötig) */
const CASES: [string, Sky, { temperature: number; feels: number; rain: boolean }, RegExp | null][] = [
  ['kalter Wintertag', { temperature: 3, wind_speed: 3 }, { temperature: 3, feels: 3, rain: false }, WARM],
  ['sehr kalter Wintertag', { temperature: -9, wind_speed: 12 }, { temperature: -9, feels: -15, rain: false }, WARM],
  ['Winter mit Regen', { temperature: 5, condition: 'rain', precipitation: 1 }, { temperature: 5, feels: 5, rain: true }, WARM],
  ['Winter mit starkem Wind', { temperature: 9, wind_speed: 50 }, { temperature: 9, feels: 4, rain: false }, WARM],
  ['kühler Herbsttag', { temperature: 11, wind_speed: 4 }, { temperature: 11, feels: 11, rain: false }, /Jacket|Coat|pile/],
  ['milder Frühlingstag', { temperature: 17, wind_speed: 8 }, { temperature: 17, feels: 17, rain: false }, null],
  [
    'Frühling mit Regen',
    { temperature: 17, condition: 'rain', precipitation: 1 },
    { temperature: 17, feels: 17, rain: true },
    /Rain|Trench/,
  ],
  ['heißer Sommertag', { temperature: 30, wind_speed: 10 }, { temperature: 30, feels: 30, rain: false }, null],
];

it.each(CASES)('%s: vom Wetterdienst bis zum fertigen Outfit', async (_name, sky, weather, outer) => {
  answer(sky);
  expect(await localWeather()).toMatchObject({ temperature: weather.temperature, feels: weather.feels });
  const request = await withWeather(base());
  expect(request).toMatchObject({ temperature: weather.feels, rain: weather.rain });
  // kommt bei der KI an
  expect(buildUserText({ locale: 'de', request }, request)).toContain(`"temperature":${weather.feels},"rain":${weather.rain}`);
  const { looks } = await looksFor(request);
  expect(looks).toHaveLength(3);
  for (const o of looks) {
    if (!outer) expect(nameOf(o, 'outer')).toBeNull();
    else {
      expect(nameOf(o, 'outer')).toMatch(outer);
      expect(nameOf(o, 'outer')).not.toMatch(/Vest/);
      if (weather.feels < 8) expect(nameOf(o, 'outer')).not.toMatch(THIN);
      if (weather.feels >= 15) expect(nameOf(o, 'outer')).not.toMatch(/Down/);
    }
    if (weather.rain) expect(nameOf(o, 'shoes')).toMatch(/Leather/);
    // das Outfit des Tages rechnet genauso
    expect(weatherFit(o, weather.feels, weather.rain)).not.toBeNull();
  }
  // auch beim Tauschen der Jacke gilt das Wetter
  if (outer && weather.feels < 8) {
    const jacket = looks[0].items.find((p) => p.slot === 'outer')!;
    const o = {
      ...looks[0],
      options: {
        outer: stock()
          .filter((p) => p.slot === 'outer')
          .map((p) => ({ ...p, photoOk: true })),
      },
    };
    const names = ratedAlternatives(jacket, o).map(({ p }) => p.name.en);
    expect(names.length).toBeGreaterThan(3);
    names.forEach((name) => expect(name).toMatch(/Down|Wool|Bomber|Rain/));
    names.forEach((name) => expect(name).not.toMatch(THIN));
  }
});

describe('fehlende Wetterdaten', () => {
  it('ohne Standort zählt die Jahreszeit in Deutschland: im Dezember mit warmer Jacke', async () => {
    mockGranted.now = false;
    const request = await withWeather(base());
    expect(request.temperature).toBe(seasonTemperature());
    (await looksFor(request)).looks.forEach((o) => expect(nameOf(o, 'outer')).toMatch(WARM));
  });

  it('Netz weg: die Vorhersage von heute gilt weiter, die von gestern nie', async () => {
    answer({ temperature: -4 });
    await localWeather();
    global.fetch = jest.fn(async () => Promise.reject(new Error('offline'))) as unknown as typeof fetch;
    jest.spyOn(Date, 'now').mockReturnValue(NOW + 5 * 60 * 60 * 1000);
    expect((await withWeather(base())).temperature).toBe(-4);
    jest.spyOn(Date, 'now').mockReturnValue(NOW + 24 * 60 * 60 * 1000);
    expect(await localWeather()).toBeNull();
    expect((await withWeather(base())).temperature).toBe(seasonTemperature());
  });

  it('keine Station in der Nähe (404): kein altes Wetter von woanders', async () => {
    answer({ temperature: -4 });
    await localWeather();
    global.fetch = jest.fn(async () => new Response('{}', { status: 404 })) as unknown as typeof fetch;
    jest.spyOn(Date, 'now').mockReturnValue(NOW + 5 * 60 * 60 * 1000);
    expect(await localWeather()).toBeNull();
  });

  it('selbst eingestellt geht vor, dann die Reise; dort zählt auch der Wind', async () => {
    answer({ temperature: -4 });
    expect((await withWeather(base({ temperature: 22 }))).temperature).toBe(22);
    const trip = { place: 'Sylt', month: null, temperature: 8, feels: 3, rain: false };
    expect((await withWeather(base({ trip }))).temperature).toBe(3);
    expect((await withWeather(base({ trip: { ...trip, feels: undefined } }))).temperature).toBe(8);
    expect(summarizeDays(dayOf({ temperature: 8, wind_speed: 40 }), 10)).toMatchObject({ temperature: 8, feels: 3 });
  });
});

/** echte Antworten von Bright Sky (DWD, CC BY 4.0) vom 27.12.2026, je Stunde: °C, Wind in km/h, Zustand, mm */
type Row = [number, number, string, number];
const REAL: Record<string, Row[]> = {
  Hamburg: [
    [9.4, 22.0, 'dry', 0.0],
    [9.1, 32.0, 'rain', 0.0],
    [8.5, 28.1, 'rain', 0.0],
    [7.8, 23.0, 'rain', 1.0],
    [6.8, 24.1, 'rain', 0.5],
    [6.2, 18.0, 'rain', 0.0],
    [5.8, 19.1, 'dry', 0.0],
    [6.1, 22.0, 'dry', 0.0],
    [5.7, 19.1, 'rain', 0.0],
    [5.1, 15.1, 'rain', 0.0],
    [5.6, 18.0, 'rain', 0.0],
    [6.2, 20.4, 'rain', 0.1],
    [6.5, 22.2, 'rain', 0.1],
    [6.7, 22.2, 'rain', 0.1],
    [6.7, 22.2, 'rain', 0.1],
    [6.7, 20.4, 'rain', 0.1],
    [6.5, 20.4, 'rain', 0.1],
    [6.3, 20.4, 'rain', 0.0],
    [6.4, 20.4, 'rain', 0.0],
    [6.5, 22.2, 'rain', 0.0],
    [6.7, 24.1, 'rain', 0.0],
    [6.6, 25.9, 'rain', 0.1],
    [6.6, 25.9, 'rain', 0.1],
    [6.8, 27.8, 'rain', 0.3],
  ],
  Brocken: [
    [1.2, 68.0, 'dry', 0.0],
    [0.9, 83.2, 'fog', 0.0],
    [0.9, 86.0, 'fog', 0.0],
    [0.9, 74.2, 'fog', 0.2],
    [0.6, 74.9, 'fog', 0.2],
    [-0.1, 74.2, 'fog', 0.2],
    [-0.7, 43.9, 'fog', 0.9],
    [-1.6, 55.1, 'fog', 0.1],
    [-2.1, 61.9, 'fog', 0.0],
    [-2.0, 52.9, 'fog', 0.0],
    [-2.0, 56.9, 'fog', 0.1],
    [-2.1, 55.5, 'fog', 0.0],
    [-2.3, 53.7, 'fog', 0.0],
    [-2.3, 53.7, 'fog', 0.0],
    [-2.4, 51.8, 'fog', 0.0],
    [-2.4, 50.0, 'fog', 0.0],
    [-2.5, 51.8, 'fog', 0.0],
    [-2.6, 53.7, 'fog', 0.0],
    [-2.7, 53.7, 'fog', 0.0],
    [-2.8, 55.5, 'fog', 0.0],
    [-2.7, 57.4, 'fog', 0.0],
    [-2.8, 61.1, 'fog', 0.0],
    [-2.9, 66.7, 'fog', 0.0],
    [-2.7, 68.5, 'fog', 0.0],
  ],
  München: [
    [3.8, 5.4, 'dry', 0.0],
    [3.5, 6.1, 'dry', 0.0],
    [3.2, 6.1, 'dry', 0.0],
    [2.2, 4.0, 'dry', 0.0],
    [2.6, 11.9, 'dry', 0.0],
    [3.7, 13.0, 'dry', 0.0],
    [4.9, 9.0, 'dry', 0.0],
    [5.1, 13.0, 'dry', 0.0],
    [5.4, 6.1, 'dry', 0.0],
    [5.3, 13.0, 'rain', 0.9],
    [5.0, 9.0, 'rain', 1.3],
    [3.7, 14.8, 'rain', 0.9],
    [3.7, 14.8, 'rain', 0.7],
    [3.8, 16.7, 'rain', 0.5],
    [3.9, 16.7, 'rain', 0.3],
    [3.9, 16.7, 'rain', 0.2],
    [3.7, 14.8, 'rain', 0.1],
    [3.4, 14.8, 'rain', 0.1],
    [3.2, 13.0, 'rain', 0.1],
    [3.3, 13.0, 'rain', 0.1],
    [3.5, 13.0, 'dry', 0.0],
    [3.6, 13.0, 'dry', 0.0],
    [3.6, 13.0, 'dry', 0.0],
    [3.7, 13.0, 'dry', 0.0],
  ],
};
it.each([
  ['Hamburg', { temperature: 6, feels: 3, kind: 'rain' }],
  ['Brocken', { temperature: -2, feels: -12, kind: 'dry' }],
  ['München', { temperature: 4, feels: 0, kind: 'rain' }],
])('echte Vorhersage %s', (place, expected) => {
  const hours = REAL[place].map(([temperature, wind_speed, condition, precipitation], h) => ({
    timestamp: `2026-12-27T${String(h).padStart(2, '0')}:00:00+01:00`,
    temperature,
    wind_speed,
    condition,
    precipitation,
  }));
  expect(summarizeWeather(hours, 9)).toMatchObject(expected);
});

it('gefühlte Temperatur: wie in den Tabellen der Wetterdienste, nie wärmer als gemessen', () => {
  const felt = (temperature: number, wind_speed: number | null) =>
    Math.round(feelsLike({ temperature, wind_speed, timestamp: '', precipitation: 0, condition: null }));
  expect([felt(0, 20), felt(-10, 30), felt(5, 40), felt(10, 10)]).toEqual([-5, -20, -1, 9]);
  expect([felt(3, null), felt(3, 0), felt(3, 4)]).toEqual([3, 3, 3]);
  for (const t of [-20, 0, 10, 20, 35]) for (const wind of [5, 20, 80]) expect(felt(t, wind)).toBeLessThanOrEqual(t);
});

it('dünne und warme Jacken auch in den anderen Sprachen der Shops', () => {
  const winter = base({ temperature: 3 });
  const thin = [
    'NAPAPIJRI Giacca In Pile',
    'Veste polaire homme',
    'Forro polar hombre',
    'Giacca di jeans',
    'Veste en jean brut',
    'Chaqueta vaquera',
    'Spijkerjas donkerblauw',
    'Giacca impermeabile',
    'Veste imperméable',
    'Coupe-vent léger',
    'Regnjacka svart',
    'Felpa con zip',
    'Smanicato trapuntato',
    'Chaleco acolchado',
  ];
  const warm = [
    'Piumino uomo nero',
    'Giacca imbottita',
    'Doudoune longue',
    'Veste matelassée',
    'Plumífero negro',
    'Chaqueta acolchada',
    'Gewatteerde winterjas',
    'Dunjacka',
    'Giubbotto in montone',
    'Cappotto in lana',
    'Pile Lined Trucker Jacket',
    'Polar Parka Down',
    'Leather Jacket',
    'Philippe Plein Jacket',
  ];
  expect([...thin, ...warm].filter((name) => tooThin('jacket', name, winter))).toEqual(thin);
});

it('an milden Tagen keine Winterjacke, eine leichte schon', () => {
  const spring = base({ temperature: 17 });
  const names = [
    'Down Jacket',
    'Winterjacke',
    'Shearling Aviator',
    'Parka',
    'Light Down Jacket',
    'Bomber Jacket',
    'Trench Coat',
    'Lightweight Parka',
  ];
  expect(names.filter((name) => wrongOuter('jacket', name, spring))).toEqual(names.slice(0, 4));
  expect(names.filter((name) => wrongOuter('jacket', name, base({ temperature: 9 })))).toEqual([]);
});

it('bei Regen: Wildleder hinter Leder, außer es war so geplant', () => {
  const suede = item('boots', 'Milano Suede Chelsea Boots', 100);
  const leather = item('boots', 'Milano Leather Chelsea Boots', 100);
  const points = (p: Product, query: string, rain: boolean) => pieceScore(p, { type: 'boots', query }, { temperature: 10, rain });
  const gap = (query: string, rain: boolean) => points(leather, query, rain) - points(suede, query, rain);
  expect(gap("men's black chelsea boots", true) - gap("men's black chelsea boots", false)).toBeCloseTo(1);
  expect(gap("men's black suede chelsea boots", true)).toBeCloseTo(gap("men's black suede chelsea boots", false));
});
