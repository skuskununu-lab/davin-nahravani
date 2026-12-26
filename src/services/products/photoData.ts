/**
 * Shop-Fotos für die Foto-Prüfung auf dem Gerät laden und als Daten mitschicken (Davin 22.12.):
 * der Foto-Server von Channel3 sperrt automatische Abrufer, darum kann Google die Fotos nicht selbst holen.
 * Das Gerät lädt dieselben Fotos wie beim Anzeigen und schickt sie mit, große verkleinert (Hochladen ist im
 * Mobilfunknetz das Langsamste).
 */
import type { Product } from '@/services/types';
import { shrinkShopPhoto } from '@/utils/images';

import { CHECKABLE_PHOTO, PHOTOS_PER_PRODUCT, SHOE_PHOTOS, type PhotoData, type ShoeLook } from './types';

/** kleinere Fotos gehen unverändert mit (zwei von drei Shop-Fotos, gemessen 23.12.) */
const SMALL_PHOTO_BYTES = 40_000;
/** größere Fotos nie unverkleinert schicken */
const MAX_PHOTO_BYTES = 600_000;

const LOAD_TIMEOUT_MS = 8_000;
const MAX_PARALLEL = 8;

/** Fotos, die zuletzt nicht geladen haben */
const missing = new Set<string>();

let running = 0;
const waiting: (() => void)[] = [];

function toBase64(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192) as never);
  return btoa(text);
}

/** ein Foto; null = nicht geladen (das Teil wird dann mit den übrigen Fotos geprüft) */
async function load(url: string): Promise<string | null> {
  if (running >= MAX_PARALLEL) await new Promise<void>((go) => waiting.push(go));
  running++;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LOAD_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (!bytes.length) return null;
    const data = toBase64(bytes);
    if (bytes.length <= SMALL_PHOTO_BYTES) return data;
    // Verkleinern klappt nicht: das Original ist genauso gut, nur langsamer
    return await shrinkShopPhoto(data).catch(() => (bytes.length <= MAX_PHOTO_BYTES ? data : null));
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    running--;
    waiting.shift()?.();
  }
}

/** die Fotos, die die Prüfung in diesem Schritt ansieht */
const photosFor = (products: Product[], look?: ShoeLook): string[] => [
  ...new Set(
    products.flatMap((p) =>
      (p.gallery?.length ? p.gallery : p.imageUrl ? [p.imageUrl] : [])
        .filter((u) => CHECKABLE_PHOTO.test(u))
        .slice(...(p.slot !== 'shoes' ? [0, PHOTOS_PER_PRODUCT] : look === 'first' ? [0, 1] : [look ? 1 : 0, SHOE_PHOTOS])),
    ),
  ),
];

/** im Voraus geladene Fotos; jedes wird einmal gebraucht und dann vergessen, die ältesten fliegen raus (Speicher) */
const early = new Map<string, Promise<string | null>>();
const EARLY_MAX = 96;

/** Fotos schon laden, während noch auf etwas anderes gewartet wird (Lager-Abfrage, erster Blick auf die Schuhe) */
export function preloadPhotos(products: Product[], look?: ShoeLook): void {
  photosFor(products, look).forEach((url) => {
    if (early.has(url)) return;
    if (early.size >= EARLY_MAX) early.delete(early.keys().next().value as string);
    early.set(url, load(url));
  });
}

/**
 * alle Fotos, die die Prüfung für diese Teile ansehen darf. undefined = keins geladen (dann wie früher nur die Adressen)
 * look: 'first' = nur das erste Foto jedes Schuhs, 'rest' = nur seine weiteren (es wird nichts geladen, was niemand ansieht)
 */
export async function loadPhotoData(products: Product[], look?: ShoeLook): Promise<PhotoData | undefined> {
  const loaded = await Promise.all(
    photosFor(products, look).map(async (url) => {
      const waiting = early.get(url);
      early.delete(url);
      return [url, (await waiting) ?? (await load(url))] as const;
    }),
  );
  loaded.forEach(([url, data]) => (data === null ? missing.add(url) : missing.delete(url)));
  const ok = loaded.filter((e): e is [string, string] => e[1] !== null);
  return ok.length ? Object.fromEntries(ok) : undefined;
}

/** Lädt das (erste) Foto dieses Teils gerade nicht? Dann kann man das Teil auch nicht zeigen. */
export function photoMissing(p: Product): boolean {
  return missing.has(p.gallery?.[0] ?? p.imageUrl ?? '');
}
