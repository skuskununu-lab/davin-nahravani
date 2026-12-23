/**
 * Outfits aus dem eigenen Schrank (Davin 17.12.: „Outfits aus deinem Schrank, die Sinn ergeben“ + Kaufempfehlungen).
 *
 * Ablauf:
 *  1. Die App baut selbst sinnvolle Kombinationen (Farben, Formalität, Wetter, Anlass) – läuft immer, auch offline.
 *  2. Ist die KI erreichbar, stellt sie die 3 Outfits wie eine Stylistin zusammen (nur Text, keine Fotos → sehr günstig)
 *     und schlägt pro Outfit 2–3 Teile zum Kaufen vor, die es ergänzen. Ungültige KI-Antworten ersetzt Schritt 1.
 *  3. Die Kaufempfehlungen werden erst beim Anschauen als echte Shop-Teile gesucht (siehe closetBuys.ts).
 */
import { COLORS, NEUTRALS, colorIdFromHex } from '@/data/catalog';
import { GARMENTS } from '@/data/garments';
import {
  allowedForWeather,
  newId,
  pairScore,
  scoreProduct,
  seededRandom,
  sortItems,
  targetFormality,
} from '@/services/ai/engine';
import { postApi } from '@/services/api';
import { currentQuota, quotaFromResponse, readQuota, setQuota, usedUp } from '@/services/quota';
import { slotCap } from '@/services/products/budget';
import type {
  BuyIdea,
  GarmentType,
  Locale,
  Outfit,
  OutfitRequest,
  Product,
  Slot,
  TasteProfile,
  WardrobeItem,
} from '@/services/types';
import { harmonyScore } from '@/utils/colorHarmony';

const COUNT = 3;
const AI_TIMEOUT_MS = 30_000;
const MAX_IDEAS = 3;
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

/** Punktzahl eines ganzen Outfits: jedes Teil zur Anfrage + alle Paare untereinander + Farbharmonie */
export function closetScore(items: Product[], req: OutfitRequest, taste?: TasteProfile): number {
  let s = items.reduce((sum, p) => sum + scoreProduct(p, req, taste) * 0.5, 0);
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) s += pairScore(items[i], items[j]) * 1.5;
  s += harmonyScore(items.map((p) => p.colorHex)) * 2;
  return s;
}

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
  const seen = (opts.avoid ?? []).map((ids) => [...ids].sort().join('|'));
  const picked: Product[][] = [];
  const used = new Map<string, number>();
  const pool = looks.filter(
    (l) =>
      !seen.includes(
        l.items
          .map((p) => p.id)
          .sort()
          .join('|'),
      ),
  );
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
// Kaufempfehlungen ohne KI: was fehlt, was rundet das Outfit ab
// ---------------------------------------------------------------------------

function ideaType(slot: Slot, req: OutfitRequest): GarmentType {
  const f = targetFormality(req);
  const cold = req.temperature !== null && req.temperature < 8;
  switch (slot) {
    case 'shoes':
      if (req.rain || cold) return 'boots';
      if (f >= 4) return req.gender === 'women' ? 'heels' : 'loafers';
      if (f >= 3.3) return 'loafers';
      return 'sneakers';
    case 'outer':
      if (cold || req.rain) return 'coat';
      return f >= 3.5 ? 'blazer' : 'jacket';
    case 'head':
      return req.temperature !== null && req.temperature < 12 ? 'beanie' : 'cap';
    case 'accessory':
      return cold ? 'scarf' : 'bag';
    case 'top':
      return f >= 3.5 ? 'shirt' : 'tshirt';
    default:
      return f >= 3.5 ? 'trousers' : 'jeans';
  }
}

/** Farbe, die am besten zum Outfit passt (Schuhe, Taschen, Jacken: neutrale Töne) */
function ideaColor(slot: Slot, type: GarmentType, items: Product[]): string {
  const options = slot === 'shoes' || slot === 'accessory' || slot === 'outer' ? NEUTRALS : Object.keys(COLORS);
  let best = options[0];
  let bestScore = -Infinity;
  options.forEach((id, rank) => {
    const probe = { ...items[0], id: `probe-${id}`, slot, type, colorHex: COLORS[id].hex, source: 'demo' } as Product;
    const s =
      items.reduce((sum, p) => sum + pairScore(probe, p), 0) +
      harmonyScore([...items.map((p) => p.colorHex), probe.colorHex]) * 2 -
      rank * 0.05 -
      (items.some((p) => colorIdFromHex(p.colorHex) === id) ? 0.4 : 0);
    if (s > bestScore) {
      bestScore = s;
      best = id;
    }
  });
  return best;
}

export function searchText(type: GarmentType, colorId: string, req: OutfitRequest): string {
  const who = req.gender === 'men' ? 'Herren' : 'Damen';
  return `${who} ${GARMENTS[type].name.de.split(' / ')[0]} ${COLORS[colorId]?.name.de ?? ''}`.trim();
}

const REASONS: Record<'missing' | 'warm' | 'finish' | 'layer' | 'shoes', Record<Locale, string>> = {
  missing: { de: 'Fehlt in deinem Schrank für dieses Outfit.', en: 'Missing from your wardrobe for this outfit.' },
  warm: { de: 'Hält dich bei dem Wetter warm und passt farblich.', en: 'Keeps you warm in this weather and matches.' },
  finish: { de: 'Rundet das Outfit ab.', en: 'Finishes the outfit.' },
  layer: { de: 'Macht den Look eine Stufe edler.', en: 'Lifts the look a notch.' },
  shoes: {
    de: 'Ein zweites Paar, das genauso gut zu diesem Outfit passt.',
    en: 'A second pair that works just as well with this outfit.',
  },
};

/** andere Schuh-Art als die eigene (z. B. Loafer statt Sneaker) – als zweites Paar zum Outfit */
function otherShoeType(owned: GarmentType, req: OutfitRequest): GarmentType {
  const wanted = ideaType('shoes', req);
  if (wanted !== owned) return wanted;
  const order: GarmentType[] = owned === 'sneakers' ? ['loafers', 'boots'] : ['sneakers', 'boots', 'loafers'];
  return order.find((t) => t !== owned && GARMENTS[t].audiences.includes(req.gender)) ?? 'sneakers';
}

export function localBuyIdeas(items: Product[], req: OutfitRequest): BuyIdea[] {
  const have = new Set(items.map((p) => p.slot));
  const plan: { slot: Slot; why: keyof typeof REASONS }[] = [];
  if (!have.has('shoes')) plan.push({ slot: 'shoes', why: 'missing' });
  if (!have.has('outer') && needsOuter(req)) plan.push({ slot: 'outer', why: 'warm' });
  if (!have.has('accessory')) plan.push({ slot: 'accessory', why: 'finish' });
  if (!have.has('outer') && !needsOuter(req)) plan.push({ slot: 'outer', why: 'layer' });
  if (!have.has('head') && req.temperature !== null && req.temperature < 12) plan.push({ slot: 'head', why: 'warm' });
  // Outfit schon komplett? Dann ein zweites Paar Schuhe einer anderen Art (mind. 2 Empfehlungen)
  const ownShoe = items.find((p) => p.slot === 'shoes');
  if (plan.length < 2 && ownShoe) plan.push({ slot: 'shoes', why: 'shoes' });
  return plan.slice(0, MAX_IDEAS).map(({ slot, why }) => {
    const type = why === 'shoes' && ownShoe ? otherShoeType(ownShoe.type, req) : ideaType(slot, req);
    const color = ideaColor(slot, type, items);
    return { slot, type, color, query: searchText(type, color, req), why: REASONS[why] };
  });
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
  note?: string;
}

export interface ClosetAiOutfit {
  itemIds: string[];
  title: string;
  why: string;
  buy: { slot: Slot; type: GarmentType; color: string; search: string; why: string }[];
}

export interface ClosetAiBody {
  items: ClosetAiItem[];
  request: Pick<
    OutfitRequest,
    'gender' | 'age' | 'occasion' | 'styles' | 'temperature' | 'rain' | 'maxBudget' | 'maxItemPrice' | 'note' | 'colors'
  >;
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

export function validAiIdeas(buy: ClosetAiOutfit['buy'], items: Product[], req: OutfitRequest): BuyIdea[] {
  const have = new Set(items.map((p) => p.slot));
  const ideas: BuyIdea[] = [];
  let swaps = 0;
  (buy ?? []).forEach((b) => {
    const g = GARMENTS[b.type];
    if (!g || g.slot !== b.slot || ideas.some((i) => i.slot === b.slot)) return;
    // höchstens EINE Alternative zu einem Teil, das das Outfit schon hat – und dann eine andere Art (Loafer statt Sneaker)
    if (have.has(b.slot)) {
      if (swaps >= 1 || items.some((p) => p.slot === b.slot && p.type === b.type)) return;
      swaps++;
    }
    if (!g.audiences.includes(req.gender)) return;
    const color = COLORS[b.color] ? b.color : ideaColor(b.slot, b.type, items);
    const query =
      typeof b.search === 'string' && b.search.trim().length > 2 ? b.search.trim().slice(0, 80) : searchText(b.type, color, req);
    const why = (b.why ?? '').trim().slice(0, 140);
    ideas.push({ slot: b.slot, type: b.type, color, query, why: { de: why, en: why } });
  });
  return ideas.slice(0, MAX_IDEAS);
}

function toOutfit(items: Product[], req: OutfitRequest, ideas: BuyIdea[], text: { title: string; why: string }): Outfit {
  return {
    id: newId('closet'),
    title: text.title,
    description: text.why,
    items,
    createdAt: Date.now(),
    request: req,
    generatedBy: 'demo',
    closet: { ideas },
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

/** Hauptfunktion: 3 Outfits aus dem Schrank, mit Kaufideen. `previous`: gerade gezeigte Schrank-Outfits */
export async function buildClosetOutfits(
  wardrobe: WardrobeItem[],
  req: OutfitRequest,
  opts: { locale: Locale; taste?: TasteProfile; previous?: Outfit[]; seed?: number; useAi?: boolean },
): Promise<ClosetResult> {
  const missing = closetMissing(wardrobe);
  if (missing.length) return { outfits: [], missing, ai: false };
  const { locale } = opts;
  const avoid = (opts.previous ?? []).filter((o) => o.closet).map((o) => o.items.map((p) => p.id));
  const local = localClosetOutfits(wardrobe, req, { seed: opts.seed, taste: opts.taste, avoid });

  // kurze IDs sparen KI-Kosten
  const shortId = new Map(wardrobe.map((p, i) => [p.id, `i${i + 1}`]));
  const byShort = new Map<string, Product>(wardrobe.map((p, i) => [`i${i + 1}`, p]));
  const plans =
    opts.useAi === false
      ? null
      : await askAi({
          items: wardrobe.map((p) => ({
            id: shortId.get(p.id)!,
            name: p.name[locale],
            type: p.type,
            color: colorIdFromHex(p.colorHex) ?? p.colorName.en,
            fabrics: p.fabrics,
            warmth: p.warmth,
            formality: p.formality,
            fit: p.fit,
            occasions: p.occasions,
            note: p.note?.slice(0, 80) || undefined,
          })),
          request: {
            gender: req.gender,
            age: req.age ?? null,
            occasion: req.occasion,
            styles: req.styles,
            temperature: req.temperature,
            rain: req.rain,
            maxBudget: req.maxBudget,
            maxItemPrice: req.maxItemPrice,
            note: [req.styleText && `Style: ${req.styleText}.`, req.note].filter(Boolean).join(' ') || undefined,
            colors: req.colors,
          },
          locale,
          avoid: avoid.map((ids) => ids.map((id) => shortId.get(id) ?? id)),
        });

  const outfits: Outfit[] = [];
  const taken = new Set<string>();
  const keyOf = (items: Product[]) =>
    items
      .map((p) => p.id)
      .sort()
      .join('|');
  (plans ?? []).slice(0, COUNT + 2).forEach((plan) => {
    if (outfits.length >= COUNT) return;
    let items = validAiItems(Array.isArray(plan.itemIds) ? plan.itemIds : [], byShort);
    // ein Outfit ohne Schuhe ist kein Outfit (Regel 6i): hat der Schrank Schuhe, kommen die passendsten dazu
    if (items && !items.some((p) => p.slot === 'shoes')) {
      const shoe = bestAddition(
        wardrobe.filter((p) => p.slot === 'shoes'),
        items,
        req,
        opts.taste,
      );
      if (shoe) items = sortItems([...items, shoe]);
    }
    if (!items || taken.has(keyOf(items))) return;
    taken.add(keyOf(items));
    const ideas = validAiIdeas(plan.buy, items, req);
    const title = (plan.title ?? '').trim().slice(0, 60);
    const why = (plan.why ?? '').trim().slice(0, 220);
    const fallback = localText(items, locale);
    outfits.push(
      toOutfit(items, req, ideas.length ? ideas : localBuyIdeas(items, req), {
        title: title || fallback.title,
        why: why || fallback.why,
      }),
    );
  });
  const ai = outfits.length > 0;
  // fehlende Outfits (KI nicht erreichbar oder Antwort unbrauchbar) mit den eigenen ergänzen
  local.forEach((items) => {
    if (outfits.length >= COUNT || taken.has(keyOf(items))) return;
    taken.add(keyOf(items));
    outfits.push(toOutfit(items, req, localBuyIdeas(items, req), localText(items, locale)));
  });
  return { outfits, missing: [], ai };
}

/** Höchstpreis je Kaufempfehlung: das Budget wird auf die Empfehlungen verteilt (wie bei normalen Outfits) */
export function ideaCap(idea: BuyIdea, ideas: BuyIdea[], req: OutfitRequest): number | null {
  return slotCap(
    idea.slot,
    ideas.map((i) => i.slot),
    req,
  );
}
