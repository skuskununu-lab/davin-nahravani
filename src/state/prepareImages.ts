import { noteShown } from '@/services/timing';
import type { Outfit, Product } from '@/services/types';
import { cutoutUri } from '@/utils/api';
import { holdTurns } from '@/utils/inTurn';
import { needsKeying } from '@/utils/keyCutout';
import { keyedImageUri } from '@/utils/keyedImage';

import type { ProgressReport } from './progress';

/** länger hält ein Foto, das nicht laden will, das Outfit nicht auf (die Ansicht versucht es dann weiter) */
const WAIT_MS = 6_000;
/** danach geht die Ergebnis-Seite auf: Look 2 und 3 rechnen erst weiter, wenn Look 1 zu sehen ist */
const OPEN_MS = 1_200;

const live = (o: Outfit) => o.items.filter((p) => needsKeying(p.source) && cutoutUri(p));
const cut = (p: Product) => keyedImageUri(cutoutUri(p)!, p.slot === 'shoes');

/**
 * Letzter Schritt vor dem Anzeigen (Davin 24.12.: „wenn die 100 % kommen …, dass es auch wirklich angezeigt wird,
 * direkt“): die Fotos des ersten Looks freistellen. Die Ansicht braucht dieselben Bilder (gleicher Zwischenspeicher).
 */
export async function prepareFirst(outfit: Outfit, progress: ProgressReport): Promise<void> {
  (['style', 'search', 'check', 'build'] as const).forEach((s) => progress.finish(s));
  const pieces = live(outfit);
  let done = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    Promise.all(
      pieces.map(async (p) => {
        await cut(p);
        // der letzte Rest kommt erst, wenn das Outfit wirklich zu sehen ist
        progress.step('images', ++done, pieces.length + 1);
      }),
    ),
    new Promise((go) => (timer = setTimeout(go, WAIT_MS))),
  ]);
  clearTimeout(timer);
  holdTurns(OPEN_MS);
  noteShown();
}

/** Look 2 und 3 schon einmal freistellen; niemand wartet darauf */
export function prepareRest(outfits: Outfit[]): void {
  outfits.flatMap(live).forEach((p) => void cut(p));
}
