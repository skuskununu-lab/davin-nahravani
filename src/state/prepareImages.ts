import { noteShown } from '@/services/timing';
import type { Outfit, Product } from '@/services/types';
import { cutoutUri } from '@/utils/api';
import { holdTurns } from '@/utils/inTurn';
import { needsKeying } from '@/utils/keyCutout';
import { keyedImageUri } from '@/utils/keyedImage';

import type { ProgressReport } from './progress';

/**
 * Geht so lange kein Foto fertig, will wohl eins nicht laden: das Outfit wird trotzdem gezeigt (die Ansicht versucht
 * es weiter). Gezählt wird ab dem letzten fertigen Foto: auf langsamen Handys ging die Seite sonst mitten im Rechnen
 * auf, und Look 2 und 3 rechneten vor Look 1.
 */
const WAIT_MS = 6_000;
/** danach geht die Ergebnis-Seite auf: Look 2 und 3 rechnen erst weiter, wenn Look 1 zu sehen ist, spätestens nach … */
const OPEN_MS = 5_000;
/** … oder früher, wenn bei Look 1 noch ein Foto fehlt (es soll nicht selbst warten müssen) */
const OPEN_LATE_MS = 1_200;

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
  await new Promise<void>((go) => {
    const wait = () => {
      clearTimeout(timer);
      timer = setTimeout(go, WAIT_MS);
    };
    wait();
    void Promise.all(
      pieces.map(async (p) => {
        await cut(p);
        // der letzte Rest kommt erst, wenn das Outfit wirklich zu sehen ist
        progress.step('images', ++done, pieces.length + 1);
        wait();
      }),
    ).then(() => go());
  });
  clearTimeout(timer);
  holdTurns(done < pieces.length ? OPEN_LATE_MS : OPEN_MS);
  noteShown();
}

/** Look 2 und 3 schon einmal freistellen; niemand wartet darauf */
export function prepareRest(outfits: Outfit[]): void {
  outfits.flatMap(live).forEach((p) => void cut(p));
}
