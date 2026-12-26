/**
 * Outfits aus dem eigenen Schrank (Davin 17.12.: „Outfits aus deinem Schrank, die Sinn ergeben“). Seit 25.12. (Phase 7)
 * nur noch eigene Teile, ohne Kaufempfehlungen: neue Teile gibt es in der Shopping-Suche.
 *
 * Ablauf:
 *  1. Die App baut selbst sinnvolle Kombinationen (Farben, Schnitte, Formalität, Wetter, Anlass) – läuft immer, auch offline.
 *  2. Ist die KI erreichbar, stellt sie die 3 Outfits wie eine Stylistin zusammen (nur Text, keine Fotos → sehr günstig).
 *     Ungültige oder unstimmige KI-Antworten ersetzt Schritt 1.
 */
import { allowedForWeather, needsJacket, newId, scoreProduct, seededRandom, sortItems, targetFormality } from '@/services/ai/engine';
import { avoidedTypes } from '@/services/ai/intent';
import { postApi } from '@/services/api';
import { closedSlots, isExcluded } from '@/services/exclude';
import { ownTraits, scanWords } from '@/services/ownPieces';
import { colorIdsOf, hitsNoGoColor } from '@/services/products/userRules';
import { fitsWith, fitTogether } from '@/services/products/styleScore';
import { currentQuota, quotaFromResponse, readQuota, setQuota, usedUp } from '@/services/quota';
import { topPreferences } from '@/services/taste';
import type { GarmentType, Locale, Outfit, OutfitRequest, Product, Slot, TasteProfile, WardrobeItem } from '@/services/types';
import { harmonyScore } from '@/utils/colorHarmony';

const COUNT = 3;
const AI_TIMEOUT_MS = 30_000;
const SLOT_ORDER: Slot[] = ['head', 'outer', 'top', 'bottom', 'shoes', 'accessory'];

/** Eigene Teile für ein Outfit wählen */
const MAX_OWN = 3;

/** Teil an- oder abwählen. Nie zwei Paar Schuhe oder zwei Unterteile in einem Outfit: das neue ersetzt das alte. */
export function toggleOwn(ids: string[], item: WardrobeItem, wardrobe: WardrobeItem[]): string[] {
  if (ids.includes(item.id)) return ids.filter((id) => id !== item.id);
  const single = item.slot === 'shoes' || item.slot === 'bottom';
  const keep = single ? ids.filter((id) => wardrobe.find((w) => w.id === id)?.slot !== item.slot) : ids;
  return [...keep, item.id].slice(-MAX_OWN);
}

/** Ohne Oberteil und Hose/Rock gibt es kein Outfit */
export function closetMissing(wardrobe: Product[]): Slot[] {
  return (['top', 'bottom'] as Slot[]).filter((s) => !wardrobe.some((p) => p.slot === s));
}

function needsOuter(req: OutfitRequest): boolean {
  const t = req.temperature;
  return (t !== null && t < 17) || req.rain || (t === null && targetFormality(req) >= 4);
}

/** Punktzahl eines ganzen Outfits: jedes Teil zur Anfrage + alle Paare (gleiche Regeln wie beim Shopping) + Farbharmonie */
export function closetScore(items: Product[], req: OutfitRequest, taste?: TasteProfile): number {
  let s = items.reduce((sum, p, i) => sum + scoreProduct(p, req, taste) * 0.5 + fitsWith(p, items.slice(0, i)) * 1.5, 0);
  s += harmonyScore(items.map((p) => p.colorHex)) * 2;
  return s;
}

/** Stilbrüche; hier hat die App die eigenen Teile kombiniert, nicht die Person (sonst zählen eigene Teile dort nicht) */
const closetBreaks = (items: Product[]) =>
  items.flatMap((a, i) => items.slice(i + 1).flatMap((b) => fitTogether(a, b).breaks));

/** bestes Teil eines Bereichs zu den schon gewählten Teilen (null, wenn keins passt) */
function bestAddition(pool: Product[], chosen: Product[], req: OutfitRequest, taste?: TasteProfile, minGain = -Infinity) {
  let best: Product | null = null;
  let bestGain = minGain;
  pool.forEach((p) => {
    const gain = closetScore([...chosen, p], req, taste) - closetScore(chosen, req, taste);
    if (gain > bestGain) {
      bestGain = gain;
      best = p;
    }
  });
  return best as Product | null;
}

/**
 * Baut bis zu 3 verschiedene Outfits nur aus eigenen Teilen.
 * `avoid`: Teile-Kombinationen, die schon gezeigt wurden („Neu mischen“ soll etwas anderes bringen).
 */
export function localClosetOutfits(
  wardrobe: Product[],
  req: OutfitRequest,
  opts: { seed?: number; taste?: TasteProfile; avoid?: string[][] } = {},
): Product[][] {
  if (closetMissing(wardrobe).length) return [];
  const rand = seededRandom(opts.seed ?? Date.now());
  const weatherOk = (p: Product) => allowedForWeather(p, req);
  const bySlot = (slot: Slot) => {
    const all = wardrobe.filter((p) => p.slot === slot);
    const fit = all.filter(weatherOk);
    return (fit.length ? fit : all)
      .map((p) => ({ p, s: scoreProduct(p, req, opts.taste) }))
      .sort((a, b) => b.s - a.s)
      .slice(0, 12)
      .map((x) => x.p);
  };
  const tops = bySlot('top');
  const bottoms = bySlot('bottom');
  const shoes = bySlot('shoes');
  const outers = bySlot('outer');
  const heads = bySlot('head');
  const accessories = bySlot('accessory');
  const wantOuter = needsOuter(req);

  // alle Oberteil-Hose-Paare bewerten, dann jedes gute Paar mit Schuhen, Jacke usw. ergänzen
  const pairs = tops
    .flatMap((t) => bottoms.map((b) => ({ items: [t, b], s: closetScore([t, b], req, opts.taste) + rand() * 1.2 })))
    .sort((a, b) => b.s - a.s)
    .slice(0, 30);
  const looks = pairs.map(({ items }) => {
    const chosen = [...items];
    const shoe = bestAddition(shoes, chosen, req, opts.taste);
    if (shoe) chosen.push(shoe);
    // Jacke/Mantel: bei Kälte oder Regen immer (wenn vorhanden), sonst nur, wenn sie das Outfit besser macht
    const outer = bestAddition(outers, chosen, req, opts.taste, wantOuter ? -Infinity : 0.5);
    if (outer) chosen.push(outer);
    const head = bestAddition(heads, chosen, req, opts.taste, 0.5);
    if (head) chosen.push(head);
    const acc = bestAddition(accessories, chosen, req, opts.taste, 0.5);
    if (acc) chosen.push(acc);
    return { items: chosen, s: closetScore(chosen, req, opts.taste) + rand() * 1.2 };
  });

  // 3 Outfits, die sich unterscheiden: dasselbe Oberteil oder dieselbe Hose kostet Punkte
  const seen = (opts.avoid ?? []).map(keyOf);
  const picked: Product[][] = [];
  const used = new Map<string, number>();
  const pool = looks.filter((l) => !seen.includes(keyOf(l.items.map((p) => p.id))));
  const candidates = pool.length ? pool : looks;
  while (picked.length < COUNT) {
    let best: { items: Product[]; s: number } | null = null;
    let bestScore = -Infinity;
    candidates.forEach((l) => {
      const key = l.items
        .map((p) => p.id)
        .sort()
        .join('|');
      if (
        picked.some(
          (p) =>
            p
              .map((x) => x.id)
              .sort()
              .join('|') === key,
        )
      )
        return;
      const repeat = l.items.reduce(
        (sum, p) => sum + (used.get(p.id) ?? 0) * (p.slot === 'top' || p.slot === 'bottom' ? 4 : 1.5),
        0,
      );
      const s = l.s - repeat;
      if (s > bestScore) {
        bestScore = s;
        best = l;
      }
    });
    if (!best) break;
    const items = (best as { items: Product[] }).items;
    picked.push(items);
    items.forEach((p) => used.set(p.id, (used.get(p.id) ?? 0) + 1));
  }
  return picked.map(sortItems);
}

// ---------------------------------------------------------------------------
// KI (Server, nur Text): stellt die Outfits wie eine Stylistin zusammen
// ---------------------------------------------------------------------------

export interface ClosetAiItem {
  id: string;
  name: string;
  type: GarmentType;
  color: string;
  fabrics: string[];
  warmth: number;
  formality: number;
  fit?: string;
  occasions: string[];
  /** Stil, Muster und Einzelheiten vom Scan */
  look?: string;
  note?: string;
}

export interface ClosetAiOutfit {
  itemIds: string[];
  title: string;
  why: string;
}

/** aus dem gelernten Stil-Profil: Stile, Schnitte/Stoffe/Muster und Farben, die der Person gefallen */
export type ClosetTaste = Pick<ReturnType<typeof topPreferences>, 'looks' | 'traits' | 'colors' | 'avoidColors'>;

export interface ClosetAiBody {
  items: ClosetAiItem[];
  request: Pick<
    OutfitRequest,
    'gender' | 'age' | 'occasion' | 'styles' | 'styleText' | 'temperature' | 'rain' | 'note' | 'colors'
  >;
  /** fehlt, wenn die Person ihren Stil selbst beschreibt (dann zählt nur der) */
  taste?: ClosetTaste;
  locale: Locale;
  /** schon gezeigte Kombinationen (kurze IDs) */
  avoid: string[][];
}

async function askAi(body: ClosetAiBody): Promise<ClosetAiOutfit[] | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);
  try {
    // Tageslimit erreicht: ohne KI weiter (die App stellt die Outfits dann selbst zusammen)
    if (usedUp(currentQuota(), 'outfits')) return null;
    const res = await postApi('/api/closet', body, controller.signal);
    const limit = await quotaFromResponse(res);
    if (limit) {
      setQuota(limit);
      return null;
    }
    if (!res.ok) return null;
    const data = (await res.json()) as { outfits?: ClosetAiOutfit[]; quota?: unknown };
    const q = readQuota(data.quota);
    if (q) setQuota(q);
    return Array.isArray(data.outfits) ? data.outfits : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** KI-Outfit prüfen: nur echte Schrank-Teile, jeder Bereich höchstens einmal, Oberteil + Hose/Rock Pflicht */
export function validAiItems(ids: string[], byId: Map<string, Product>): Product[] | null {
  const items = ids.map((id) => byId.get(id)).filter((p): p is Product => !!p);
  const slots = items.map((p) => p.slot);
  if (items.length !== ids.length || new Set(slots).size !== slots.length) return null;
  if (!slots.includes('top') || !slots.includes('bottom')) return null;
  return sortItems(items);
}

function toOutfit(items: Product[], req: OutfitRequest, text: { title: string; why: string }): Outfit {
  return {
    id: newId('closet'),
    title: text.title,
    description: text.why,
    items,
    createdAt: Date.now(),
    request: req,
    generatedBy: 'demo',
    closet: { ideas: [] },
  };
}

function localText(items: Product[], locale: Locale): { title: string; why: string } {
  const main = items.find((p) => p.slot === 'outer') ?? items.find((p) => p.slot === 'top') ?? items[0];
  const names = SLOT_ORDER.flatMap((s) => items.filter((p) => p.slot === s)).map((p) => p.name[locale]);
  return locale === 'de'
    ? { title: `Dein Look mit ${main.name.de}`, why: `${names.join(' · ')} – alles aus deinem Schrank.` }
    : { title: `Your look with ${main.name.en}`, why: `${names.join(' · ')} – all from your wardrobe.` };
}

export interface ClosetResult {
  outfits: Outfit[];
  /** fehlende Bereiche, wenn es gar kein Outfit gibt (z. B. keine Hose im Schrank) */
  missing: Slot[];
  /** true = die KI hat die Outfits zusammengestellt */
  ai: boolean;
}

const keyOf = (ids: string[]) => [...ids].sort().join('|');

/** Hauptfunktion: 3 Outfits aus dem Schrank. `avoid`: zuletzt gezeigte Kombinationen (Teile-IDs), die neuesten zuerst */
export async function buildClosetOutfits(
  wardrobe: WardrobeItem[],
  req: OutfitRequest,
  opts: { locale: Locale; taste?: TasteProfile; avoid?: string[][]; seed?: number; useAi?: boolean },
): Promise<ClosetResult> {
  // No-Go-Farben gelten immer (Davin 26.12.), auch wenn es dann kein Outfit gibt
  const colored = wardrobe.filter((p) => !hitsNoGoColor({ ...p, source: 'demo' }, req.preferences?.avoidColors));
  const missing = closetMissing(colored);
  if (missing.length) return { outfits: [], missing, ai: false };
  const { locale } = opts;
  // ausgeschlossene Teile und „trage ich nie“, solange der Schrank dann noch ein ganzes Outfit hergibt
  const allowed = colored.filter((p) => !isExcluded(p.type, req));
  const shoes = (list: Product[]) => list.some((p) => p.slot === 'shoes');
  const complete = !closetMissing(allowed).length && (shoes(allowed) === shoes(colored) || closedSlots(req).includes('shoes'));
  const pieces = (complete ? allowed : colored).map((p) => ({ ...p, seen: ownTraits(p) }));
  // ein kleiner Schrank hat nur wenige Kombinationen: dann darf sich etwas wiederholen
  const count = (slot: Slot) => pieces.filter((p) => p.slot === slot).length;
  const avoid = (opts.avoid ?? []).slice(0, Math.max(0, count('top') * count('bottom') - COUNT));
  const local = localClosetOutfits(pieces, req, { seed: opts.seed, taste: opts.taste, avoid });

  // kurze IDs sparen KI-Kosten
  const shortId = new Map(pieces.map((p, i) => [p.id, `i${i + 1}`]));
  const byShort = new Map<string, Product>(pieces.map((p, i) => [`i${i + 1}`, p]));
  const ownStyle = !!req.styleText?.trim();
  const note = [req.extra, req.note, req.preferences?.notes].filter(Boolean).join('. ') || undefined;
  const plans =
    opts.useAi === false
      ? null
      : await askAi({
          items: pieces.map((p) => ({
            id: shortId.get(p.id)!,
            name: p.name[locale],
            type: p.type,
            color: colorIdsOf(p).join('/'),
            fabrics: p.fabrics,
            warmth: p.warmth,
            formality: p.formality,
            fit: p.fit,
            occasions: p.occasions,
            look: scanWords(p) || undefined,
            note: p.note?.slice(0, 80) || undefined,
          })),
          request: {
            gender: req.gender,
            age: req.age ?? null,
            occasion: req.occasion,
            styles: ownStyle ? [] : req.styles,
            styleText: req.styleText,
            temperature: req.temperature,
            rain: req.rain,
            note,
            colors: req.colors,
          },
          ...(opts.taste && !ownStyle && { taste: topPreferences(opts.taste) }),
          locale,
          avoid: avoid
            .slice(0, 12)
            .flatMap((ids) => (ids.every((id) => shortId.has(id)) ? [ids.map((id) => shortId.get(id)!)] : [])),
        });

  // ein Outfit ohne Schuhe ist kein Outfit (Regel 6i), im Winter auch keins ohne Jacke (Davin 26.12.): hat die KI sie
  // vergessen, kommen die passendsten aus dem Schrank dazu
  const jacket = needsJacket(req) && !avoidedTypes(note).includes('jacket');
  const musts: Slot[] = jacket ? ['shoes', 'outer'] : ['shoes'];
  const fromAi = (plans ?? []).slice(0, COUNT + 2).flatMap((plan) => {
    let items = validAiItems(Array.isArray(plan.itemIds) ? plan.itemIds : [], byShort);
    if (!items) return [];
    for (const slot of musts) {
      if (items.some((p) => p.slot === slot)) continue;
      const all = pieces.filter((p) => p.slot === slot);
      const warm = slot === 'outer' ? all.filter((p) => allowedForWeather(p, req)) : [];
      const extra = bestAddition(warm.length ? warm : all, items, req, opts.taste);
      if (extra) items = sortItems([...items, extra]);
    }
    const fallback = localText(items, locale);
    const title = (plan.title ?? '').trim().slice(0, 60) || fallback.title;
    const why = (plan.why ?? '').trim().slice(0, 220) || fallback.why;
    // selbst beschriebene Stile dürfen Regeln brechen (Muster-Mix, Farbblöcke), sonst zählt ein Stilbruch als Fehler;
    // Hoodie zur Stoffhose („schick“ zu lässig) kann die KI dagegen so gewollt haben
    return [{ items, title, why, ai: true, good: ownStyle || closetBreaks(items).every((b) => b === 'schick') }];
  });
  const fromApp = local.map((items) => ({ items, ...localText(items, locale), ai: false, good: !closetBreaks(items).length }));

  // stimmige zuerst: die der KI, dann die der App; unstimmige nur, wenn der Schrank nichts Besseres hergibt
  const all = [...fromAi, ...fromApp];
  const picked = [...all.filter((l) => l.good), ...all.filter((l) => !l.good)]
    .filter((l, i, list) => list.findIndex((o) => keyOf(o.items.map((p) => p.id)) === keyOf(l.items.map((p) => p.id))) === i)
    .slice(0, COUNT);
  return { outfits: picked.map((l) => toOutfit(l.items, req, l)), missing: [], ai: picked.some((l) => l.ai) };
}
