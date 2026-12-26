/**
 * Ersatz für ein Teil, das man nicht zeigen oder nicht kaufen kann (Davin 23.12.: „der Pullover fehlt“, „ausverkauft“).
 * Kostet nichts: nur Teile aus der Tausch-Liste, deren Foto schon geprüft ist, die es gerade gibt und die sich freistellen lassen.
 */
import { alternativesFor } from '@/services/ai/engine';
import type { Outfit, Product, TasteProfile } from '@/services/types';
import { withBudget } from '@/services/wishlist';
import { cutoutUri } from '@/utils/api';
import { needsKeying } from '@/utils/keyCutout';
import { isCropped, isUncuttable, keyedImageUri } from '@/utils/keyedImage';

import { outfitTotal } from './budget';
import { needsRefresh } from './fresh';
import { checkedVersion, deviceVerdicts, viewRank } from './photoVerdicts';
import { completeLook } from './pieceKind';
import { remoteProvider } from './remote';
import { boughtIn, samePiece } from './samePiece';
import { inSize, type SizeWish } from './sizes';

/** so viele Teile der Tausch-Liste höchstens ansehen */
const TRIES = 6;
/** länger wartet niemand auf ein Foto */
const CUT_WAIT_MS = 10_000;

/** Schuh schon auf dem Shop-Foto abgeschnitten oder helles Teil kaputt ausgeschnitten (bekannt, sobald es freigestellt ist)? */
const cropped = (p: Product) => needsKeying(p.source) && isCropped(cutoutUri(p) ?? '', p.slot === 'shoes');

/** Lässt sich das Teil in „Ausgelegt“ ganz zeigen? false = nein, undefined = Foto lädt gerade nicht */
export async function showable(p: Product): Promise<boolean | undefined> {
  const url = needsKeying(p.source) ? cutoutUri(p) : null;
  if (!url) return true;
  const shoes = p.slot === 'shoes';
  let timer: ReturnType<typeof setTimeout> | undefined;
  const uri = await Promise.race([
    keyedImageUri(url, shoes).catch(() => null),
    new Promise<null>((r) => (timer = setTimeout(() => r(null), CUT_WAIT_MS))),
  ]);
  clearTimeout(timer);
  if (uri) return !cropped(p);
  return isUncuttable(url, shoes) ? false : undefined;
}

/** Teile der Tausch-Liste mit geprüftem Foto, die zum Outfit und ins Budget passen (das beste zuerst) */
const spares = (p: Product, outfit: Outfit, taste?: TasteProfile | null): Product[] =>
  alternativesFor(p, outfit, taste ?? undefined)
    .map(checkedVersion)
    .filter((q): q is Product => !!q?.photoOk && q.slot === p.slot)
    .sort((a, b) => viewRank(a) - viewRank(b));

/** kein Teil, das schon in einem anderen Outfit der Auswahl steckt (Davin 24.12.) */
const isFree = (q: Product, taken: Product[]) => !taken.some((p) => samePiece(p, q));

/**
 * bestes anderes Teil derselben Art, das zum Outfit und ins Budget passt; null = keins da
 * beside: die Teile der anderen Outfits dieser Auswahl
 */
export async function substituteFor(
  p: Product,
  outfit: Outfit,
  taste?: TasteProfile | null,
  beside: () => Product[] = () => [],
): Promise<Product | null> {
  await deviceVerdicts();
  const list = spares(p, outfit, taste)
    .filter((q) => isFree(q, beside()))
    .slice(0, TRIES);
  if (!list.length) return null;
  const stock = await remoteProvider().stock!(needsRefresh(list), outfit.request);
  const others = outfitTotal(outfit.items.filter((q) => q.id !== p.id));
  const max = outfit.request.maxBudget;
  for (const q of list) {
    const now = stock.get(q.id) === null ? null : (stock.get(q.id) ?? q);
    // inzwischen teurer geworden: nie von selbst über das Budget
    if (!now || (max && now.price > p.price && others + now.price > max)) continue;
    if ((await showable(now)) && isFree(now, beside())) return now;
  }
  return null;
}

/**
 * Kommt ein Outfit später dazu und eins seiner Teile steckt inzwischen in einem schon gezeigten (dort kam es als Ersatz
 * oder durch Tauschen hinein): anderes geprüftes Teil aus seiner Tausch-Liste. Gibt es keins, kommt das Outfit nicht dazu.
 */
export function piecesApart(list: Outfit[], shownIds: string[], taste?: TasteProfile | null): Outfit[] {
  const taken = boughtIn(list.filter((o) => shownIds.includes(o.id)));
  return list.flatMap((o) => {
    if (shownIds.includes(o.id)) return [o];
    let look = o;
    for (const double of boughtIn([o]).filter((p) => !isFree(p, taken))) {
      const uncuttable = (q: Product) => isUncuttable(cutoutUri(q) ?? '', q.slot === 'shoes');
      const other = spares(double, look, taste).find((q) => isFree(q, taken) && !cropped(q) && !uncuttable(q));
      if (!other) return [];
      look = withBudget({ ...look, items: look.items.map((p) => (p === double ? other : p)) });
    }
    taken.push(...boughtIn([look]));
    return [look];
  });
}

/**
 * Das Outfit mit aktuellen Preisen, jedes Teil kaufbar und im Bild zu sehen; was nicht passt, ist ersetzt.
 * null = nicht vollständig, und es gibt keinen Ersatz. Shop oder Foto gerade nicht erreichbar → bisheriger Stand.
 * wish: die Größen von jetzt (das Outfit kann älter sein als die Einstellung).
 * strict: auch ein Foto, das gerade nicht lädt, zählt als fehlend (wenn es genug andere Outfits gibt).
 */
export async function wholeOutfit(
  o: Outfit,
  wish: SizeWish,
  taste?: TasteProfile | null,
  strict = false,
): Promise<Outfit | null> {
  if (!completeLook(o.items)) return null;
  const [stock, seen] = await Promise.all([remoteProvider().stock!(needsRefresh(o.items), wish), Promise.all(o.items.map(showable))]);
  // Größen, No-Go-Farben und „trage ich nie“ gelten so, wie sie jetzt eingestellt sind, auch später beim Tauschen
  const { size, shoeSize, preferences = o.request.preferences } = wish;
  let look: Outfit = { ...o, request: { ...o.request, size, shoeSize, preferences }, items: o.items.map((p) => stock.get(p.id) ?? p) };
  const gone = (p: Product) => stock.get(p.id) === null || p.soldOut || inSize(p, wish) === false;
  const bad = look.items.filter((p, i) => gone(p) || (strict ? !seen[i] : seen[i] === false));
  for (const p of bad) {
    const other = await substituteFor(p, look, taste);
    // ein nicht ganz sauberes Bild ohne Ersatz ist besser als gar kein Outfit
    if (!other && !strict && !gone(p) && cropped(p)) continue;
    if (!other) return null;
    look = { ...look, items: look.items.map((q) => (q.id === p.id ? other : q)) };
  }
  return look;
}
