/**
 * Tausch-Auswahl nachladen (Davin 21.12.: „beim Outfit des Tages auch die Artikel swappen“).
 * Das Outfit des Tages kommt oft aus dem Vorrat und hat dann keine Tausch-Listen mehr (die werden zum Platzsparen
 * weggelassen). Beim Tippen auf „Tauschen“ wird deshalb passend gesucht, bis genug da ist, das zum Outfit passt.
 * Fotos prüft danach wie immer „Weitere Teile prüfen“ – ins Outfit kommen nur Teile mit geprüftem Foto.
 *
 * Davin 26.12. („beim Antippen wird nichts angezeigt“): vorher kamen die ersten Treffer der Suche zur Foto-Prüfung und
 * erst danach wurde geschaut, ob sie zum Outfit passen. Passte keins, blieb die Liste für den ganzen Tag leer.
 */
import { GARMENTS, GARMENT_TYPES } from '@/data/garments';
import { alternativesFor } from '@/services/ai/engine';
import { isExcluded } from '@/services/exclude';
import { classFloor, outfitTotal } from '@/services/products/budget';
import { shapeFound } from '@/services/products/fulfill';
import { knownVerdict, turnedPhoto } from '@/services/products/photoVerdicts';
import { plainText, shorterText } from '@/services/products/shopText';
import { ADD_ITEM_ID, type ProductProvider } from '@/services/products/types';
import { styleBreaks } from '@/services/products/styleScore';
import type { GarmentType, Outfit, Product, TasteProfile } from '@/services/types';

/** so viele passende Teile sollen zur Auswahl stehen, bevor nicht weiter gesucht wird (= ein Paket der Foto-Prüfung) */
const ENOUGH = 4;

const NONE: ReadonlySet<string> = new Set();

/**
 * Alles, was für dieses Teil zur Wahl steht, das Beste zuerst: passt zum Rest des Outfits, ins Budget, in die Größe.
 * Ohne Teile, deren Foto abgelehnt wurde (ein stark gedrehtes Paar Schuhe bleibt als Notlösung), und ohne `gone`.
 */
export function swapChoices(
  product: Product,
  outfit: Outfit,
  taste?: TasteProfile,
  gone = NONE,
  list = outfit.options?.[product.slot],
): Product[] {
  const left = list?.filter((p) => !gone.has(p.id) && (knownVerdict(p) !== null || turnedPhoto(p)));
  if (list?.length && !left?.length) return [];
  return alternativesFor(product, { ...outfit, options: { ...outfit.options, [product.slot]: left } }, taste);
}

/** Braucht dieses Teil eine nachgeladene Auswahl? (Live-Teil, und es steht nichts zur Wahl) */
export function needsSwapOptions(outfit: Outfit, product: Product, taste?: TasteProfile, gone = NONE): boolean {
  return product.source === 'channel3' && !swapChoices(product, outfit, taste, gone).length;
}

/** Höchstens zwei Arten, die dasselbe tun und ähnlich schick und warm sind (Hoodie → Pullover). Eine Tasche ersetzt keine Uhr. */
function nearTypes(type: GarmentType, outfit: Outfit): GarmentType[] {
  const from = GARMENTS[type];
  if (from.slot === 'accessory') return [];
  const colder = (t: GarmentType) => Math.abs(GARMENTS[t].warmth - from.warmth);
  const dressier = (t: GarmentType) => Math.abs(GARMENTS[t].formality - from.formality);
  return GARMENT_TYPES.filter((t) => t !== type && GARMENTS[t].slot === from.slot)
    .filter((t) => GARMENTS[t].audiences.includes(outfit.request.gender) && !isExcluded(t, outfit.request))
    .filter((t) => colder(t) <= (from.slot === 'shoes' ? 2 : 1) && dressier(t) <= 2)
    .sort((x, y) => colder(x) + dressier(x) - colder(y) - dressier(y))
    .slice(0, 2);
}

/**
 * Sucht Teile zum Tauschen und gibt nur zurück, was wirklich zum Outfit passt, das beste zuerst: erst im geplanten Stil,
 * dann dieselbe Art, dann eine ähnliche. Meistens reicht eine Suche. Leer, wenn nichts passt oder die Suche nicht geht.
 */
export async function searchSwapOptions(
  outfit: Outfit,
  product: Product,
  provider: ProductProvider,
  taste?: TasteProfile,
  gone = NONE,
): Promise<Product[]> {
  const { request, plan } = outfit;
  const { gender, maxBudget } = request;
  const { slot, type } = product;
  if (!GARMENTS[type]) return [];
  const others = outfit.items.filter((p) => p.id !== product.id);
  // nur, was noch ins Budget passt
  const adding = product.id === ADD_ITEM_ID;
  const maxPrice = maxBudget ? Math.max(maxBudget - outfitTotal(others), slot === 'shoes' && !adding ? product.price : 0) : null;
  const floor = classFloor(slot, request);
  // Preisklasse wie bei neuen Outfits; ist das jetzige Teil günstiger, genügt sein Preis
  const minPrice = floor && !adding ? Math.min(floor, product.price) : floor;

  // im geplanten Stil suchen („men's suede jacket“ statt nur „men's jacket“, Davin 25.12.)
  const planned = plan?.[slot];
  const steps: [GarmentType, string][] = [
    ...(planned?.type === type ? [[type, shorterText(planned.query, gender, type)] as [GarmentType, string]] : []),
    ...[type, ...nearTypes(type, outfit)].map((t): [GarmentType, string] => [t, plainText(gender, t)]),
  ];
  const found = new Map<string, Product>();
  const fitting = () => (found.size ? swapChoices(product, outfit, taste, gone, [...found.values()]) : []);
  const breaks = styleBreaks(others, plan).length;
  const clean = () => fitting().filter((p) => styleBreaks([...others, p], plan).length <= breaks);
  const asked = new Set<string>();
  for (const [kind, text] of steps) {
    if (asked.has(text)) continue;
    asked.add(text);
    try {
      const hits = await provider.search({
        gender,
        slot,
        type: kind,
        text,
        minPrice,
        maxPrice,
        tier: request.budget,
        styles: request.styles,
        limit: 30,
      });
      // gleiche Regeln wie bei neuen Outfits: Damen/Herren, richtige Art, Preisklasse, No-Go-Farben, Stoffe
      shapeFound(hits, slot, kind, request, maxPrice, minPrice ?? 0).forEach((p) => found.has(p.id) || found.set(p.id, p));
    } catch {
      break;
    }
    if (clean().length >= ENOUGH) break;
  }
  return fitting();
}
