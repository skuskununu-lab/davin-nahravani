/**
 * Konto-Daten zwischen Handy und Cloud abgleichen (Davin 20.12.):
 * - Gast → Konto: alle Gast-Daten (Outfits, Merkliste, Schrank, Vorlieben, Formular) gehen ins Konto über.
 * - Anmelden auf einem Handy: Cloud-Daten und Handy-Daten werden zusammengeführt, nichts geht verloren,
 *   doppelte Einträge (gleiche ID) gibt es nur einmal.
 * - Danach wird jede Änderung kurz verzögert in die Cloud gespeichert – aber erst, wenn der erste Abgleich
 *   geklappt hat (sonst würde ein leeres Handy die Cloud überschreiben).
 * Schrank-Fotos und eigene Fotos bleiben auf dem Handy (zu groß für die Cloud).
 */
import { APP_HEADER, APP_TOKEN, DEVICE_HEADER } from '@/services/appAccess';
import { api, getDeviceId } from '@/services/api';
import type { OutfitRequest, Outfit, Preferences, TasteProfile } from '@/services/types';
import type { WishItem } from '@/services/wishlist';
import { keys, loadJson, loadJsonSplit, removeSplit, saveJson, saveJsonSplit } from '@/state/storage';

import { clearSessionToken, loadSessionToken } from './token';

export const GUEST_ID = 'demo';

export interface AccountBlob {
  v: 1;
  updatedAt: number;
  saved: Outfit[];
  wishlist: WishItem[];
  taste: TasteProfile | null;
  prefs: Preferences | null;
  form: Partial<OutfitRequest> | null;
  onboarded: boolean;
}

/** Liste a zuerst, dann alles aus b, was in a noch fehlt (gleiche ID = derselbe Eintrag) */
export function mergeById<T extends { id: string }>(a: T[], b: T[]): T[] {
  const seen = new Set(a.map((x) => x.id));
  return [...a, ...b.filter((x) => !seen.has(x.id))];
}

const isEmptyPrefs = (p: Partial<Preferences> | null | undefined) =>
  !p ||
  (!p.notes &&
    !p.likeColors?.length &&
    !p.avoidColors?.length &&
    !p.likeTypes?.length &&
    !p.avoidTypes?.length &&
    !p.likeBrands?.length);

const isEmptyTaste = (t: TasteProfile | null | undefined) => !t || !t.events;

/** Fotos vom Handy (data:-Adressen) und ihre freigestellten Bilder nicht in die Cloud schicken */
function cloudOutfit(o: Outfit): Outfit {
  const strip = <T extends { imageUrl?: string }>(p: T): T =>
    p.imageUrl?.startsWith('data:') ? { ...p, imageUrl: undefined, cutout: undefined } : p;
  return { ...o, items: o.items.map(strip), options: undefined };
}

export function toBlob(d: Omit<AccountBlob, 'v' | 'updatedAt'>, now = Date.now()): AccountBlob {
  return {
    v: 1,
    updatedAt: now,
    saved: d.saved.map(cloudOutfit),
    wishlist: d.wishlist.filter((w) => !w.imageUrl?.startsWith('data:')),
    taste: d.taste,
    prefs: d.prefs,
    form: d.form ? { ...d.form, ownItemIds: [] } : null,
    onboarded: d.onboarded,
  };
}

/** Handy-Daten (zuerst, weil aktueller) mit Cloud-Daten zusammenführen */
export function mergeBlob(local: Omit<AccountBlob, 'v' | 'updatedAt'>, cloud: AccountBlob | null) {
  if (!cloud) return local;
  return {
    saved: mergeById(local.saved, cloud.saved ?? []),
    wishlist: mergeById(local.wishlist, cloud.wishlist ?? []),
    taste: isEmptyTaste(local.taste) ? (cloud.taste ?? local.taste) : local.taste,
    prefs: isEmptyPrefs(local.prefs) ? (cloud.prefs ?? local.prefs) : local.prefs,
    form: local.form ?? cloud.form,
    onboarded: local.onboarded || !!cloud.onboarded,
  };
}

/**
 * Gast → Konto auf diesem Handy: Gast-Daten unter die Konto-ID legen (mit schon vorhandenen Konto-Daten
 * zusammengeführt) und danach die Gast-Kopie löschen, damit nichts doppelt existiert.
 */
export async function adoptGuestData(uid: string): Promise<void> {
  if (uid === GUEST_ID) return;
  const lists: [(id: string) => string, boolean][] = [
    [keys.saved, true],
    [keys.wishlist, false],
    [keys.wardrobe, true],
    [keys.formRefs, true],
  ];
  for (const [key, split] of lists) {
    const load = split ? loadJsonSplit : loadJson;
    const guest = await load<{ id: string }[]>(key(GUEST_ID), []);
    if (!guest.length) continue;
    const mine = await load<{ id: string }[]>(key(uid), []);
    await (split ? saveJsonSplit : saveJson)(key(uid), mergeById(mine, guest));
  }
  // zuletzt erstellte Outfits: nur die neuesten, nie zwei Runden gemischt
  const looks = await loadJsonSplit<{ id: string }[]>(keys.looks(GUEST_ID), []);
  if (looks.length) await saveJsonSplit(keys.looks(uid), looks);
  for (const key of [keys.taste, keys.prefs, keys.form, keys.ratings]) {
    const guest = await loadJson<unknown>(key(GUEST_ID), null);
    if (guest !== null && (await loadJson<unknown>(key(uid), null)) === null) await saveJson(key(uid), guest);
  }
  if (await loadJson<boolean>(keys.onboarded(GUEST_ID), false)) await saveJson(keys.onboarded(uid), true);
  for (const key of [...lists.map(([k]) => k), keys.looks, keys.taste, keys.prefs, keys.form, keys.ratings, keys.onboarded]) {
    await removeSplit(key(GUEST_ID));
  }
}

async function accountFetch(method: 'GET' | 'PUT' | 'DELETE', body?: unknown): Promise<Response | null> {
  const token = await loadSessionToken();
  if (!token) return null;
  try {
    return await fetch(api('/api/account'), {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        [APP_HEADER]: APP_TOKEN,
        [DEVICE_HEADER]: await getDeviceId(),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    return null;
  }
}

/** Cloud-Daten holen: Daten · null (noch nichts gespeichert) · 'error' (nicht erreichbar → nicht hochladen!) */
export async function fetchAccount(): Promise<AccountBlob | null | 'error'> {
  const res = await accountFetch('GET');
  if (!res?.ok) return 'error';
  try {
    const data = (await res.json()) as AccountBlob | null;
    return data && data.v === 1 ? data : null;
  } catch {
    return 'error';
  }
}

export async function pushAccount(blob: AccountBlob): Promise<boolean> {
  return (await accountFetch('PUT', blob))?.ok ?? false;
}

/** Konto auf dem Server löschen (Apple: mit frischem Code zum Widerrufen). true = gelöscht. */
export async function deleteAccountRemote(appleCode?: string | null): Promise<boolean> {
  const res = await accountFetch('DELETE', { appleCode: appleCode ?? undefined });
  // 501 = Cloud-Speicher nicht eingerichtet → dort liegt auch nichts
  if (!res || (!res.ok && res.status !== 501)) return false;
  await clearSessionToken();
  return true;
}


/**
 * Abgleich auf Speicher-Ebene: Handy-Daten des Kontos + Cloud → zusammenführen → auf dem Handy speichern →
 * in die Cloud schicken. Rückgabe: zusammengeführte Daten, oder null wenn die Cloud nicht erreichbar war.
 */
export async function syncAccount(uid: string): Promise<ReturnType<typeof mergeBlob> | null> {
  const cloud = await fetchAccount();
  if (cloud === 'error') return null;
  const local = {
    saved: await loadJsonSplit<Outfit[]>(keys.saved(uid), []),
    wishlist: await loadJson<WishItem[]>(keys.wishlist(uid), []),
    taste: await loadJson<TasteProfile | null>(keys.taste(uid), null),
    prefs: await loadJson<Preferences | null>(keys.prefs(uid), null),
    form: await loadJson<Partial<OutfitRequest> | null>(keys.form(uid), null),
    onboarded: (await loadJson<boolean | null>(keys.onboarded(uid), null)) ?? false,
  };
  const merged = mergeBlob(local, cloud);
  await saveJsonSplit(keys.saved(uid), merged.saved);
  await saveJson(keys.wishlist(uid), merged.wishlist);
  if (merged.taste) await saveJson(keys.taste(uid), merged.taste);
  if (merged.prefs) await saveJson(keys.prefs(uid), merged.prefs);
  if (merged.form) await saveJson(keys.form(uid), merged.form);
  if (merged.onboarded) await saveJson(keys.onboarded(uid), true);
  await pushAccount(toBlob(merged));
  return merged;
}
