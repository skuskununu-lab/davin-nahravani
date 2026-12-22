/**
 * Adresse der Server-Routen. In der App leer (die Routen laufen unter derselben Adresse wie die App);
 * Tests gegen den echten Server setzen hier die Server-Adresse.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { loadSessionToken } from '@/services/account/token';
import { ADMIN_HEADER, APP_HEADER, APP_TOKEN, DEVICE_HEADER, DEVICE_ID_PATTERN } from '@/services/appAccess';

export const apiConfig = { base: '' };

export const api = (path: string) => `${apiConfig.base}${path}`;

const DEVICE_KEY = 'ob.device.v1';
let deviceId: Promise<string> | null = null;

/** zufällige Nummer dieses Geräts (kein Name, keine Daten) – nur für das Tageslimit auf dem Server */
export function getDeviceId(): Promise<string> {
  deviceId ??= (async () => {
    try {
      const saved = await AsyncStorage.getItem(DEVICE_KEY);
      if (saved && DEVICE_ID_PATTERN.test(saved)) return saved;
    } catch {
      // Speicher nicht lesbar → neue Nummer
    }
    const fresh = `d-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    try {
      await AsyncStorage.setItem(DEVICE_KEY, fresh);
    } catch {
      // egal: dann gilt die Nummer nur bis zum nächsten Start
    }
    return fresh;
  })();
  return deviceId;
}

/** Kopfzeilen jeder Anfrage: Erkennungszeichen der App, Geräte-Nummer und – wenn angemeldet – der Anmelde-Ausweis
 *  (dann zählt das Tageslimit pro Konto, nicht nur pro Gerät: limits.ts) */
async function appHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { [APP_HEADER]: APP_TOKEN, [DEVICE_HEADER]: await getDeviceId() };
  const token = await loadSessionToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  // nur in Davins Test-Version gesetzt (Admin ohne Limits, admin.server.ts), nie in der Store-Version
  if (process.env.EXPO_PUBLIC_ADMIN_CODE) headers[ADMIN_HEADER] = process.env.EXPO_PUBLIC_ADMIN_CODE;
  return headers;
}

/** POST an eine Server-Route, mit dem Erkennungszeichen der App (sonst lehnt der Server ab).
 *  trace = zufällige Nummer der Outfit-Anfrage (Zeitmessung, timing.ts) – nichts Persönliches */
export async function postApi(path: string, body: unknown, signal?: AbortSignal, trace?: string): Promise<Response> {
  return fetch(api(path), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await appHeaders()), ...(trace ? { 'x-ob-trace': trace } : {}) },
    body: JSON.stringify(body),
    signal,
  });
}

/** GET an eine Server-Route, mit denselben Kopfzeilen */
export async function getApi(path: string, signal?: AbortSignal): Promise<Response> {
  return fetch(api(path), { headers: await appHeaders(), signal });
}
