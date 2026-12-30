/**
 * „Ähnlich, aber günstiger“ für mehr Teile (Davin 20.12.): zuerst der bisherige Spar-Tipp
 * (gleiche Art, höchstens 70 % des Preises, mind. 20 € gespart). Gibt es den nicht, reicht auch
 * dieselbe Art mit höchstens 85 % des Preises und mind. 10 € Ersparnis – passend zum Rest des Outfits.
 * Nur echte Teile aus den Vorschlägen des Outfits, keine erfundenen Preise.
 */
import { alternativesFor, cheaperTwin } from '@/services/ai/engine';
import type { Outfit, Product, TasteProfile } from '@/services/types';

export const MILD_SHARE = 0.85;
export const MILD_MIN_SAVING = 10;

export function similarCheaper(
  product: Product,
  outfit: Outfit,
  taste?: TasteProfile,
  usable: (p: Product) => Product | null = (p) => p,
): Product | null {
  const strict = cheaperTwin(product, outfit, taste, usable);
  if (strict || product.source === 'own') return strict;
  for (const p of alternativesFor(product, outfit, taste, null)) {
    if (p.type !== product.type || p.price > product.price * MILD_SHARE || product.price - p.price < MILD_MIN_SAVING) continue;
    const ok = usable(p);
    if (ok) return ok;
  }
  return null;
}
