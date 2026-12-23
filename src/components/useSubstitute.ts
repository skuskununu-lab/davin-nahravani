/** Teil, dessen Foto sich nicht freistellen lässt, durch ein geprüftes anderes ersetzen (Regel 6p: nie ein gerahmtes Foto). */
import { useApp } from '@/state/AppState';
import { substituteFor } from '@/services/products/substitute';
import type { Outfit, Product } from '@/services/types';

/** kleine und große Ansicht melden dasselbe Teil → nur einmal ersetzen */
const running = new Map<string, Promise<boolean>>();

/** false = es gibt keinen Ersatz, das Teil bleibt im Outfit */
export function useSubstitute(): (outfit: Outfit, p: Product) => Promise<boolean> {
  const { swapItem, taste } = useApp();
  return (outfit, p) => {
    const key = `${outfit.id}|${p.id}`;
    const same = running.get(key);
    if (same) return same;
    const job = substituteFor(p, outfit, taste)
      .then(async (other) => !!other && !(await swapItem(outfit.id, p, other, { learn: false })))
      .finally(() => running.delete(key));
    running.set(key, job);
    return job;
  };
}
