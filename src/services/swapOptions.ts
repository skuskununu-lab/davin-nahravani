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
import { ratedAlternatives, winterText } from '@/services/ai/engine';
import { isExcluded } from '@/services/exclude';
import { classFloor, outfitTotal } from '@/services/products/budget';
import { shapeFound } from '@/services/products/fulfill';
import { knownVerdict, turnedPhoto, viewRank } from '@/services/products/photoVerdicts';
import { sameArticle, sameBrand, samePiece } from '@/services/products/samePiece';
import { plainText, shorterText } from '@/services/products/shopText';
import { ADD_ITEM_ID, type ProductProvider } from '@/services/products/types';
import { styleBreaks } from '@/services/products/styleScore';
import { varied, type Rated } from '@/services/products/variety';
import type { GarmentType, Outfit, Product, TasteProfile } from '@/services/types';

/** so viele passende Teile und Marken sollen zur Auswahl stehen, bevor nicht weiter gesucht wird (= ein Paket der Foto-Prüfung) */
const ENOUGH = 4;
/** schräg fotografierte Paare kommen nach gleich guten von vorne (Regel 6l), verdrängen aber keine andere Marke mehr */
const ANGLED = 1;
/** schon einmal unter den ersten Vorschlägen gezeigt: beim nächsten Öffnen kommen zuerst andere dran (Davin 27.12.) */
const SHOWN = 2;
/** gehört schon zu einem der anderen Outfits: kommt zuletzt */
const ELSEWHERE = 4;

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
): Rated[] {
  // auch nichts, was schon an einer anderen Stelle im Outfit steckt (zweite Tasche, nur mit anderem Link)
  const twice = (p: Product) => p.source === 'channel3' && outfit.items.some((q) => q.id !== product.id && sameArticle(p, q));
  const left = list?.filter((p) => !gone.has(p.id) && (knownVerdict(p) !== null || turnedPhoto(p)) && !twice(p));
  if (list?.length && !left?.length) return [];
  return ratedAlternatives(product, { ...outfit, options: { ...outfit.options, [product.slot]: left } }, taste);
}

/** so oft stand ein Teil schon unter den ersten Vorschlägen (bis die App neu startet) */
const timesShown = new Map<string, number>();
export const shownSoFar = (): ReadonlyMap<string, number> => new Map(timesShown);
/** beim Schließen des Fensters: die ersten vier Vorschläge hat die Person gesehen, das jetzige Teil gerade getauscht oder angesehen */
export function noteShown(current: Product, alternatives: Product[]): void {
  [current, current, ...alternatives.slice(0, ENOUGH)].forEach((p) => timesShown.set(p.id, (timesShown.get(p.id) ?? 0) + 1));
}

/**
 * Reihenfolge im Tausch-Fenster: gerade neu geprüfte Teile, dann die passendsten, möglichst verschieden (variety.ts), stark
 * gedrehte Paare zuletzt. `open` = noch ungeprüfte Teile in der Reihenfolge, in der die Foto-Prüfung sie ansehen soll:
 * zuerst Marken und Formen, die noch nicht zu sehen sind.
 */
export function swapList(
  product: Product,
  choices: Rated[],
  { fresh = [], shown, elsewhere = [] }: { fresh?: string[]; shown?: ReadonlyMap<string, number>; elsewhere?: Product[] } = {},
): { ready: Product[]; open: Product[] } {
  // eigene und Demo-Teile haben keine Foto-Prüfung, und zwei gleiche T-Shirts im Schrank sind zwei Teile
  if (product.source !== 'channel3') return { ready: choices.map(({ p }) => p), open: [] };
  const now = product.id === ADD_ITEM_ID ? undefined : product;
  const rated = choices.map(({ p, points }) => ({
    p,
    points: points - (elsewhere.some((q) => samePiece(p, q)) ? ELSEWHERE : 0),
    later: SHOWN * Math.min(3, shown?.get(p.id) ?? 0) + (viewRank(p) === 1 ? ANGLED : 0),
  }));
  const checked = rated.filter(({ p }) => p.photoOk);
  // beim nächsten Öffnen ist ein neu gefundenes Teil nicht mehr neu
  const isNew = ({ p }: Rated) => fresh.includes(p.id) && !shown?.has(p.id);
  const turned = ({ p }: Rated) => viewRank(p) === 2;
  const ready: Product[] = [];
  const place = (r: Rated) => (isNew(r) ? 0 : turned(r) ? 2 : 1);
  [0, 1, 2].forEach((n) =>
    ready.push(
      ...varied(
        checked.filter((r) => place(r) === n),
        ready,
        now,
      ),
    ),
  );
  return {
    ready,
    open: varied(
      rated.filter((r) => !checked.includes(r)),
      ready,
      now,
    ),
  };
}

const brands = (list: Rated[]) => list.filter(({ p }, i) => !list.slice(0, i).some((r) => sameBrand(r.p, p))).length;

/**
 * Braucht dieses Teil eine nachgeladene Auswahl? 'now' = es steht nichts zur Wahl, 'later' = es gibt weniger als vier Marken
 * (dann sucht die App nebenbei weiter; eine Suche kostet nichts, Fotos prüft sie dafür nicht).
 */
export function needsSwapOptions(outfit: Outfit, product: Product, taste?: TasteProfile, gone = NONE): 'now' | 'later' | null {
  if (product.source !== 'channel3') return null;
  const choices = swapChoices(product, outfit, taste, gone);
  return !choices.length ? 'now' : brands(choices) < ENOUGH ? 'later' : null;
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
 * dann dieselbe Art, dann eine ähnliche. Meistens reichen eine oder zwei Suchen. Leer, wenn nichts passt oder die Suche nicht geht.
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
    ...[type, ...nearTypes(type, outfit)].map((t): [GarmentType, string] => [t, winterText(plainText(gender, t), request)]),
  ];
  const found = new Map<string, Product>();
  const fitting = () => (found.size ? swapChoices(product, outfit, taste, gone, [...found.values()]) : []);
  const breaks = styleBreaks(others, plan).length;
  const clean = () => fitting().filter(({ p }) => styleBreaks([...others, p], plan).length <= breaks);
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
    // genug Teile, aber fast alle von einer Marke: noch eine Suche
    if (clean().length >= ENOUGH && (brands(clean()) >= ENOUGH || asked.size > 1)) break;
  }
  const { ready, open } = swapList(product, fitting());
  return [...ready, ...open];
}
