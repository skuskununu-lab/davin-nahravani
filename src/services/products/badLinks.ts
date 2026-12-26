/** Shops, deren Link für ein Teil nicht ging (von der Person gemeldet) – 14 Tage lang nicht wieder nehmen. */
const KEEP_MS = 14 * 24 * 60 * 60 * 1000;
const MAX = 200;
const bad = new Map<string, number>();
const keyOf = (id: string, shop: string) => `${id}|${shop}`;

export function setBadLinks(stored: Record<string, number>): void {
  Object.entries(stored).forEach(([k, at]) => {
    if (Date.now() - at < KEEP_MS) bad.set(k, at);
  });
}

export const linkIsBad = (id: string, shop: string) => Date.now() - (bad.get(keyOf(id, shop)) ?? 0) < KEEP_MS;

/** merken; Rückgabe = alles zum Speichern (neueste zuletzt) */
export function markBadLink(id: string, shop: string): Record<string, number> {
  bad.set(keyOf(id, shop), Date.now());
  while (bad.size > MAX) bad.delete(bad.keys().next().value as string);
  return Object.fromEntries(bad);
}

export function forgetBadLinks(): void {
  bad.clear();
}
