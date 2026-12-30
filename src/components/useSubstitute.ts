/** Teil, dessen Foto sich nicht freistellen lässt, durch ein geprüftes anderes ersetzen (Regel 6p: nie ein gerahmtes Foto). */
import { useApp } from '@/state/AppState';
import { boughtIn } from '@/services/products/samePiece';
import { substituteFor } from '@/services/products/substitute';
import type { Outfit, Product, Slot } from '@/services/types';

/** kleine und große Ansicht melden dasselbe Teil → nur einmal ersetzen */
const running = new Map<string, Promise<boolean>>();

/** Teile derselben Art nacheinander ersetzen: sonst nehmen zwei Outfits gleichzeitig dasselbe */
const last = new Map<Slot, Promise<unknown>>();
/** Outfit → Teile, die gerade als Ersatz kamen (der Stand der App kann noch der alte sein) */
const replaced = new Map<string, Product[]>();

/** false = es gibt keinen Ersatz, das Teil bleibt im Outfit */
export function useSubstitute(): (outfit: Outfit, p: Product) => Promise<boolean> {
  const { swapItem, taste, looksBeside } = useApp();
  return (outfit, p) => {
    const key = `${outfit.id}|${p.id}`;
    const same = running.get(key);
    if (same) return same;
    const beside = () => {
      const looks = looksBeside(outfit.id);
      return [...boughtIn(looks), ...looks.flatMap((o) => replaced.get(o.id) ?? [])];
    };
    const replace = async () => {
      const other = await substituteFor(p, outfit, taste, beside);
      if (!other || (await swapItem(outfit, p, other, { learn: false }))) return false;
      replaced.set(outfit.id, [...(replaced.get(outfit.id) ?? []).filter((q) => q.slot !== p.slot), other]);
      return true;
    };
    const job = (last.get(p.slot) ?? Promise.resolve()).then(replace, replace).finally(() => running.delete(key));
    last.set(p.slot, job);
    running.set(key, job);
    return job;
  };
}

/**
 * Schuhe, die schon der Shop abgeschnitten hat, und helle Teile, die sich nicht sauber ausschneiden lassen (Davin 24.12.),
 * genauso ersetzen. Gemerkte Outfits bleiben, wie sie sind; ohne Ersatz bleibt das Teil zu sehen. Um ein selbst gewähltes
 * Teil („3 Outfits damit“, im Chat behalten) ist das Outfit gebaut: es verschwindet nicht wieder.
 */
export function useCropped(): (outfit: Outfit) => ((p: Product) => Promise<boolean>) | undefined {
  const { favouriteOf } = useApp();
  const substitute = useSubstitute();
  return (outfit) =>
    favouriteOf(outfit) ? undefined : async (p) => !outfit.request.ownItemIds?.includes(p.id) && substitute(outfit, p);
}
