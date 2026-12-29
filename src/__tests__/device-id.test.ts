/**
 * Geräte-Nummer (Davin 29.12.): App löschen und neu installieren bringt keine neuen Gratis-Runden.
 * Der Schlüsselbund des iPhones ist hier nachgebaut, auf einem echten iPhone ist das noch zu prüfen.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
const mockChain = new Map<string, string>();
let mockLocked = false;
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (key: string) => {
    if (mockLocked) throw new Error('locked');
    return mockChain.get(key) ?? null;
  },
  setItemAsync: async (key: string, value: string) => {
    if (mockLocked) throw new Error('locked');
    mockChain.set(key, value);
  },
}));

const KEY = 'ob.device.v1';
/** App neu gestartet: die Datei wird frisch geladen */
const start = (): Promise<string> => {
  let id!: Promise<string>;
  jest.isolateModules(() => {
    id = (require('@/services/api') as typeof import('@/services/api')).getDeviceId();
  });
  return id;
};

beforeEach(async () => {
  mockChain.clear();
  mockLocked = false;
  await AsyncStorage.clear();
});

test('neu installiert (App-Speicher leer, Schlüsselbund noch da): dieselbe Nummer', async () => {
  const first = await start();
  await AsyncStorage.clear();
  expect(await start()).toBe(first);
});

test('wer die App schon hat, behält die bisherige Nummer', async () => {
  await AsyncStorage.setItem(KEY, 'd-bisher-12345');
  expect(await start()).toBe('d-bisher-12345');
  await AsyncStorage.clear();
  expect(await start()).toBe('d-bisher-12345');
});

test('Schlüsselbund nicht lesbar: die App läuft mit der Nummer aus dem App-Speicher weiter', async () => {
  const first = await start();
  mockLocked = true;
  expect(await start()).toBe(first);
  await AsyncStorage.clear();
  expect(await start()).toMatch(/^d-/);
});
