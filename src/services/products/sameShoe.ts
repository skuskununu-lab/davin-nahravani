/**
 * Ist das derselbe Schuh? (Davin 24.12.: in den Outfits zur Auswahl „darf auf gar keinen Fall der selbe Schuh sein“)
 * Dasselbe Modell steht oft mehrmals in der Suche: anderer Shop, andere Produktnummer, andere Farbe.
 * Im Zweifel gilt es als derselbe Schuh, dann kommt ein anderes Paar ins Outfit.
 */
import type { Outfit, Product } from '@/services/types';

import { photoId } from './types';

/** Wörter, die nichts über das Modell sagen: Art, für wen, Material, Farbe, Verkaufstext */
const COMMON =
  /^(\w*(schuhe?|shoes?|sneakers?|boots?|stiefel(ette)?n?|loafers?|slippers?|sohlen?)|trainers?|baskets|mokassins?|moccasins?|pumps|heels?|absatz|chelsea|penny|derby|damen|herren|wom[ae]ns?|mens?|unisex|homme|femme|fuer|mit|aus|und|the|and|with|for|pour|\w*leder|leather|suede|nubuk|nubuck|canvas|rubber|gore|tex|gtx|fabric|\w*schwarz|black|\w*weiss|white|\w*braun|brown|dark|light|beige|creme?|cream|grau|gr[ae]y|\w*gruen|green|\w*blau|blue|navy|marine|rot|red|bordeaux|burgundy|core|off|originals?|classic|klassisch\w*|retro|vintage|casual|freizeit|sports?|running|low|high|mid|top|laced?|schnuer\w*|slip|zip|chunky|plateau|platform|design|edition|collection|style|fit|slim|wide|flat|round|toe|comb\w*|detail|new|neue?r?|premium)$/;

const words = (text: string): string[] =>
  text
    .toLowerCase()
    .replace(/[äöüß]/g, (c) => ({ ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' })[c]!)
    .split(/[^a-z0-9]+/);

/** „Clarks“ und „Clark“, „adidas“ und „adidas Originals“ sind eine Marke */
const alike = (a: string, b: string) => a === b || (Math.min(a.length, b.length) > 3 && (a.startsWith(b) || b.startsWith(a)));

const brandWords = (p: Product) => words(p.brand).filter((w) => w.length > 3 && !COMMON.test(w));
const sameBrand = (a: Product, b: Product): boolean => {
  const named = (p: Product, other: Product) =>
    brandWords(p).some((w) => [...words(other.brand), ...words(other.name.de)].some((v) => alike(v, w)));
  return a.brand.toLowerCase() === b.brand.toLowerCase() || named(a, b) || named(b, a);
};

/** so ähnlich dürfen zwei Farben höchstens sein, um als dieselbe zu gelten (Abstand in RGB) */
const SAME_COLOR = 60;
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const colorGap = (a: Product, b: Product) => Math.hypot(...rgb(a.colorHex).map((v, i) => v - rgb(b.colorHex)[i]));

const photosOf = (p: Product) => [p.imageUrl, ...(p.gallery ?? [])].filter((u): u is string => !!u).map(photoId);

export function sameShoe(a: Product, b: Product): boolean {
  if (a.id === b.id) return true;
  const photos = photosOf(b);
  if (photosOf(a).some((u) => photos.includes(u))) return true;
  if (!sameBrand(a, b)) return false;
  const brands = [...brandWords(a), ...brandWords(b)];
  const model = (p: Product) =>
    words(p.name.de).filter((w) => w.length > 2 && !COMMON.test(w) && !brands.some((v) => alike(v, w)));
  const [one, two] = [model(a), model(b)];
  // ohne Modellnamen („Leather Loafers“): gleiche Marke, Art und Farbe
  if (!one.length || !two.length) return a.type === b.type && colorGap(a, b) < SAME_COLOR;
  return one.some((w) => two.includes(w));
}

/** nur ein Paar je Modell (das erste der Liste), nichts davon wie in `taken` */
export const otherShoes = (list: Product[], taken: Product[] = []): Product[] =>
  list.reduce<Product[]>((out, p) => ([...taken, ...out].some((q) => sameShoe(p, q)) ? out : [...out, p]), []);

/** die gekauften Schuhe dieser Outfits. Eigene und selbst gewählte (Merkliste) dürfen in allen vorkommen. */
export const pairsOf = (outfits: Outfit[]): Product[] =>
  outfits.flatMap((o) =>
    o.items.filter((p) => p.slot === 'shoes' && p.source !== 'own' && !o.request.ownItemIds?.includes(p.id)),
  );
