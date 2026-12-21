/**
 * Tausch-Auswahl nachladen (Davin 21.12.: „beim Outfit des Tages auch die Artikel swappen“).
 * Das Outfit des Tages kommt oft aus dem Vorrat und hat dann keine Tausch-Listen mehr (die werden zum Platzsparen
 * weggelassen). Beim ersten Tippen auf „Tauschen“ wird deshalb einmal passend gesucht (eine Suche pro Teil-Art).
 * Fotos prüft danach wie immer „Weitere Teile prüfen“ – ins Outfit kommen nur Teile mit geprüftem Foto.
 */
import { GARMENTS } from '@/data/garments';
import { fitsAudience } from '@/services/ai/intent';
import { WRONG_KIND } from '@/services/products/fulfill';
import type { ProductProvider } from '@/services/products/types';
import type { Outfit, Product } from '@/services/types';

/** Braucht dieses Teil eine nachgeladene Auswahl? (Live-Teil, aber keine Tausch-Liste dafür) */
export function needsSwapOptions(outfit: Outfit, product: Product): boolean {
  return product.source === 'channel3' && !outfit.options?.[product.slot]?.length;
}

/** Eine Suche nach Teilen derselben Art, ohne Teile, die schon im Outfit sind. Leer, wenn die Suche nicht geht. */
export async function searchSwapOptions(outfit: Outfit, product: Product, provider: ProductProvider): Promise<Product[]> {
  const { gender } = outfit.request;
  const name = GARMENTS[product.type]?.name.de.split(' / ')[0];
  if (!name) return [];
  let found: Product[];
  try {
    found = await provider.search({
      gender,
      slot: product.slot,
      type: product.type,
      text: `${gender === 'men' ? 'Herren' : 'Damen'} ${name}`,
      tier: outfit.request.budget,
      styles: outfit.request.styles,
      limit: 30,
    });
  } catch {
    return [];
  }
  const inOutfit = new Set(outfit.items.map((p) => p.id));
  const seen = new Set<string>();
  return found
    .map((p) => ({ ...p, slot: product.slot, type: product.type, forGender: gender }))
    .filter((p) => fitsAudience(p, gender) && !WRONG_KIND[product.slot]?.test(`${p.name.de} ${p.name.en}`))
    .filter((p) => {
      if (inOutfit.has(p.id) || seen.has(p.id)) return false;
      seen.add(p.id);
      return true;
    });
}
