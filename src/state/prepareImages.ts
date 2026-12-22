import type { Outfit } from '@/services/types';
import { cutoutUri } from '@/utils/api';
import { needsKeying } from '@/utils/keyCutout';
import { keyedImageUri } from '@/utils/keyedImage';

import type { ProgressReport } from './progress';

/**
 * Letzter echter Schritt des Balkens: alle Fotos der Outfits freistellen. Die Ansicht braucht dieselben Bilder
 * (gleicher Zwischenspeicher) – es wird also nichts doppelt gemacht und niemand wartet darauf.
 */
export async function prepareImages(outfits: Outfit[], progress: ProgressReport): Promise<void> {
  (['style', 'search', 'check', 'build'] as const).forEach((s) => progress.finish(s));
  const live = outfits.flatMap((o) => o.items).filter((p) => needsKeying(p.source) && cutoutUri(p));
  let done = 0;
  await Promise.all(
    live.map(async (p) => {
      await keyedImageUri(cutoutUri(p)!, p.slot === 'shoes');
      progress.step('images', ++done, live.length);
    }),
  );
  progress.finish('images');
}
