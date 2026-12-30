/**
 * Budget-Regeln. Die €-Grenzen aus Formular oder Chat sind HART:
 *  - "Budget pro Teil": kein einzelnes Teil darf teurer sein.
 *  - "Budget fürs ganze Outfit": die Summe aller gekauften Teile darf nicht drüber liegen.
 * Eigene Teile aus dem Schrank kosten nichts und zählen nicht mit.
 */
import { isLuxury } from '@/data/luxuryHouses';
import type { BudgetCheck, GarmentType, OutfitRequest, Product, Slot } from '@/services/types';

/** Grober Anteil eines Teils am Gesamtbudget (Jacke/Mantel ist meist das teuerste Teil). */
export const SLOT_SHARE: Record<Slot, number> = {
  outer: 0.32,
  top: 0.18,
  bottom: 0.18,
  shoes: 0.22,
  head: 0.06,
  accessory: 0.14,
};

export const OPTIONAL_SLOTS: Slot[] = ['head', 'accessory'];

/**
 * Budget-Regel (Davin 22.12. abends, gilt für jedes Budget bis 500.000 €): nie über dem Budget, höchstens 30 %
 * darunter und möglichst nah dran. Angepeilt werden 92 %, ab 85 % ist es gut („450.000 € → mindestens 380.000 €“).
 */
const BUDGET_AIM = 0.92;
const BUDGET_GOOD = 0.85;
const BUDGET_LOWEST = 0.7;

/**
 * So viel kosten Kleidung und Schuhe eines Luxus-Outfits ungefähr (Mantel 6.000–20.000 €, Schuhe 1.500–3.000 €).
 * Was darüber liegt, kann nur das Accessoire tragen: eine feine Uhr oder Schmuck.
 */
export const CLOTHES_MAX = 15_000;
const BIG_TYPES: GarmentType[] = ['watch', 'jewelry', 'bag'];
/** Uhr, Schmuck oder Tasche: kostet selbst viel, dann trägt nicht der Mantel das Budget (s. slotPart) */
export const isFine = (type: GarmentType): boolean => BIG_TYPES.includes(type);
/** auch knapp darüber keine billige Uhr: so viel wie bei 15.000 € (s. watchFloor) */
const BIG_FROM = 1500;

/**
 * Preisrahmen des Accessoires, das bei sehr hohen Budgets den Rest trägt (null = normales Budget oder normales Teil).
 * `clothes` = was sonst gekauft wird: ohne Mantel oder Jacke muss die Uhr mehr tragen
 */
export function bigPiece(
  type: GarmentType,
  max: number | null | undefined,
  clothes: Slot[] = ['outer'],
): { min: number; aim: number; max: number } | null {
  if (!max || max <= CLOTHES_MAX || !isFine(type)) return null;
  const aim = Math.max(BIG_FROM, Math.round((max - CLOTHES_MAX) * BUDGET_AIM));
  const min = Math.max(BIG_FROM, Math.round(aim * 0.8));
  const rest = clothes.reduce((sum, s) => sum + restFloor(s, clothes, CLOTHES_MAX), 0);
  const missing = roundUp(max * BUDGET_LOWEST - rest);
  if (!clothes.includes('outer') && missing > min) {
    const others = clothes.reduce((sum, s) => sum + restPart(s, clothes, CLOTHES_MAX), 0);
    return { min: missing, aim: Math.round((max - others) * BUDGET_AIM), max: max - rest };
  }
  return { min, aim, max: Math.floor(Math.max(max * 0.5, max - CLOTHES_MAX * 0.8)) };
}

/** ab hier zählt ein Preis nur noch bei Häusern und Stoffen, die wirklich so teuer sind (s. luxuryHouses.ts) */
const HOUSE_FROM = 2500;
/** kein Teil ist teurer (Preise wie 16.072.025 € sind ein Datum im falschen Feld) */
const PRICE_LIMIT = { clothes: 100_000, accessory: 1_000_000 };

/** Kann der Preis stimmen? Falsche Preise im Katalog passen sonst genau in die teuren Outfits. */
export function believablePrice(p: Pick<Product, 'price' | 'brand' | 'name' | 'type'>): boolean {
  if (p.price < HOUSE_FROM) return true;
  if (p.type === 'watch' || p.type === 'jewelry') return p.price <= PRICE_LIMIT.accessory;
  return p.price <= PRICE_LIMIT.clothes && isLuxury(p.brand, p.name.en);
}

export function outfitTotal(items: Product[]): number {
  return items.filter((p) => p.source !== 'own').reduce((sum, p) => sum + p.price, 0);
}

/** Höchstpreis, den ein einzelnes Teil auf keinen Fall überschreiten darf. */
export function hardItemCap(req: Pick<OutfitRequest, 'maxBudget' | 'maxItemPrice'>): number | null {
  const caps = [req.maxItemPrice, req.maxBudget].filter((v): v is number => typeof v === 'number' && v > 0);
  return caps.length ? Math.min(...caps) : null;
}

/**
 * Zielpreis für ein Teil in einem bestimmten Bereich, wenn das Gesamtbudget
 * auf die Teile verteilt wird (`slots` = alle Bereiche, die gekauft werden).
 * Mit etwas Spielraum – am Ende prüft `fitToBudget` die Summe.
 */
export function slotCap(
  slot: Slot,
  slots: Slot[],
  req: Pick<OutfitRequest, 'maxBudget' | 'maxItemPrice'>,
  carried = false,
): number | null {
  const caps: number[] = [];
  if (req.maxItemPrice && req.maxItemPrice > 0) caps.push(req.maxItemPrice);
  if (req.maxBudget && req.maxBudget > 0) {
    const even = evenPart(slot, slots, req.maxBudget);
    const part = carried ? even : Math.max(even, slotPart(slot, slots, req.maxBudget));
    // so viel bleibt mindestens für die anderen Teile (ihr Mindestpreis, s. slotFloor)
    const others = carried ? 0 : (req.maxBudget - part) * BUDGET_GOOD * 0.8;
    caps.push(Math.min(req.maxBudget * 0.9, req.maxBudget - others, part * 1.5));
  }
  return caps.length ? Math.floor(Math.min(...caps)) : null;
}

/** ein im Chat verlangtes Teil darf mehr vom Budget kosten als sein üblicher Anteil: eine Lederjacke ist nie billig */
export const WISH_SHARE = 0.7;
/** bis hierher bleibt für die anderen Teile daneben wenig übrig: für sie gilt dann nur die Preisklasse als Untergrenze */
export const WISH_TIGHT = 1000;

/** Ab hier ist das Outfit nah genug am Budget: 450 € → 383 €, 450.000 € → 382.500 €. Ohne Budget keine Untergrenze. */
export function budgetFloor(max: number | null | undefined): number | null {
  return max && max > 0 ? Math.round(max * BUDGET_GOOD) : null;
}

/** Anteil eines Teils nach SLOT_SHARE */
function evenPart(slot: Slot, slots: Slot[], amount: number): number {
  const shares = (slots.length ? slots : [slot]).reduce((sum, s) => sum + SLOT_SHARE[s], 0);
  return amount * (SLOT_SHARE[slot] / (shares || 1));
}

/**
 * Viel teurer gibt es diese Teile kaum (gezählt 25.12. an 426 echten Luxus-Teilen): Hosen meist 1.500–2.500 €, Schuhe
 * 1.500–3.000 €, Oberteile bis etwa 6.000 €. Mäntel und Jacken (Nerz, Shearling, Python, Vicuña) reichen bis über 30.000 €.
 */
const TOP_PRICE: Record<Slot, number> = { outer: Infinity, top: 5000, bottom: 2200, shoes: 2500, head: 500, accessory: 1000 };

/**
 * Anteil eines Teils an dem, was Kleidung und Schuhe kosten sollen. Bei großen Budgets trägt der Mantel oder die Jacke,
 * was die anderen Teile nicht kosten können (Davin 25.12.: 15.000 bis 30.000 € „auch ohne Schmuck“).
 */
function slotPart(slot: Slot, slots: Slot[], amount: number): number {
  if (!slots.includes('outer')) return evenPart(slot, slots, amount);
  if (slot !== 'outer') return restPart(slot, slots, amount);
  return amount - slots.filter((s) => s !== 'outer').reduce((sum, s) => sum + restPart(s, slots, amount), 0);
}

/** Anteil von Oberteil, Hose, Schuhen: nie mehr, als sie wirklich kosten */
const restPart = (slot: Slot, slots: Slot[], amount: number) => Math.min(TOP_PRICE[slot], evenPart(slot, slots, amount));

const ROUND = 500;
const roundUp = (v: number) => Math.ceil(v / ROUND) * ROUND;
const roundDown = (v: number) => (v < 1000 ? Math.floor(v) : Math.floor(v / ROUND) * ROUND);
/** ihr Mindestpreis bei sehr hohen Budgets */
const restFloor = (slot: Slot, slots: Slot[], amount: number) => roundDown(restPart(slot, slots, amount) * BUDGET_GOOD * 0.8);

/**
 * Mindestpreise über CLOTHES_MAX (Davin 28.12.): zusammen kosten alle Teile immer mindestens 70 % vom Budget, die Uhr
 * (`carried`) zählt mit. Vorher waren es oft nur 40 %, dann passte höchstens ein Outfit. Was Oberteil, Hose und Schuhe
 * nicht kosten können, trägt der Mantel; Uhr oder nicht, sie bekommen gleich viel.
 */
function highFloor(slot: Slot, slots: Slot[], max: number, carried: boolean): number {
  const amount = clothesPart(max, carried);
  if (slot !== 'outer') return restFloor(slot, slots, amount);
  const others = slots.filter((s) => s !== 'outer').reduce((sum, s) => sum + restFloor(s, slots, amount), 0);
  const watch = carried ? bigPiece('watch', max)!.min : 0;
  // trägt eine sehr teure Uhr fast alles, bleibt der Mantel trotzdem in der Preisklasse
  return Math.max(roundUp(max * BUDGET_LOWEST - others - watch), roundDown(evenPart(slot, slots, amount) * BUDGET_GOOD * 0.5));
}

/** was Kleidung und Schuhe tragen: über CLOTHES_MAX nur dann das ganze Budget, wenn keine Uhr und kein Schmuck dabei ist */
const clothesPart = (max: number, carried: boolean) => (carried ? Math.min(max, CLOTHES_MAX) : max);

/** dieser Teil vom Anteil an der Untergrenze, aber nie ein Mindestpreis unter 30 € */
function partFloor(slot: Slot, slots: Slot[], amount: number | null | undefined, part: number): number | null {
  const min = amount && amount > 0 ? Math.floor(evenPart(slot, slots, amount) * BUDGET_GOOD * part) : 0;
  return min >= 30 ? min : null;
}

/**
 * Mindestpreis, mit dem zuerst gesucht wird (die Summe prüft fitToBudget). Bis 24.12. war es nur der halbe Anteil: oft lag
 * das Outfit dann unter 70 % vom Budget und wurde nicht gezeigt. Sehr hohe Budgets: s. highFloor
 */
export function slotFloor(slot: Slot, slots: Slot[], req: Pick<OutfitRequest, 'maxBudget'>, carried = false): number | null {
  const max = req.maxBudget ?? 0;
  // (ohne Mantel und ohne Uhr müssen Oberteil, Hose und Schuhe das ganze Budget unter sich aufteilen)
  if (max > CLOTHES_MAX && (carried || slots.includes('outer'))) return highFloor(slot, slots, max, carried);
  if (carried) return partFloor(slot, slots, max, 0.8);
  const even = partFloor(slot, slots, max, 0.8);
  if (!even) return null;
  const part = slotPart(slot, slots, max);
  // der große Mantel kostet mindestens, was ohne ihn zu 70 % vom Budget fehlt; Hose und Schuhe dürfen günstiger sein
  const floor = slot === 'outer' ? Math.max(even, part - max * (1 - BUDGET_LOWEST)) : Math.min(even, part * BUDGET_GOOD * 0.8);
  return Math.floor(floor);
}

const ALL_SLOTS = Object.keys(SLOT_SHARE) as Slot[];
/** ab hier ist ein Teil Luxus: einen höheren Mindestpreis braucht auch das größte Budget nicht */
const LUXURY_FROM: Record<Slot, number> = { outer: 1000, top: 400, bottom: 400, shoes: 600, head: 150, accessory: 300 };

/**
 * Preisklasse (Davin 24.12.: „alles soll im gleichen Budget sein und in der gleichen Qualitätsklasse“): so viel kostet ein
 * gekauftes Teil mindestens, auch als Ersatz und in der Tausch-Liste. Lieber ein Outfit weniger als 50-€-Schuhe zum
 * 3.000-€-Mantel. Wer selbst eine kleinere Grenze pro Teil gewählt hat, bekommt keinen Mindestpreis.
 */
export function classFloor(slot: Slot, req: Pick<OutfitRequest, 'maxBudget' | 'maxItemPrice'>): number | null {
  const share = partFloor(slot, ALL_SLOTS, clothesPart(req.maxBudget ?? 0, true), 0.5);
  const floor = share && Math.min(share, LUXURY_FROM[slot]);
  return floor && (!req.maxItemPrice || req.maxItemPrice > floor) ? floor : null;
}

/** Wunschpreis für ein Teil: kosten alle Teile ungefähr so viel, liegt das Outfit knapp unter dem Budget */
export function slotAim(slot: Slot, slots: Slot[], req: Pick<OutfitRequest, 'maxBudget'>, carried = false): number | null {
  const max = req.maxBudget;
  if (!max || max <= 0) return null;
  const part = !carried ? slotPart : max <= CLOTHES_MAX ? evenPart : slot === 'outer' ? slotPart : restPart;
  return Math.round(part(slot, slots, clothesPart(max, carried)) * BUDGET_AIM);
}

/** Faire Aufteilung des Gesamtbudgets ohne Spielraum (für Hinweise an die KI). */
export function budgetSplit(slots: Slot[], maxBudget: number): Partial<Record<Slot, number>> {
  const out: Partial<Record<Slot, number>> = {};
  slots.forEach((s) => (out[s] = Math.floor(slotPart(s, slots, maxBudget))));
  return out;
}

export interface FitResult {
  items: Product[];
  budget?: BudgetCheck;
}

/**
 * Bringt ein Outfit unter das Gesamtbudget: tauscht teure Teile gegen
 * günstigere Treffer aus demselben Bereich (`pools`) und lässt notfalls
 * Mütze/Accessoire weg (nie eins aus `keep`: das hat die Person verlangt). Kommt es trotzdem nicht hin, steht das in `budget.ok`.
 */
export function fitToBudget(
  items: Product[],
  pools: Partial<Record<Slot, Product[]>>,
  req: Pick<OutfitRequest, 'maxBudget' | 'maxItemPrice'>,
  keep: Slot[] = [],
): FitResult {
  const canDrop = (slot: Slot) => OPTIONAL_SLOTS.includes(slot) && !keep.includes(slot);
  let current = [...items];
  const itemCap = hardItemCap(req);
  // 1. Pro-Teil-Grenze: zu teure Teile ersetzen oder (wenn optional) weglassen
  if (itemCap) {
    current = current.flatMap((item) => {
      if (item.source === 'own' || item.price <= itemCap) return [item];
      const alt = (pools[item.slot] ?? [])
        .filter((p) => p.price <= itemCap && !current.some((c) => c.id === p.id))
        .sort((a, b) => b.price - a.price)[0];
      if (alt) return [alt];
      return canDrop(item.slot) ? [] : [item];
    });
  }

  const max = req.maxBudget;
  if (!max || max <= 0) {
    return { items: current };
  }

  for (let round = 0; round < 16; round++) {
    const total = outfitTotal(current);
    if (total <= max) break;
    const over = total - max;

    let best: { from: Product; to: Product; score: number } | null = null;
    for (const item of current) {
      if (item.source === 'own') continue;
      const pool = (pools[item.slot] ?? []).filter(
        (p) => p.price < item.price && (!itemCap || p.price <= itemCap) && !current.some((c) => c.id === p.id),
      );
      if (!pool.length) continue;
      // Die Pools sind nach Passform sortiert (bestes zuerst). Am liebsten das
      // passendste Teil, das das Budget schon einhält – sonst das passendste günstigere.
      const enough = pool.find((p) => item.price - p.price >= over);
      const choice = enough ?? pool[0];
      const rank = (pools[item.slot] ?? []).indexOf(choice);
      const saving = item.price - choice.price;
      const score = enough ? 1e9 - rank * 1000 - saving / 1000 : saving;
      if (!best || score > best.score) best = { from: item, to: choice, score };
    }
    if (best) {
      const { from, to } = best;
      current = current.map((p) => (p.id === from.id ? to : p));
      continue;
    }
    const drop = current
      .filter((p) => canDrop(p.slot) && p.source !== 'own')
      .sort((a, b) => b.price - a.price)[0];
    if (drop) {
      current = current.filter((p) => p.id !== drop.id);
      continue;
    }
    break;
  }
  // 3. Budget nutzen (Davin 21.12.): liegt das Outfit klar unter dem Budget, teurere passende Teile aus demselben
  //    Bereich einwechseln – nie über das Budget, nie über die Grenze pro Teil
  const floor = budgetFloor(max);
  for (let round = 0; floor && round < 16; round++) {
    const total = outfitTotal(current);
    if (total >= floor) break;
    let best: { from: Product; to: Product; score: number } | null = null;
    for (const item of current) {
      // reicht Kleidung für das Budget, wird eine Uhr nie teurer getauscht, nur um es zu füllen (Davin 22.12.)
      if (item.source === 'own' || (item.type === 'watch' && max <= CLOTHES_MAX)) continue;
      const pool = (pools[item.slot] ?? []).filter(
        (p) =>
          p.price > item.price &&
          total - item.price + p.price <= max &&
          (!itemCap || p.price <= itemCap) &&
          !current.some((c) => c.id === p.id),
      );
      if (!pool.length) continue;
      // am liebsten das passendste Teil, das die Untergrenze schon erreicht – sonst das teuerste erlaubte
      const enough = pool.find((p) => total - item.price + p.price >= floor);
      const choice = enough ?? pool.reduce((a, b) => (b.price > a.price ? b : a));
      const rank = (pools[item.slot] ?? []).indexOf(choice);
      const gain = choice.price - item.price;
      const score = enough ? 1e9 - rank * 1000 - gain / 1000 : gain;
      if (!best || score > best.score) best = { from: item, to: choice, score };
    }
    if (!best) break;
    const { from, to } = best;
    current = current.map((p) => (p.id === from.id ? to : p));
  }
  const total = outfitTotal(current);
  return {
    items: current,
    budget: {
      max,
      total: Math.round(total * 100) / 100,
      ok: total <= max + 0.001,
      ...(total < max * BUDGET_LOWEST ? { low: true } : {}),
    },
  };
}

/** Euro-Betrag ohne „,00“ (wie auf der Startseite), z. B. „150 €“ */
export function euroText(v: number, locale: 'de' | 'en'): string {
  try {
    return new Intl.NumberFormat(locale === 'de' ? 'de-DE' : 'en-GB', {
      style: 'currency',
      currency: 'EUR',
      maximumFractionDigits: v >= 1000 ? 0 : 2,
    })
      .format(v)
      .replace(/[.,]00(?!\d)/, '');
  } catch {
    return `${v} €`;
  }
}
