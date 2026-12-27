/**
 * „Outfit des Tages“ auf der Startseite: aus der Live-Suche (echte Teile, flach, Schuhe nur als geprüftes Paar).
 * Wird einmal pro Tag festgelegt und auf dem Handy gespeichert.
 * Zuerst wird ein gutes früheres Outfit wiederverwendet (gespeichert oder vor Kurzem gebaut) – das kostet nichts.
 * Nur wenn keins gut genug ist, wird ein neues gebaut (wenige Suchen) – höchstens einmal pro Tag.
 * Davin 20.12.: passend zum echten Wetter am Ort (Temperatur, Regen) und zum Stil des Nutzers.
 * Ändert sich das Wetter im Lauf des Tages deutlich, wird ein früheres passendes Outfit gesucht (kostenlos);
 * ein zweites Mal gebaut wird am selben Tag nicht.
 */
import { GARMENTS } from '@/data/garments';
import { RAIN_BAD } from '@/data/weatherWords';
import { needsJacket, tooThin } from '@/services/ai/engine';
import { trendPlan } from '@/services/ai/plan';
import { emptyDiag, emptyReason, fulfillInBudget } from '@/services/products/fulfill';
import { completeLook } from '@/services/products/pieceKind';
import { wholeOutfit } from '@/services/products/substitute';
import { checkedVersion, turnedPhoto } from '@/services/products/photoVerdicts';
import { hitsNoGoColor } from '@/services/products/userRules';
import { photoCheckStats, remoteProvider } from '@/services/products/remote';
import type { ProductProvider } from '@/services/products/types';
import { APP_HEADER, APP_TOKEN, DEVICE_HEADER } from '@/services/appAccess';
import { api, getDeviceId, postApi } from '@/services/api';
import { shareableOutfit } from '@/services/dailyPool.shared';
import { tasteFit, topPreferences } from '@/services/taste';
import type { Locale, Outfit, OutfitRequest, StyleId, TasteProfile } from '@/services/types';
import { loadJson, removeKeys, saveJson } from '@/state/storage';
import { cutoutUri } from '@/utils/api';
import { harmonyScore } from '@/utils/colorHarmony';
import { isUncuttable } from '@/utils/keyedImage';

// v3: Schuhe nur von vorne (Regel 6j) – ältere gespeicherte Outfits des Tages nicht mehr zeigen
// v4: mit Wetter-Stufe (Davin 20.12.)
// v5: bei Kälte nie ohne Jacke (Davin 26.12.)
/** Heutiges Datum nach der Uhr des Handys (nicht UTC: sonst wechselt das Outfit des Tages in Berlin erst um 1 Uhr) */
export function localDay(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const key = (day: string, gender: string) => `ob.daily.v5.${day}.${gender}`;
const poolKey = (gender: string) => `ob.daily.pool.v1.${gender}`;
const shownKey = (gender: string) => `ob.daily.shown.v1.${gender}`;

interface DayEntry {
  /** Wetter-Stufe, für die das Outfit gewählt wurde */
  ctx: string;
  /** null = heute wurde schon gesucht, aber nichts Passendes gefunden */
  outfit: Outfit | null;
  /** wie oft heute schon neu gebaut (ältere Einträge: true = einmal) */
  built: number | boolean;
}
/** Outfit für diesen Tag merken; frühere Tage löschen (sonst wird der Speicher des Handys jeden Tag voller) */
async function saveDay(day: string, gender: string, entry: DayEntry) {
  await saveJson(key(day, gender), entry);
  await removeKeys((k) => /^ob\.daily\.v\d+\./.test(k) && !k.includes(`.${day}.`));
}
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
/** so viele frühere Outfits höchstens auf Verfügbarkeit ansehen (kostenlos, aber jede Abfrage dauert) */
const STOCK_TRIES = 4;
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
  if (items.some((p) => p.source === 'own' || !p.photoOk || p.soldOut)) return null;
  // Regeln 6e/6i: genau ein Paar Schuhe, ein Oberteil, ein Unterteil, kein Teil auf dem falschen Platz (Davin 23.12.)
  if (!completeLook(items)) return null;
  const harmony = harmonyScore(items.map((p) => p.colorHex));
  if (harmony < 0) return null; // Farben beißen sich
  let s = 1 + harmony;
  // Stil-Stimmigkeit: Formalität der Teile passt zusammen
  const f = items.map((p) => p.formality);
  const spread = Math.max(...f) - Math.min(...f);
  if (spread >= 3) s -= 0.6;
  else if (spread === 2) s -= 0.2;
  return s;
}

/**
 * Trends (Davin 21.12. abends): nur, wenn sie zum persönlichen Stil passen. Hat die Person Stile gewählt,
 * zählen Trend-Teile nur in Outfits, die zu diesen Stilen passen; ohne gewählte Stile wie bisher.
 */
export function trendBonus(o: Outfit, styles: string[] = []): number {
  if (styles.length && styleFit(o, styles) <= 0) return 0;
  const hits = o.items.filter((p) => TREND_WORDS.test(`${p.name.de} ${p.name.en}`)).length;
  return Math.min(hits, 3) * 0.2;
}

/** Wetter-Stufe: kalt / kühl / mild / warm + nass. Kleine Änderungen (8 → 9 °C) ändern nichts. */
export function weatherBucket(temperature: number | null, rain: boolean): string {
  const t =
    temperature === null ? 'x' : temperature < 5 ? 'cold' : temperature < 12 ? 'cool' : temperature < 19 ? 'mild' : 'warm';
  return `${t}${rain ? '-wet' : ''}`;
}

/**
 * Passt das Outfit zum Wetter? null = gar nicht (z. B. ohne Jacke bei Frost, Wintermantel bei 25 °C).
 * Die Wärme kommt von der Art des Teils (Mantel, Pullover …), nicht vom Shop.
 */
export function weatherFit(o: Outfit, temperature: number | null, rain: boolean): number | null {
  if (temperature === null) return 0;
  const warmth = (p: Outfit['items'][number]) => GARMENTS[p.type]?.warmth ?? p.warmth;
  // (eine Weste oder zu dünne Jacke zählt bei Kälte nicht)
  const now = { ...o.request, exclude: [], temperature, rain };
  const thin = (p: Outfit['items'][number]) => tooThin(p.type, `${p.name.de} ${p.name.en}`, now);
  const outer = o.items.filter((p) => p.slot === 'outer' && !thin(p));
  const outerWarmth = Math.max(0, ...outer.map(warmth));
  const rest = o.items.filter((p) => p.slot !== 'shoes' && p.slot !== 'outer');
  const restWarmth = rest.length ? rest.reduce((a, p) => a + warmth(p), 0) / rest.length : 3;
  // dieselbe Regel wie bei neuen Outfits: unter 15 °C, bei Regen unter 20 °C, nie ohne Jacke
  if (needsJacket(now) && !outer.length) return null;
  let s = 0;
  if (temperature < 8) {
    s += outerWarmth >= 3 ? 0.3 : -0.5;
  } else if (temperature < 15) {
    s += 0.2;
  } else if (temperature < 21) {
    if (outerWarmth >= 4) s -= 0.5;
  } else {
    if (outerWarmth >= 3) return null;
    if (outer.length) s -= 0.3;
    if (restWarmth >= 3.5) s -= 0.5;
  }
  if (rain && o.items.some((p) => p.slot === 'shoes' && RAIN_BAD.test(`${p.name.de} ${p.name.en}`))) s -= 0.4;
  return s;
}

/** Passt das Outfit zum Stil des Nutzers (Stile aus dem Einstieg / Formular)? */
export function styleFit(o: Outfit, styles: string[]): number {
  if (!styles.length) return 0;
  const own = new Set<string>([...(o.request.styles ?? []), ...o.items.flatMap((p) => p.styles ?? [])]);
  return styles.some((s) => own.has(s)) ? 0.3 : 0;
}

/** stark gedrehte Schuhe sind nur die Notlösung für dieses eine Mal: nicht wiederverwenden und nicht weitergeben */
const turnedShoes = (o: Outfit) => o.items.some((p) => turnedPhoto(p));

/** Gute Live-Outfits merken – daraus kann später ein Outfit des Tages werden (kostet dann nichts). */
export async function rememberForDaily(outfits: Outfit[], day: string): Promise<void> {
  const byGender = new Map<string, Outfit[]>();
  outfits
    .filter((o) => dailyScore(o) !== null && !turnedShoes(o))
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

// ---- gemeinsamer Vorrat (Davin 20.12.): fertige Tages-Outfits anderer Handys mitbenutzen → weniger Kosten ----
const SHARED_TIMEOUT_MS = 4_000;

/** Outfits aus dem gemeinsamen Vorrat (leer, wenn der Server nicht erreichbar oder nichts da ist) */
export async function fetchSharedPool(gender: string, bucket: string): Promise<Outfit[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SHARED_TIMEOUT_MS);
  try {
    const res = await fetch(api(`/api/daily-pool?gender=${encodeURIComponent(gender)}&bucket=${encodeURIComponent(bucket)}`), {
      headers: { [APP_HEADER]: APP_TOKEN, [DEVICE_HEADER]: await getDeviceId() },
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { outfits?: Outfit[] };
    // Schuhe nur als geprüftes Paar-Foto (Regeln 6e, 6i)
    return (data.outfits ?? []).filter(
      (o) => o?.request?.gender === gender && o.items?.some((p) => p.slot === 'shoes' && p.photoOk),
    );
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/** selbst gebautes Tages-Outfit in den Vorrat stellen (nur Shop-Teile, nichts Persönliches) */
export async function shareToPool(gender: string, bucket: string, outfit: Outfit): Promise<void> {
  const shared = shareableOutfit(outfit);
  if (!shared || turnedShoes(outfit)) return;
  try {
    await postApi('/api/daily-pool', { gender, bucket, outfit: shared });
  } catch {
    // egal: dann baut das nächste Handy selbst
  }
}

/** pro Tag + Geschlecht nacheinander arbeiten – zwei schnelle Aufrufe (z. B. Wetter kommt kurz danach) bauen nie doppelt */
const queue = new Map<string, Promise<unknown>>();

export function liveDailyOutfit(
  request: OutfitRequest,
  locale: Locale,
  day: string,
  saved: Outfit[] = [],
  taste: TasteProfile | null = null,
): Promise<Outfit | null> {
  const k = `${day}|${request.gender}`;
  const next = (queue.get(k) ?? Promise.resolve())
    .catch(() => null)
    .then(() => dailyFor(request, locale, day, saved, taste));
  queue.set(k, next);
  return next;
}

/** ohne Teile, deren geprüftes Foto sich hier schon nicht freistellen ließ */
const cuttableOnly = (provider: ProductProvider): ProductProvider => ({
  ...provider,
  search: async (query) =>
    (await provider.search(query)).filter((p) => !isUncuttable(cutoutUri(checkedVersion(p) ?? p) ?? '', p.slot === 'shoes')),
});

async function dailyFor(
  request: OutfitRequest,
  locale: Locale,
  day: string,
  saved: Outfit[],
  taste: TasteProfile | null,
): Promise<Outfit | null> {
  const ctx = weatherBucket(request.temperature, request.rain);
  const avoid = request.preferences?.avoidColors;
  const noGo = (o: Outfit) => o.items.some((p) => hitsNoGoColor(p, avoid));
  const stored = await loadJson<DayEntry | null>(key(day, request.gender), null);
  const before = stored?.outfit ?? null;
  // No-Go-Farbe im Outfit von vorhin (z. B. gerade in den Einstellungen gewählt) oder unvollständig (ältere Fassung)
  const wrong = !!before && (noGo(before) || !completeLook(before.items));
  // Ausverkauftes wird kostenlos ersetzt (Tausch-Liste); geht das nicht, ein anderes Outfit wählen
  const still = before && !wrong ? await wholeOutfit(before, request, taste) : null;
  const cached = stored && still && !noGo(still) ? { ...stored, outfit: still } : null;
  const built = Number(stored?.built ?? 0);
  // gleiches Wetter, oder es hat sich geändert und das Outfit passt immer noch → bleibt (kein unnötiges Springen)
  if (cached && (cached.ctx === ctx || weatherFit(cached.outfit, request.temperature, request.rain) !== null)) {
    await saveDay(day, request.gender, { ...cached, ctx });
    return cached.outfit;
  }

  // 1. gutes früheres Outfit wiederverwenden (gespeicherte zählen etwas mehr – die mag der Nutzer),
  //    dazu Wetter und Stil des Nutzers
  const pool = await loadJson<PoolEntry[]>(poolKey(request.gender), []);
  const shown = await loadJson<Shown[]>(shownKey(request.gender), []);
  const fromPool = pool.filter((e) => daysBetween(e.day, day) <= POOL_DAYS).map((e) => e.outfit);
  const fromSaved = saved.filter((o) => o.request.gender === request.gender);
  const savedIds = new Set(fromSaved.map((o) => o.id));
  const candidates = [...fromSaved, ...fromPool.filter((o) => !savedIds.has(o.id))];
  const bonus = (o: Outfit) => {
    const fit = weatherFit(o, request.temperature, request.rain);
    if (fit === null || noGo(o)) return -99;
    // gewählte Stile (0,3) vor gelerntem Geschmack inkl. Nischen (höchstens 0,2) – Davin 21.12.
    return (
      fit + styleFit(o, request.styles) + trendBonus(o, request.styles) + tasteFit(o, taste) + (savedIds.has(o.id) ? 0.3 : 0)
    );
  };
  // das Outfit von vorhin (anderes Wetter) nicht als „neues“ nehmen
  const rejected = new Set([before?.id]);
  /** bestes Outfit der Liste, dessen Teile es gerade alle zu kaufen gibt und deren Fotos sich zeigen lassen */
  const pick = async (list: Outfit[], points: (o: Outfit) => number) => {
    for (let i = 0; i < STOCK_TRIES; i++) {
      const best = pickEarlier(list.filter((o) => !rejected.has(o.id)), shown, day, points);
      if (!best) return null;
      const now = await wholeOutfit(best, request, taste, true);
      if (now) return now;
      rejected.add(best.id);
    }
    return null;
  };
  const earlier = await pick(candidates, bonus);
  if (earlier) {
    await saveDay(day, request.gender, { ctx, outfit: earlier, built });
    await markShown(request.gender, day, earlier);
    return earlier;
  }
  // 1b. fertiges Outfit aus dem gemeinsamen Vorrat (gleiches Geschlecht + Wetter), passend zum Stil
  const known = new Set(candidates.map((o) => o.id));
  const shared = (await fetchSharedPool(request.gender, ctx)).filter((o) => !known.has(o.id));
  // Ein Vorrats-Outfit ist genauso gebaut wie ein neues → es muss nur zum Wetter passen (keine höhere Hürde)
  const fromShared = await pick(shared, (o) => bonus(o) + GOOD_ENOUGH - (dailyScore(o) ?? 0));
  if (fromShared) {
    await saveDay(day, request.gender, { ctx, outfit: fromShared, built });
    await markShown(request.gender, day, fromShared);
    await rememberForDaily([fromShared], day);
    return fromShared;
  }

  // heute schon gebaut: nicht noch einmal (Kosten) – dann bleibt das Outfit von vorhin, oder es gibt heute keins
  // (hatte es eine No-Go-Farbe oder war es unvollständig, darf einmal neu gebaut werden: Vorgaben gehen vor Kosten)
  if (built && (!wrong || built > 1)) return cached?.outfit ?? null;

  // 2. sonst ein neues bauen
  const seed = Number(day.replace(/-/g, '')) + (request.gender === 'men' ? 7 : 0);
  try {
    // keine Stile gewählt → den gelernten Lieblingsstil nehmen (sonst bleibt es bei der Auswahl des Nutzers)
    const learned = !request.styles.length && taste && taste.events >= 3 ? (topPreferences(taste, 1).styles as StyleId[]) : [];
    const plans = trendPlan(learned.length ? { ...request, styles: learned } : request, { locale, seed, count: 1 }).slice(0, 1);
    // Lässt sich ein Foto nicht freistellen und gibt es keinen geprüften Ersatz, einmal ohne dieses Teil, und fiel nur ein
    // Teil der Suchen oder Prüfungen aus, gleich noch einmal: sonst bliebe der Tag leer (26.12.). Schon Geprüftes kostet
    // nichts noch einmal, neu geprüft wird nur, was fehlt.
    let outfit: Outfit | null = null;
    let disturbed = false;
    for (let round = 0; round < 2 && !outfit; round++) {
      const diag = emptyDiag();
      const failedBefore = photoCheckStats.failed;
      const [fresh]: (Outfit | undefined)[] = await fulfillInBudget(plans, {
        request,
        provider: cuttableOnly(remoteProvider()),
        locale,
        generatedBy: 'demo',
        usePlanText: true,
        extraShoes: false,
        diag,
      });
      disturbed = !!diag.searchesFailed || photoCheckStats.failed > failedBefore;
      outfit = fresh ? await wholeOutfit(fresh, request, taste) : null;
      if (!fresh && (!disturbed || ['search', 'photos'].includes(emptyReason(diag)))) break;
    }
    // nur vollständig und mit echtem Paar-Foto bei den Schuhen (Regeln 6e, 6i)
    if (!outfit || noGo(outfit) || !outfit.items.some((p) => p.slot === 'shoes' && p.photoOk)) {
      // Auch ein vergeblicher Versuch kostet Suchen: mitzählen, sonst sucht jeder Start der App neu.
      // Fiel dabei eine Suche oder Foto-Prüfung aus, zählt er nicht: dann klappt es beim nächsten Start.
      if (!disturbed)
        await saveDay(day, request.gender, { ctx: cached?.ctx ?? ctx, outfit: cached?.outfit ?? null, built: built + 1 });
      return cached?.outfit ?? null;
    }
    await saveDay(day, request.gender, { ctx, outfit, built: built + 1 });
    await markShown(request.gender, day, outfit);
    await rememberForDaily([outfit], day);
    void shareToPool(request.gender, ctx, outfit);
    return outfit;
  } catch {
    return cached?.outfit ?? null;
  }
}

/**
 * Teil im Outfit des Tages getauscht (Davin 21.12.): die neue Fassung für heute merken,
 * damit Startseite und nächster Start dasselbe zeigen. Andere Outfits bleiben unberührt.
 */
export async function keepDailyChanges(outfit: Outfit, day = localDay()): Promise<void> {
  const k = key(day, outfit.request.gender);
  const entry = await loadJson<DayEntry | null>(k, null);
  if (entry?.outfit?.id !== outfit.id) return;
  if (JSON.stringify(entry.outfit) === JSON.stringify(outfit)) return;
  await saveJson(k, { ...entry, outfit });
}
