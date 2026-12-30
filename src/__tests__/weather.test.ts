/**
 * Wetter am Ort (Bright Sky / DWD): Zusammenfassung der Stundenwerte für das Outfit des Tages.
 */
import * as Location from 'expo-location';

import { localWeather, summarizeWeather } from '@/services/weather';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('expo-location', () => ({
  Accuracy: { Low: 2 },
  getForegroundPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
  requestForegroundPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
  getLastKnownPositionAsync: jest.fn(async () => ({ coords: { latitude: 53.5511, longitude: 9.9937 } })),
  getCurrentPositionAsync: jest.fn(async () => null),
  reverseGeocodeAsync: jest.fn(async () => [{ city: 'Hamburg' }]),
}));

const hour = (h: number, temperature: number, condition = 'dry', precipitation = 0, prob: number | null = null) => ({
  timestamp: `2026-12-20T${String(h).padStart(2, '0')}:00:00+01:00`,
  temperature,
  precipitation,
  precipitation_probability: prob,
  condition,
});

it('nimmt den Rest des Tages (ab jetzt bis 21 Uhr) für die Temperatur', () => {
  const hours = [hour(3, -5), hour(8, 2), hour(12, 6), hour(14, 8), hour(18, 4), hour(23, -3)];
  const w = summarizeWeather(hours, 12)!;
  expect(w.temperature).toBe(6); // (6 + 8 + 4) / 3
  expect(w.min).toBe(4);
  expect(w.max).toBe(8);
  expect(w.kind).toBe('dry');
  // vor 7 Uhr zählt der ganze Tag von 7 bis 21 Uhr
  expect(summarizeWeather(hours, 2)!.temperature).toBe(5); // 8–21 Uhr: (2+6+8+4)/4
});

it('erkennt Regen und Schnee erst ab zwei nassen Stunden', () => {
  const oneShower = [hour(10, 5, 'rain'), hour(11, 5), hour(12, 6)];
  expect(summarizeWeather(oneShower, 9)!.kind).toBe('dry');
  const rainy = [hour(10, 5, 'rain'), hour(11, 5, 'dry', 0.8), hour(12, 6)];
  expect(summarizeWeather(rainy, 9)!.kind).toBe('rain');
  const likely = [hour(10, 5, 'dry', 0, 70), hour(11, 5, 'dry', 0, 60)];
  expect(summarizeWeather(likely, 9)!.kind).toBe('rain');
  const snowy = [hour(10, -1, 'snow'), hour(11, -1, 'snow')];
  expect(summarizeWeather(snowy, 9)!.kind).toBe('snow');
});

it('ohne Werte kein Wetter', () => {
  expect(summarizeWeather([], 12)).toBeNull();
});

describe('Wetter am Ort holen', () => {
  const AsyncStorage = require('@react-native-async-storage/async-storage');
  beforeEach(async () => {
    await AsyncStorage.clear();
    global.fetch = jest.fn(async (url: string) => {
      const date = new URL(url).searchParams.get('date');
      const weather = Array.from({ length: 24 }, (_, h) => ({
        timestamp: `${date}T${String(h).padStart(2, '0')}:00:00+01:00`,
        temperature: 3,
        precipitation: 0,
        condition: 'dry',
      }));
      return new Response(JSON.stringify({ weather }));
    }) as unknown as typeof fetch;
  });

  it('schickt nur den ungefähren Ort (gerundet) und merkt sich das Wetter 3 Stunden', async () => {
    const w = await localWeather();
    expect(w?.temperature).toBe(3);
    const url = (global.fetch as jest.Mock).mock.calls[0][0] as string;
    expect(url).toContain('lat=53.6');
    expect(url).toContain('lon=10');
    expect(url).not.toContain('9.99');
    await localWeather();
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('ohne Erlaubnis, ohne Netz oder außerhalb Deutschlands: kein Wetter (App nimmt das Formular)', async () => {
    (Location.getForegroundPermissionsAsync as jest.Mock).mockResolvedValueOnce({ granted: false, canAskAgain: false });
    expect(await localWeather()).toBeNull();
    (global.fetch as jest.Mock).mockResolvedValueOnce(new Response('{}', { status: 404 }));
    expect(await localWeather()).toBeNull();
    (global.fetch as jest.Mock).mockRejectedValueOnce(new Error('offline'));
    expect(await localWeather()).toBeNull();
  });
});
