/**
 * „Outfit des Tages“ auf der Startseite: aus der Live-Suche (echte Teile, flach, Schuhe nur als geprüftes Paar).
 * Wird einmal pro Tag festgelegt und auf dem Handy gespeichert.
 * Zuerst wird ein gutes früheres Outfit wiederverwendet (gespeichert oder vor Kurzem gebaut) – das kostet nichts.
 * Nur wenn keins gut genug ist, wird ein neues gebaut (wenige Suchen).
 */
import { trendPlan } from '@/services/ai/plan';
import { fulfillPlans } from '@/services/products/fulfill';
import { remoteProvider } from '@/services/products/remote';
import type { Locale, Outfit, OutfitRequest } from '@/services/types';
import { loadJson, saveJson } from '@/state/storage';
import { harmonyScore } from '@/utils/colorHarmony';

// v3: Schuhe nur von vorne (Regel 6j) – ältere gespeicherte Outfits des Tages nicht mehr zeigen
const key = (day: string, gender: string) => `ob.daily.v3.${day}.${gender}`;
const poolKey = (gender: string) => `ob.daily.pool.v1.${gender}`;
const shownKey = (gender: string) => `ob.daily.shown.v1.${gender}`;

interface PoolEntry {
  day: string;
  outfit: Outfit;
}
interface Shown {
  day: string;
  id: string;
  itemIds: string[];
}

const POOL_MAX = 40;
/** ältere Outfits nicht mehr nehmen (Preise, Verfügbarkeit, Jahreszeit) */
const POOL_DAYS = 14;
/** dasselbe Outfit frühestens nach so vielen Tagen wieder, kein Teil von gestern/vorgestern … */
const REPEAT_DAYS = 14;
const PIECE_REPEAT_DAYS = 5;
/** ab dieser Punktzahl ist ein früheres Outfit gut genug */
export const GOOD_ENOUGH = 1.2;

/** Was gerade angesagt ist (HW 2026/27, siehe styleGuide.ts) – in deutschen und englischen Produktnamen. */
const TREND_WORDS =
  /wildleder|suede|\bcord|trench|chelsea|loafer|zopf|cable|fair.?isle|troyer|quarter.?zip|half.?zip|karo|check|fischgrät|herringbone|biker|lederjacke|leather jacket|field.?jacket|fieldjacket|chore|henley|waffel|waffle|straight|stehkragen|mandarin|bordeaux|burgund|senf|mustard|kobalt|cobalt|aubergine|pflaume|plum|creme|cream|samt|velvet|kunstfell|faux fur|ballerina|ballet|stiefel|boots?\b|trichterkragen|funnel|military|messenger|camel/i;

function daysBetween(a: string, b: string): number {
  return Math.round(Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000);
}

/**
 * Wie gut ist ein Outfit als Outfit des Tages? null = darf gar nicht gezeigt werden.
 * Bildqualität (nur KI-geprüfte Fotos, Schuhe als Paar), Farb-Harmonie, Stil-Stimmigkeit, Trends.
 */
export function dailyScore(o: Outfit): number | null {
  const items = o.items;
  if (!items.length) return null;
  // Bildqualität: nur echte Live-Teile mit geprüftem Foto, keine eigenen Teile (Foto liegt nur auf dem Handy)
  if (items.some((p) => p.source === 'own' || !p.photoOk)) return null;
  // Regeln 6e/6i: jedes Outfit braucht Schuhe als Paar, dazu Oberteil + Unterteil
  if (!['shoes', 'top', 'bottom'].every((slot) => items.some((p) => p.slot === slot))) return null;
  const harmony = harmonyScore(items.map((p) => p.colorHex));
  if (harmony < 0) return null; // Farben beißen sich
  let s = 1 + harmony;
  // Stil-Stimmigkeit: Formalität der Teile passt zusammen
  const f = items.map((p) => p.formality);
  const spread = Math.max(...f) - Math.min(...f);
  if (spread >= 3) s -= 0.6;
  else if (spread === 2) s -= 0.2;
  // Trends
  const hits = items.filter((p) => TREND_WORDS.test(`${p.name.de} ${p.name.en}`)).length;
  s += Math.min(hits, 3) * 0.2;
  return s;
}

/** Gute Live-Outfits merken – daraus kann später ein Outfit des Tages werden (kostet dann nichts). */
export async function rememberForDaily(outfits: Outfit[], day: string): Promise<void> {
  const byGender = new Map<string, Outfit[]>();
  outfits
    .filter((o) => dailyScore(o) !== null)
    .forEach((o) => byGender.set(o.request.gender, [...(byGender.get(o.request.gender) ?? []), o]));
  for (const [gender, list] of byGender) {
    const pool = await loadJson<PoolEntry[]>(poolKey(gender), []);
    const fresh = pool.filter((e) => daysBetween(e.day, day) <= POOL_DAYS && !list.some((o) => o.id === e.outfit.id));
    // ohne die Tausch-Listen speichern (spart Platz)
    const added = list.map((o) => ({ day, outfit: { ...o, options: undefined } }));
    await saveJson(poolKey(gender), [...added, ...fresh].slice(0, POOL_MAX));
  }
}

/** Bestes früheres Outfit, das nicht kürzlich gezeigt wurde und gut genug ist. */
export function pickEarlier(
  candidates: Outfit[],
  shown: Shown[],
  day: string,
  bonus: (o: Outfit) => number = () => 0,
): Outfit | null {
  const recent = shown.filter((s) => daysBetween(s.day, day) < REPEAT_DAYS);
  const recentPieces = new Set(shown.filter((s) => daysBetween(s.day, day) < PIECE_REPEAT_DAYS).flatMap((s) => s.itemIds));
  let best: Outfit | null = null;
  let bestScore = GOOD_ENOUGH;
  candidates.forEach((o) => {
    if (recent.some((s) => s.id === o.id)) return;
    if (o.items.some((p) => recentPieces.has(p.id))) return;
    const base = dailyScore(o);
    const s = base === null ? null : base + bonus(o);
    if (s !== null && s >= bestScore) {
      best = o;
      bestScore = s;
    }
  });
  return best;
}

async function markShown(gender: string, day: string, outfit: Outfit) {
  const shown = await loadJson<Shown[]>(shownKey(gender), []);
  const keep = shown.filter((s) => daysBetween(s.day, day) < REPEAT_DAYS && s.day !== day);
  await saveJson(shownKey(gender), [{ day, id: outfit.id, itemIds: outfit.items.map((p) => p.id) }, ...keep]);
}

export async function liveDailyOutfit(
  request: OutfitRequest,
  locale: Locale,
  day: string,
  saved: Outfit[] = [],
): Promise<Outfit | null> {
  const cached = await loadJson<Outfit | null>(key(day, request.gender), null);
  if (cached) return cached;

  // 1. gutes früheres Outfit wiederverwenden (gespeicherte zählen etwas mehr – die mag der Nutzer)
  const pool = await loadJson<PoolEntry[]>(poolKey(request.gender), []);
  const shown = await loadJson<Shown[]>(shownKey(request.gender), []);
  const fromPool = pool.filter((e) => daysBetween(e.day, day) <= POOL_DAYS).map((e) => e.outfit);
  const fromSaved = saved.filter((o) => o.request.gender === request.gender);
  const savedIds = new Set(fromSaved.map((o) => o.id));
  const candidates = [...fromSaved, ...fromPool.filter((o) => !savedIds.has(o.id))];
  const earlier = pickEarlier(candidates, shown, day, (o) => (savedIds.has(o.id) ? 0.3 : 0));
  if (earlier) {
    await saveJson(key(day, request.gender), earlier);
    await markShown(request.gender, day, earlier);
    return earlier;
  }

  // 2. sonst ein neues bauen
  const seed = Number(day.replace(/-/g, '')) + (request.gender === 'men' ? 7 : 0);
  try {
    const plans = trendPlan(request, { locale, seed, count: 1 }).slice(0, 1);
    const [outfit] = await fulfillPlans(plans, {
      request,
      provider: remoteProvider(),
      locale,
      generatedBy: 'demo',
      usePlanText: true,
      extraShoes: false,
    });
    // nur mit echtem Paar-Foto bei den Schuhen (Regeln 6e, 6i)
    if (!outfit || !outfit.items.some((p) => p.slot === 'shoes' && p.photoOk)) return null;
    await saveJson(key(day, request.gender), outfit);
    await markShown(request.gender, day, outfit);
    await rememberForDaily([outfit], day);
    return outfit;
  } catch {
    return null;
  }
}
