/**
 * Speichern auf dem Gerät (AsyncStorage).
 * Später: Konto-Daten zusätzlich in einer Cloud-Datenbank (z. B. Supabase
 * oder Firebase), damit Outfits auf allen Geräten da sind.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export async function loadJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export async function saveJson(key: string, value: unknown): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.warn('[storage] could not save', key, error);
  }
}

export async function removeKey(key: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(key);
  } catch {
    // egal
  }
}

export const keys = {
  user: 'ob.user',
  locale: 'ob.locale',
  saved: (userId: string) => `ob.saved.${userId}`,
  taste: (userId: string) => `ob.taste.${userId}`,
  wardrobe: (userId: string) => `ob.wardrobe.${userId}`,
  prefs: (userId: string) => `ob.prefs.${userId}`,
  form: (userId: string) => `ob.form.${userId}`,
  formRefs: (userId: string) => `ob.formRefs.${userId}`,
  onboarded: (userId: string) => `ob.onboarded.${userId}`,
  settings: 'ob.settings',
};
