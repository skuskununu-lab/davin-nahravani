/**
 * Zuverlässige Shop-Links (Davin 22.12.): vor dem Öffnen kostenlos nachsehen, ob das Teil noch kaufbar ist und welcher
 * Link gerade gilt (/api/fresh – keine Suche, keine KI). Meldet jemand „Link geht nicht“, kommt der nächste echte Shop
 * dran, der dieses Teil laut Channel3 führt. Gibt es keinen, öffnet die App ehrlich eine Internet-Suche – ein
 * Produktlink wird nie erfunden.
 */
import type { Product } from '@/services/types';
import { loadJson, saveJson } from '@/state/storage';

import { applyFresh, fetchFresh, type Fresh } from './fresh';
import { linkIsBad, markBadLink, setBadLinks } from './badLinks';

/** beim Antippen: älter als das → schnell nachsehen */
const TAP_FRESH_MS = 10 * 60 * 1000;
/** länger wartet niemand auf einen Shop-Link; danach öffnet der bekannte Link */
const TAP_WAIT_MS = 3_500;
const STORE = 'ob.badLinks.v1';

let loaded: Promise<void> | null = null;
/** gemeldete Links vom Handy laden (einmal) */
export function loadBadLinks(): Promise<void> {
  loaded ??= loadJson<Record<string, number>>(STORE, {}).then(setBadLinks);
  return loaded;
}

/** aktueller Stand vor dem Öffnen; null = nicht (rechtzeitig) prüfbar → bekannten Link nehmen */
export async function checkBeforeOpen(p: Product, now = Date.now()): Promise<Fresh | null> {
  if (p.source !== 'channel3') return null;
  await loadBadLinks();
  if (p.checkedAt && now - p.checkedAt <= TAP_FRESH_MS && !linkIsBad(p.id, p.shop)) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooSlow = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), TAP_WAIT_MS);
  });
  const fresh = await Promise.race([fetchFresh([p], now, TAP_FRESH_MS), tooSlow]);
  clearTimeout(timer);
  return fresh?.get(p.id) ?? null;
}

/** „Link geht nicht“: diesen Shop für das Teil merken und den nächsten echten Shop nehmen (null = es gibt keinen) */
export async function otherShop(p: Product): Promise<Fresh | null> {
  if (p.source !== 'channel3') return null;
  await loadBadLinks();
  await saveJson(STORE, markBadLink(p.id, p.shop));
  const fresh = (await fetchFresh([p])).get(p.id);
  if (fresh?.status !== 'ok') return null;
  const next = applyFresh(p, fresh);
  return next.shop !== p.shop && !linkIsBad(p.id, next.shop) ? fresh : null;
}

/** keine Produktseite, sondern offen so benannt: eine Internet-Suche nach Marke und Name */
export function webSearchUrl(p: Product, locale: 'de' | 'en'): string {
  const name = p.name[locale];
  const words = name.toLowerCase().includes(p.brand.toLowerCase()) ? name : `${p.brand} ${name}`;
  return `https://www.google.com/search?q=${encodeURIComponent(words)}`;
}
