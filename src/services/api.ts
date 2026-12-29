/**
 * Adresse der Server-Routen. In der App leer (die Routen laufen unter derselben Adresse wie die App);
 * Tests gegen den echten Server setzen hier die Server-Adresse.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { loadAdminCode } from '@/services/admin';
import { loadSessionToken } from '@/services/account/token';
import { ADMIN_HEADER, APP_HEADER, APP_TOKEN, DEVICE_HEADER, DEVICE_ID_PATTERN } from '@/services/appAccess';

export const apiConfig = { base: '' };

export const api = (path: string) => `${apiConfig.base}${path}`;

const DEVICE_KEY = 'ob.device.v1';
let deviceId: Promise<string> | null = null;

/**
 * zufällige Nummer dieses Geräts (kein Name, keine Daten) – nur für die Limits auf dem Server. Auf dem iPhone steht sie
 * im Schlüsselbund, der das Löschen der App überdauert: neu installieren bringt keine neuen Gratis-Runden (Davin 29.12.).
 */
export function getDeviceId(): Promise<string> {
  deviceId ??= (async () => {
    const chain = Platform.OS === 'ios' ? await valid(SecureStore.getItemAsync(DEVICE_KEY)) : null;
    const saved = chain ?? (await valid(AsyncStorage.getItem(DEVICE_KEY)));
    const id = saved ?? `d-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    // geht das Speichern nicht, gilt die Nummer nur bis zum nächsten Start
    if (Platform.OS === 'ios' && !chain) await SecureStore.setItemAsync(DEVICE_KEY, id).catch(() => {});
    if (!saved) await AsyncStorage.setItem(DEVICE_KEY, id).catch(() => {});
    return id;
  })();
  return deviceId;
}

/** gelesene Nummer, null wenn keine da ist oder der Speicher gerade nicht lesbar ist */
const valid = (read: Promise<string | null>) =>
  read.then(
    (id) => (id && DEVICE_ID_PATTERN.test(id) ? id : null),
    () => null,
  );

/** Kopfzeilen jeder Anfrage: Erkennungszeichen der App, Geräte-Nummer und – wenn angemeldet – der Anmelde-Ausweis
 *  (dann zählt das Limit pro Konto, nicht nur pro Gerät: limits.ts) */
async function appHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { [APP_HEADER]: APP_TOKEN, [DEVICE_HEADER]: await getDeviceId() };
  const token = await loadSessionToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  // nur auf Davins Handy eingetippt (admin.ts)
  const admin = await loadAdminCode();
  if (admin) headers[ADMIN_HEADER] = admin;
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
