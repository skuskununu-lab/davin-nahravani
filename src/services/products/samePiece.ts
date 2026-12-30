/**
 * Ist das dasselbe Teil? (Davin 24.12.: in den Outfits zur Auswahl „darf auf gar keinen Fall der selbe Schuh sein“, abends
 * für alles: „nichts soll doppelt kommen … Auch mit anderen Uhren“)
 * Dasselbe Modell steht oft mehrmals in der Suche: anderer Shop, andere Produktnummer, andere Farbe.
 * Im Zweifel gilt es als dasselbe, dann kommt ein anderes Teil ins Outfit.
 */
import type { Outfit, Product } from '@/services/types';
import { remember } from '@/utils/remember';

import { photoId } from './types';

/** für wen, Füllwörter und Farben: sagen bei keinem Teil etwas über das Modell */
const PLAIN =
  'damen|herren|wom[ae]ns?|mens?|unisex|homme|femme|fuer|mit|aus|und|the|and|with|for|pour|\\w*schwarz|black|\\w*weiss|white|\\w*braun|brown|dark|light|beige|creme?|cream|grau|gr[ae]y|\\w*gruen|green|\\w*blau|blue|navy|marine|rot|red|bordeaux|burgundy|new|neue?r?';
const NO_NAME = new RegExp(
  `^(${PLAIN}|von|der|die|das|in|im|of|by|size|groesse|xs|xl|xxl|rosa|pink|gelb|yellow|orange|lila|purple|oliv\\w*|khaki|camel|sand|taupe|anthrazit|charcoal|ecru|silver|silber|gold|uhr|armbanduhr|\\w*uhr|watch|wrist\\w*|automati[ck]\\w*|\\d+mm|mm)$`,
);
/** bei Schuhen dazu: Art, Material, Verkaufstext */
const NO_SHOE_NAME = new RegExp(
  `^(${PLAIN}|\\w*(schuhe?|shoes?|sneakers?|boots?|stiefel(ette)?n?|loafers?|slippers?|sohlen?)|trainers?|baskets|mokassins?|moccasins?|pumps|heels?|absatz|chelsea|penny|derby|\\w*leder|leather|suede|nubuk|nubuck|canvas|rubber|gore|tex|gtx|fabric|core|off|originals?|classic|klassisch\\w*|retro|vintage|casual|freizeit|sports?|running|low|high|mid|top|laced?|schnuer\\w*|slip|zip|chunky|plateau|platform|design|edition|collection|style|fit|slim|wide|flat|round|toe|comb\\w*|detail|premium)$`,
);

const words = remember((text): string[] =>
  text
    .toLowerCase()
    .replace(/[äöüß]/g, (c) => ({ ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' })[c]!)
    .split(/[^a-z0-9]+/),
);

/** „Clarks“ und „Clark“, „adidas“ und „adidas Originals“ sind eine Marke */
const alike = (a: string, b: string) => a === b || (Math.min(a.length, b.length) > 3 && (a.startsWith(b) || b.startsWith(a)));

/** steht in vielen Shop-Namen und auch in Produktnamen: „Kamakura Shirts“ macht nicht jedes „Shirt“ zu dieser Marke */
const NO_BRAND =
  /^(london|paris|milano|berlin|copenhagen|amsterdam|clothing|shirts?|watch(es)?|store|shop|denim|jeans|fashion|boutique|goods?|brand|company|country|studios?|projects?|collective|maison|general|green|north|apparel|supply|label|wool|knit|suit|women|club|worldwide|street|daily|life|calzature|eyewear|footwear|urban|market|works|point)$/;
const brandWords = remember((brand) => words(brand).filter((w) => w.length > 3 && !NO_SHOE_NAME.test(w) && !NO_BRAND.test(w)));
/** Wörter im Namen, die das Modell nennen können (die Marke steht noch dabei) */
const shoeName = remember((name) => words(name).filter((w) => w.length > 2 && !NO_SHOE_NAME.test(w)));
const otherName = remember((name) => words(name).filter((w) => w.length > 1 && !NO_NAME.test(w)));
/** auch „adidas“ und „adidas Originals“, und wenn die Marke nur im Namen steht (Händler) */
export const sameBrand = (a: Product, b: Product): boolean => {
  const named = (p: Product, other: Product) =>
    brandWords(p.brand).some((w) => [...words(other.brand), ...words(other.name.de)].some((v) => alike(v, w)));
  return a.brand.toLowerCase() === b.brand.toLowerCase() || named(a, b) || named(b, a);
};

/** so ähnlich dürfen zwei Farben höchstens sein, um als dieselbe zu gelten (Abstand in RGB) */
const SAME_COLOR = 60;
const rgb = remember((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
const colorGap = (a: Product, b: Product) => Math.hypot(...rgb(a.colorHex).map((v, i) => v - rgb(b.colorHex)[i]));

const photo = remember(photoId);
const photosOf = (p: Product) => [p.imageUrl, ...(p.gallery ?? [])].filter((u): u is string => !!u).map(photo);

export function samePiece(a: Product, b: Product): boolean {
  if (a.id === b.id) return true;
  if (a.slot !== b.slot) return false;
  const photos = photosOf(b);
  if (photosOf(a).some((u) => photos.includes(u))) return true;
  if (!sameBrand(a, b)) return false;
  const shoes = a.slot === 'shoes';
  const brands = [...brandWords(a.brand), ...brandWords(b.brand)];
  const model = (p: Product) => [
    ...new Set((shoes ? shoeName : otherName)(p.name.de).filter((w) => !brands.some((v) => alike(v, w)))),
  ];
  const [one, two] = [model(a), model(b)];
  const sameColor = colorGap(a, b) < SAME_COLOR;
  // ohne Modellnamen („Leather Loafers“): gleiche Marke, Art und Farbe
  if (!one.length || !two.length) return a.type === b.type && sameColor;
  const shared = one.filter((w) => two.includes(w)).length;
  // Schuhe heißen nach ihrem Modell („Samba“), Uhren auch („Tank“, „Calatrava“); dort zählt aber auch die Ausführung
  if (shoes || (a.type === 'watch' && sameColor)) return shared > 0;
  // Kleidung heißt nach Schnitt und Stoff („Oversized Cotton T-Shirt“): erst viele gleiche Wörter sind dasselbe Teil
  return shared / (one.length + two.length - shared) >= (sameColor ? 0.5 : 0.7);
}

/** Name ohne Marke, Farbe und Füllwörter, Reihenfolge egal: „MA-1 – Black“ und „Black MA-1 Sneaker“ ergeben dasselbe */
const bareName = remember((key) => {
  const [slot, brand, name] = key.split('|');
  const plain = slot === 'shoes' ? NO_SHOE_NAME : NO_NAME;
  const kept = words(name).filter((w) => w && !plain.test(w) && !words(brand).includes(w));
  return [...new Set(kept)].sort().join(' ') || name.trim().toLowerCase();
});
const bare = (p: Product) => bareName([p.slot, p.brand.replace(/\|/g, ' '), p.name.de.replace(/\|/g, ' ')].join('|'));

/** dasselbe Teil noch einmal, nur mit anderem Link oder Preis. Eine andere Farbe desselben Modells ist ein anderes Teil. */
export const sameArticle = (a: Product, b: Product): boolean =>
  a.id === b.id ||
  (a.slot === b.slot &&
    ((!!a.imageUrl && !!b.imageUrl && photo(a.imageUrl) === photo(b.imageUrl)) ||
      (a.type === b.type && colorGap(a, b) < SAME_COLOR && bare(a) === bare(b) && sameBrand(a, b))));

/** jedes Modell nur einmal (das erste der Liste), nichts davon wie in `taken` */
export const otherPieces = (list: Product[], taken: Product[] = []): Product[] =>
  list.reduce<Product[]>((out, p) => ([...taken, ...out].some((q) => samePiece(p, q)) ? out : [...out, p]), []);

/** die gekauften Teile dieser Outfits. Eigene und selbst gewählte (Merkliste) dürfen in allen vorkommen. */
export const boughtIn = (outfits: Outfit[]): Product[] =>
  outfits.flatMap((o) => o.items.filter((p) => p.source !== 'own' && !o.request.ownItemIds?.includes(p.id)));
