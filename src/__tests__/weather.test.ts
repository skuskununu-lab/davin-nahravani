/**
 * Wetter am Ort (Bright Sky / DWD): Zusammenfassung der Stundenwerte für das Outfit des Tages.
 */
import { summarizeWeather } from '@/services/weather';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('expo-location', () => ({}));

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
