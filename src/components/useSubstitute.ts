/** Teil, dessen Foto sich nicht freistellen lässt, durch ein geprüftes anderes ersetzen (Regel 6p: nie ein gerahmtes Foto). */
import { useApp } from '@/state/AppState';
import { pairsOf } from '@/services/products/sameShoe';
import { substituteFor } from '@/services/products/substitute';
import type { Outfit, Product } from '@/services/types';

/** kleine und große Ansicht melden dasselbe Teil → nur einmal ersetzen */
const running = new Map<string, Promise<boolean>>();

/** Schuhe nacheinander ersetzen: sonst nehmen zwei Outfits gleichzeitig dasselbe Paar */
let lastPair: Promise<unknown> = Promise.resolve();
/** Outfit → Paar, das gerade als Ersatz kam (der Stand der App kann noch der alte sein) */
const newPairs = new Map<string, Product>();

/** false = es gibt keinen Ersatz, das Teil bleibt im Outfit */
export function useSubstitute(): (outfit: Outfit, p: Product) => Promise<boolean> {
  const { swapItem, taste, looksBeside } = useApp();
  return (outfit, p) => {
    const key = `${outfit.id}|${p.id}`;
    const same = running.get(key);
    if (same) return same;
    const pairsBeside = () => {
      const looks = looksBeside(outfit.id);
      return [...pairsOf(looks), ...looks.flatMap((o) => newPairs.get(o.id) ?? [])];
    };
    const replace = async () => {
      const other = await substituteFor(p, outfit, taste, pairsBeside);
      if (!other || (await swapItem(outfit, p, other, { learn: false }))) return false;
      if (p.slot === 'shoes') newPairs.set(outfit.id, other);
      return true;
    };
    const job = (p.slot === 'shoes' ? lastPair.then(replace, replace) : replace()).finally(() => running.delete(key));
    if (p.slot === 'shoes') lastPair = job;
    running.set(key, job);
    return job;
  };
}

/**
 * Schuhe, die schon der Shop abgeschnitten hat, und helle Teile, die sich nicht sauber ausschneiden lassen (Davin 24.12.),
 * genauso ersetzen. Gemerkte Outfits bleiben, wie sie sind; ohne Ersatz bleibt das Teil zu sehen.
 */
export function useCropped(): (outfit: Outfit) => ((p: Product) => Promise<boolean>) | undefined {
  const { favouriteOf } = useApp();
  const substitute = useSubstitute();
  return (outfit) => (favouriteOf(outfit) ? undefined : (p) => substitute(outfit, p));
}
