/**
 * Foto-Prüfungen auf dem Handy merken: ein Teil, das schon einmal geprüft wurde, kostet nie wieder Gemini
 * und kommt sofort (Neu mischen, Tauschen, nächste Anfrage). Davin 16.12. 23:08: schneller und Guthaben sparen.
 */
import type { Product } from '@/services/types';
import { loadJson, saveJson } from '@/state/storage';

import { photoVerdictKey } from './types';

const KEY = 'ob.photoVerdicts.v1';
/** so viele Teile merkt sich das Handy (die ältesten fliegen raus) */
const MAX = 4000;

let memory: Map<string, string | null> | null = null;
let loading: Promise<Map<string, string | null>> | null = null;

export function deviceVerdicts(): Promise<Map<string, string | null>> {
  if (memory) return Promise.resolve(memory);
  loading ??= loadJson<[string, string | null][]>(KEY, []).then((list) => {
    memory = new Map(Array.isArray(list) ? list : []);
    return memory;
  });
  return loading;
}

/** schon bekanntes Ergebnis: Foto-URL, null (kein Foto passt) oder undefined (noch nie geprüft / noch nicht geladen) */
export function knownVerdict(p: Product): string | null | undefined {
  return memory?.get(photoVerdictKey(p));
}

export async function rememberVerdicts(entries: [Product, string | null][]): Promise<void> {
  if (!entries.length) return;
  const store = await deviceVerdicts();
  entries.forEach(([p, url]) => {
    const key = photoVerdictKey(p);
    store.delete(key);
    store.set(key, url);
  });
  while (store.size > MAX) store.delete(store.keys().next().value as string);
  await saveJson(KEY, [...store.entries()]);
}

/** nur für Tests */
export function resetDeviceVerdicts(): void {
  memory = null;
  loading = null;
}
