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

/** löscht alle Einträge, auf deren Namen `match` zutrifft */
export async function removeKeys(match: (key: string) => boolean): Promise<void> {
  try {
    await AsyncStorage.multiRemove((await AsyncStorage.getAllKeys()).filter(match));
  } catch {
    // egal
  }
}

export const keys = {
  user: 'ob.user',
  locale: 'ob.locale',
  saved: (userId: string) => `ob.saved.${userId}`,
  /** zuletzt erstellte Outfits (Ergebnis-Seite) */
  looks: (userId: string) => `ob.looks.${userId}`,
  taste: (userId: string) => `ob.taste.${userId}`,
  wardrobe: (userId: string) => `ob.wardrobe.${userId}`,
  wishlist: (userId: string) => `ob.wishlist.${userId}`,
  ratings: (userId: string) => `ob.ratings.${userId}`,
  prefs: (userId: string) => `ob.prefs.${userId}`,
  form: (userId: string) => `ob.form.${userId}`,
  formRefs: (userId: string) => `ob.formRefs.${userId}`,
  onboarded: (userId: string) => `ob.onboarded.${userId}`,
  settings: 'ob.settings',
  guestReminder: 'ob.guestReminder.v1',
};

/*
 * Große Fotos getrennt speichern (Davin 17.12., Fehler F2): Android liest einen Eintrag nur bis ca. 2 MB.
 * Liegen alle Schrank-Fotos in EINEM Eintrag, ist die Grenze nach ca. 20 Teilen erreicht und der ganze
 * Schrank wäre nicht mehr lesbar. Darum kommt jeder lange Text (Foto als data:-Adresse oder base64)
 * unter einen eigenen Schlüssel `<key>.big.<prüfsumme>`; im Haupteintrag steht nur ein Verweis.
 */
const BIG_MIN = 20_000;
const BIG_MARK = 'ob-big:';

function checksum(text: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 0x01000193) >>> 0;
    b = Math.imul(b ^ text.charCodeAt(i), 0x811c9dc5) >>> 0;
  }
  return `${a.toString(36)}${b.toString(36)}${text.length.toString(36)}`;
}

/** ersetzt lange Texte durch Verweise; `found` sammelt Verweis → Text */
function splitBig(value: unknown, found: Map<string, string>): unknown {
  if (typeof value === 'string') {
    if (value.length < BIG_MIN) return value;
    const id = checksum(value);
    found.set(id, value);
    return BIG_MARK + id;
  }
  if (Array.isArray(value)) return value.map((v) => splitBig(v, found));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, splitBig(v, found)]));
  }
  return value;
}

function joinBig(value: unknown, parts: Map<string, string>): unknown {
  if (typeof value === 'string') {
    if (!value.startsWith(BIG_MARK)) return value;
    return parts.get(value.slice(BIG_MARK.length)) ?? '';
  }
  if (Array.isArray(value)) return value.map((v) => joinBig(v, parts));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, joinBig(v, parts)]));
  }
  return value;
}

/** Speichern pro Schlüssel nacheinander, sonst könnte ein älterer Stand Fotos eines neueren löschen */
const splitQueue = new Map<string, Promise<void>>();

/** wie saveJson, aber Fotos liegen in eigenen Einträgen; nicht mehr gebrauchte Fotos werden gelöscht */
export function saveJsonSplit(key: string, value: unknown): Promise<void> {
  const next = (splitQueue.get(key) ?? Promise.resolve()).then(() => writeSplit(key, value));
  splitQueue.set(key, next);
  return next;
}

async function writeSplit(key: string, value: unknown): Promise<void> {
  try {
    const found = new Map<string, string>();
    const main = splitBig(value, found);
    const prefix = `${key}.big.`;
    const existing = new Set((await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(prefix)));
    const fresh = [...found].filter(([id]) => !existing.has(prefix + id));
    if (fresh.length) await AsyncStorage.multiSet(fresh.map(([id, text]) => [prefix + id, text]));
    await AsyncStorage.setItem(key, JSON.stringify(main));
    const unused = [...existing].filter((k) => !found.has(k.slice(prefix.length)));
    if (unused.length) await AsyncStorage.multiRemove(unused);
  } catch (error) {
    console.warn('[storage] could not save', key, error);
  }
}

/** liest, was saveJsonSplit (oder früher saveJson) gespeichert hat */
export async function loadJsonSplit<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as unknown;
    const prefix = `${key}.big.`;
    const ids = [...raw.matchAll(new RegExp(`"${BIG_MARK}([a-z0-9]+)"`, 'g'))].map((m) => m[1]);
    if (!ids.length) return parsed as T;
    const pairs = await AsyncStorage.multiGet([...new Set(ids)].map((id) => prefix + id));
    const parts = new Map(pairs.filter(([, v]) => v != null).map(([k, v]) => [k.slice(prefix.length), v as string]));
    return joinBig(parsed, parts) as T;
  } catch {
    return fallback;
  }
}

/** löscht einen Eintrag samt seiner Fotos */
export async function removeSplit(key: string): Promise<void> {
  try {
    const prefix = `${key}.big.`;
    const big = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(prefix));
    await AsyncStorage.multiRemove([key, ...big]);
  } catch {
    // egal
  }
}

/** „Alle Daten löschen“: alles, was die App gespeichert hat – nur die zufällige Geräte-Nummer bleibt (Tageslimit) */
export async function removeAllAppData(): Promise<void> {
  await removeKeys((k) => k.startsWith('ob.') && k !== 'ob.device.v1');
}
