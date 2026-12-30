/**
 * Foto-Prüfungen auf dem Handy merken: ein Teil, das schon einmal geprüft wurde, kostet nie wieder Gemini
 * und kommt sofort (Neu mischen, Tauschen, nächste Anfrage). Davin 16.12. 23:08: schneller und Guthaben sparen.
 */
import type { Product } from '@/services/types';
import { loadJson, saveJson } from '@/state/storage';

import { currentPhoto, isAngledFallback, isTurned, photoVerdictKey, strictPhoto, withoutMark } from './types';

const KEY = 'ob.photoVerdicts.v1';
/** so viele Teile merkt sich das Handy (die ältesten fliegen raus) */
const MAX = 2500;
/** wie auf dem Server (VERDICT_TTL_S): nach 30 Tagen wird neu geprüft, ein falsches Ergebnis bleibt nie für immer */
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

let memory: Map<string, string | null> | null = null;
/** wann das Teil geprüft wurde */
const checkedAt = new Map<string, number>();
/** stark gedrehte Paare (isTurned): in `memory` stehen sie als „kein Foto passt“, ihr Foto für die Notlösung hier */
const turned = new Map<string, string>();
let loading: Promise<Map<string, string | null>> | null = null;

export function deviceVerdicts(): Promise<Map<string, string | null>> {
  if (memory) return Promise.resolve(memory);
  loading ??= loadJson<[string, string | null, number?, string?][]>(KEY, []).then((list) => {
    // Einträge ohne Datum sind von vor dem 24.12.: ihre Schlüssel passen zu keinem Teil mehr
    const valid = (Array.isArray(list) ? list : []).filter(([, , at]) => at && Date.now() - at < MAX_AGE_MS);
    valid.forEach(([key, , at, photo]) => {
      checkedAt.set(key, at!);
      if (photo) turned.set(key, photo);
    });
    memory = new Map(valid.map(([key, url]) => [key, url]));
    return memory;
  });
  return loading;
}

/** Prüfungen, die gerade laufen, je Teil */
const running = new Map<string, Promise<unknown>>();

/** Dasselbe Teil nie zweimal gleichzeitig prüfen und bezahlen (Davin 29.12.): läuft gerade seine Prüfung, auf sie warten */
export const runningCheck = (p: Product): Promise<unknown> | undefined => running.get(photoVerdictKey(p));

export function noteCheck<T>(products: Product[], check: Promise<T>): Promise<T> {
  const keys = products.map(photoVerdictKey);
  keys.forEach((key) => running.set(key, check));
  return check.finally(() => keys.forEach((key) => running.get(key) === check && running.delete(key)));
}

/** schon bekanntes Ergebnis: Foto-URL, null (kein Foto passt) oder undefined (noch nie geprüft / noch nicht geladen) */
export function knownVerdict(p: Product): string | null | undefined {
  const known = memory?.get(photoVerdictKey(p));
  return known === undefined ? undefined : currentPhoto(p, known);
}

/** stark gedrehtes Paar (nur Notlösung, siehe isTurned): sein Foto mit Markierung, sonst null */
export function turnedPhoto(p: Product): string | null {
  return currentPhoto(p, turned.get(photoVerdictKey(p)) ?? null);
}

/** Ansicht (Schuhe, Regel 6l): 0 = von vorne, 1 = Notlösung schräg von der Seite, 2 = stark gedreht */
export const viewRank = (p: Product): number => (turnedPhoto(p) ? 2 : Number(isAngledFallback(knownVerdict(p))));

/** Teil mit seinem geprüften Foto; durchgefallen → null, noch nie geprüft → unverändert */
export function checkedVersion(p: Product): Product | null {
  const url = knownVerdict(p);
  if (url === null) return null;
  return url && !p.photoOk ? { ...p, imageUrl: withoutMark(url), photoOk: true } : p;
}

export async function rememberVerdicts(entries: [Product, string | null][]): Promise<void> {
  if (!entries.length) return;
  // schon geladen → sofort merken: die Liste wird gleich danach neu gezeichnet
  const store = memory ?? (await deviceVerdicts());
  entries.forEach(([p, url]) => {
    const key = photoVerdictKey(p);
    store.delete(key);
    store.set(key, strictPhoto(url));
    if (isTurned(url)) turned.set(key, url!);
    else turned.delete(key);
    checkedAt.set(key, Date.now());
  });
  while (store.size > MAX) {
    const oldest = store.keys().next().value as string;
    store.delete(oldest);
    checkedAt.delete(oldest);
    turned.delete(oldest);
  }
  await save(store);
}

/** Speichern bündeln: läuft schon ein Speichervorgang, wird danach nur EINMAL nachgespeichert (statt bei jedem Teil) */
let saving: Promise<void> | null = null;
let dirty = false;
function save(store: Map<string, string | null>): Promise<void> {
  if (saving) {
    dirty = true;
    return saving;
  }
  saving = saveJson(
    KEY,
    [...store].map(([key, url]) => [key, url, checkedAt.get(key), turned.get(key)]),
  ).finally(() => {
    saving = null;
    if (dirty) {
      dirty = false;
      void save(store);
    }
  });
  return saving;
}

/** nur für Tests */
export function resetDeviceVerdicts(): void {
  checkedAt.clear();
  turned.clear();
  memory = null;
  loading = null;
  dirty = false;
}

/** nach „Alle Daten löschen“: auch im Arbeitsspeicher vergessen */
export function forgetVerdicts(): void {
  checkedAt.clear();
  turned.clear();
  memory = null;
  loading = null;
}
