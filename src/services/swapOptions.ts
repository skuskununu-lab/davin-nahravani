/**
 * Tausch-Auswahl nachladen (Davin 21.12.: „beim Outfit des Tages auch die Artikel swappen“).
 * Das Outfit des Tages kommt oft aus dem Vorrat und hat dann keine Tausch-Listen mehr (die werden zum Platzsparen
 * weggelassen). Beim ersten Tippen auf „Tauschen“ wird deshalb einmal passend gesucht (eine Suche pro Teil-Art).
 * Fotos prüft danach wie immer „Weitere Teile prüfen“ – ins Outfit kommen nur Teile mit geprüftem Foto.
 */
import { GARMENTS } from '@/data/garments';
import { classFloor } from '@/services/products/budget';
import { shapeFound } from '@/services/products/fulfill';
import { plainText, shorterText } from '@/services/products/shopText';
import type { ProductProvider } from '@/services/products/types';
import type { Outfit, Product } from '@/services/types';

/** Braucht dieses Teil eine nachgeladene Auswahl? (Live-Teil, aber keine Tausch-Liste dafür) */
export function needsSwapOptions(outfit: Outfit, product: Product): boolean {
  return product.source === 'channel3' && !outfit.options?.[product.slot]?.length;
}

/** Eine Suche nach Teilen derselben Art, ohne Teile, die schon im Outfit sind. Leer, wenn die Suche nicht geht. */
export async function searchSwapOptions(outfit: Outfit, product: Product, provider: ProductProvider): Promise<Product[]> {
  const { gender } = outfit.request;
  if (!GARMENTS[product.type]) return [];
  const search = (text: string) =>
    provider.search({
      gender,
      slot: product.slot,
      type: product.type,
      text,
      minPrice: classFloor(product.slot, outfit.request),
      tier: outfit.request.budget,
      styles: outfit.request.styles,
      limit: 30,
    });
  const kind = plainText(gender, product.type);
  // im geplanten Stil suchen („men's suede jacket“ statt nur „men's jacket“, Davin 25.12.); findet das nichts, nur die Art
  const plan = outfit.plan?.[product.slot];
  const text = plan?.type === product.type ? shorterText(plan.query, gender, product.type) : kind;
  let found: Product[];
  try {
    found = await search(text);
    if (!found.length && text !== kind) found = await search(kind);
  } catch {
    return [];
  }
  const inOutfit = new Set(outfit.items.map((p) => p.id));
  const seen = new Set<string>();
  // gleiche Regeln wie bei neuen Outfits: Damen/Herren, richtige Art, Preisklasse, No-Go-Farben, Stoffe
  return shapeFound(found, product.slot, product.type, outfit.request, null).filter((p) => {
    if (inOutfit.has(p.id) || seen.has(p.id)) return false;
    seen.add(p.id);
    return true;
  });
}
