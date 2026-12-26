/**
 * Welche freigestellten Bilder auf dem Handy bleiben sollen (Davin 21.12.): die Teile der gespeicherten Outfits
 * und des Outfits des Tages. Nur diese werden auf dem Handy abgelegt – so muss nach einem Neustart nicht neu
 * freigestellt werden. Das Bild selbst bleibt genau dasselbe (keyedImage.native.ts, cutoutDisk.native.ts).
 */
import { packshotOf } from '@/data/photos';
import type { Product } from '@/services/types';

import { cutoutUri } from './api';
import { needsKeying } from './keyCutout';

/** derselbe Schlüssel wie in keyedImageUri (Schuhe werden etwas anders freigestellt) */
export function cutoutKey(url: string, shoes: boolean): string {
  return `${shoes ? 'shoes:' : ''}${url}`;
}

/** Schlüssel der Teile, die auf der Fläche freigestellt werden (wie OutfitBoard) */
export function cutoutKeysOf(products: Product[]): string[] {
  const keys = new Set<string>();
  products.forEach((p) => {
    if (packshotOf(p)) return;
    const uri = cutoutUri(p);
    if (uri && needsKeying(p.source)) keys.add(cutoutKey(uri, p.slot === 'shoes'));
  });
  return [...keys];
}

const pins = new Map<string, Set<string>>();
const listeners = new Set<(added: string[]) => void>();

/** Liste einer Quelle ersetzen (z. B. 'saved' = alle gespeicherten Outfits, 'daily' = Outfit des Tages) */
export function pinCutouts(source: string, keys: string[]): void {
  const before = pinnedKeys();
  pins.set(source, new Set(keys));
  const added = keys.filter((k) => !before.has(k));
  if (added.length) listeners.forEach((l) => l(added));
}

export function pinnedKeys(): Set<string> {
  const all = new Set<string>();
  pins.forEach((set) => set.forEach((k) => all.add(k)));
  return all;
}

export function isPinned(key: string): boolean {
  for (const set of pins.values()) if (set.has(key)) return true;
  return false;
}

/** true, sobald die gespeicherten Outfits gemeldet sind (vorher wird nichts weggeräumt) */
export function pinsReady(): boolean {
  return pins.has('saved');
}

export function onPinned(listener: (added: string[]) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** nur für Tests */
export function resetPins(): void {
  pins.clear();
  listeners.clear();
}
