/**
 * Fertige „Am Model“-Fotos auf dem Handy merken, damit kein Outfit zweimal bezahlt wird:
 * - dasselbe Outfit (gleiche Teile, gleiches Geschlecht) → gespeichertes Foto, auch nach einem Neustart
 * - zweimal tippen oder kurz die Ansicht wechseln, während das Foto entsteht → nur EINE Anfrage
 * Jedes Foto liegt unter einem eigenen Schlüssel (~0,5 MB), es werden die letzten KEEP behalten
 * – und die Fotos der Favoriten (pinTryOns), damit ein gespeichertes Outfit sein Model-Bild behält.
 */
import type { Outfit } from '@/services/types';
import { loadJson, removeKey, saveJson } from '@/state/storage';

const INDEX = 'ob.tryon.v2.index';
const imageKey = (key: string) => `ob.tryon.v2.img.${key}`;
export const KEEP = 12;
/** so viele Favoriten behalten ihr Foto zusätzlich (ca. 0,5 MB pro Foto) */
const KEEP_PINNED = 40;

const memory = new Map<string, string>();
let pinned = new Set<string>();
const pending = new Map<string, Promise<string | null>>();

/** Kurzer, stabiler Schlüssel aus Geschlecht + Teilen (Reihenfolge egal). */
export function tryOnKey(outfit: Pick<Outfit, 'items' | 'request'>): string {
  const text = `${outfit.request?.gender ?? ''}|${outfit.items
    .map((p) => p.id)
    .sort()
    .join('|')}`;
  // FNV-1a, 2× mit verschiedenen Startwerten → kurz und praktisch kollisionsfrei
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 0x01000193) >>> 0;
    b = Math.imul(b ^ text.charCodeAt(i), 0x811c9dc5) >>> 0;
  }
  return `${a.toString(36)}${b.toString(36)}`;
}

/** Schon gemachtes Foto (Speicher oder Handy) oder null. */
export async function savedTryOn(key: string): Promise<string | null> {
  if (memory.has(key)) return memory.get(key)!;
  const image = await loadJson<string | null>(imageKey(key), null);
  if (image) memory.set(key, image);
  return image;
}

/** Entsteht das Foto für dieses Outfit gerade? (z. B. nach kurzem Ansichtswechsel wieder den Kreisel zeigen) */
export function tryOnRunning(key: string): Promise<string | null> | null {
  return pending.get(key) ?? null;
}

export function knownTryOn(key: string): string | null {
  return memory.get(key) ?? null;
}

/** Fotos dieser Outfits (Favoriten, neueste zuerst) nicht wegräumen */
export function pinTryOns(keys: string[]): void {
  pinned = new Set(keys.slice(0, KEEP_PINNED));
}

async function remember(key: string, image: string) {
  memory.set(key, image);
  await saveJson(imageKey(key), image);
  const index = await loadJson<string[]>(INDEX, []);
  const next = [key, ...index.filter((k) => k !== key)];
  const free = next.filter((k) => !pinned.has(k));
  const drop = new Set(free.slice(KEEP));
  await Promise.all([...drop].map((k) => removeKey(imageKey(k))));
  await saveJson(
    INDEX,
    next.filter((k) => !drop.has(k)),
  );
}

/**
 * Foto holen: erst gespeichertes, sonst `make()` aufrufen (kostet Geld) – läuft für denselben
 * Schlüssel nie doppelt gleichzeitig. Fehler werden nicht gespeichert (nochmal tippen = neuer Versuch).
 */
export function getTryOn(key: string, make: () => Promise<string | null>): Promise<string | null> {
  const running = pending.get(key);
  if (running) return running;
  const job = (async () => {
    const saved = await savedTryOn(key);
    if (saved) return saved;
    const image = await make();
    if (image) await remember(key, image);
    return image;
  })().finally(() => pending.delete(key));
  pending.set(key, job);
  return job;
}

/** nach „Alle Daten löschen“: auch die Fotos im Arbeitsspeicher vergessen */
export function forgetTryOns(): void {
  memory.clear();
}

/** gemeldetes Foto (Bild melden): sofort und dauerhaft vom Handy entfernen */
export async function dropTryOn(key: string): Promise<void> {
  memory.delete(key);
  await removeKey(imageKey(key));
  const index = await loadJson<string[]>(INDEX, []);
  await saveJson(
    INDEX,
    index.filter((k) => k !== key),
  );
}
