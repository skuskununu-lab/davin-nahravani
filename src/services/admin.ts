/**
 * Admin-Code auf Davins Handy: einmal in der App eingetippt, liegt nur im sicheren Speicher (Schlüsselbund) dieses
 * Geräts und geht als Kopfzeile an den Server (admin.server.ts). Er steht nie im App-Code.
 */
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { normalizeAdminCode } from '@/services/appAccess';

const KEY = 'ob.admin.v1';
let known: string | null | undefined;

export async function loadAdminCode(): Promise<string | null> {
  if (known !== undefined) return known;
  // im Browser gibt es keinen sicheren Speicher → dort kein Admin
  if (Platform.OS === 'web') return (known = null);
  try {
    known = await SecureStore.getItemAsync(KEY);
  } catch {
    return null;
  }
  return known;
}

export async function saveAdminCode(text: string): Promise<void> {
  const code = normalizeAdminCode(text);
  if (Platform.OS !== 'web') await SecureStore.setItemAsync(KEY, code);
  known = code;
}

export async function clearAdminCode(): Promise<void> {
  known = null;
  if (Platform.OS === 'web') return;
  try {
    await SecureStore.deleteItemAsync(KEY);
  } catch {
    // schon weg
  }
}
