/**
 * Budget-Regeln. Die €-Grenzen aus Formular oder Chat sind HART:
 *  - "Budget pro Teil": kein einzelnes Teil darf teurer sein.
 *  - "Budget fürs ganze Outfit": die Summe aller gekauften Teile darf nicht drüber liegen.
 * Eigene Teile aus dem Schrank kosten nichts und zählen nicht mit.
 */
import type { BudgetCheck, OutfitRequest, Product, Slot } from '@/services/types';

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
 * Bis hierhin ist das Budget ein Ziel (Davin 21.12.), darüber nur noch eine Obergrenze (Davin 22.12., bis 500.000 €):
 * die Teile bleiben in der Luxus-Klasse, aber nichts wird teurer gemacht, nur um das Budget auszuschöpfen.
 */
export const TARGET_BUDGET_MAX = 10_000;
export const isCeilingOnly = (max: number | null | undefined): boolean => !!max && max > TARGET_BUDGET_MAX;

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
export function slotCap(slot: Slot, slots: Slot[], req: Pick<OutfitRequest, 'maxBudget' | 'maxItemPrice'>): number | null {
  const caps: number[] = [];
  if (req.maxItemPrice && req.maxItemPrice > 0) caps.push(req.maxItemPrice);
  if (req.maxBudget && req.maxBudget > 0) {
    const shares = (slots.length ? slots : [slot]).reduce((sum, s) => sum + SLOT_SHARE[s], 0);
    const share = SLOT_SHARE[slot] / (shares || 1);
    caps.push(req.maxBudget * Math.min(0.9, share * 1.5));
  }
  return caps.length ? Math.floor(Math.min(...caps)) : null;
}

/**
 * Das Budget wird genutzt (Davin 21.12.: „orientiere dich wirklich am Budget“): bei 450 € soll das Outfit etwa
 * 350–450 € kosten, bei 3.000 € etwa 2.400–3.000 €. Spielraum nach unten: 100 €, bei großen Budgets 20 %.
 * Ohne Budget („Kein Limit“) gibt es keine Untergrenze. Über 10.000 € wächst sie nicht weiter (s. TARGET_BUDGET_MAX).
 */
export function budgetFloor(max: number | null | undefined): number | null {
  if (!max || max <= 0) return null;
  const target = Math.min(max, TARGET_BUDGET_MAX);
  return Math.max(0, Math.round(target - Math.max(100, target * 0.2)));
}

/** Mindestpreis für ein Teil: sein Anteil an der Untergrenze, mit viel Spielraum (die Summe prüft fitToBudget) */
export function slotFloor(slot: Slot, slots: Slot[], req: Pick<OutfitRequest, 'maxBudget'>): number | null {
  const floor = budgetFloor(req.maxBudget);
  if (!floor) return null;
  const shares = (slots.length ? slots : [slot]).reduce((sum, s) => sum + SLOT_SHARE[s], 0);
  const min = Math.floor(floor * (SLOT_SHARE[slot] / (shares || 1)) * 0.5);
  return min >= 30 ? min : null;
}

/** Faire Aufteilung des Gesamtbudgets ohne Spielraum (für Hinweise an die KI). */
export function budgetSplit(slots: Slot[], maxBudget: number): Partial<Record<Slot, number>> {
  const shares = slots.reduce((sum, s) => sum + SLOT_SHARE[s], 0) || 1;
  const out: Partial<Record<Slot, number>> = {};
  slots.forEach((s) => (out[s] = Math.floor((maxBudget * SLOT_SHARE[s]) / shares)));
  return out;
}

export interface FitResult {
  items: Product[];
  budget?: BudgetCheck;
}

/**
 * Bringt ein Outfit unter das Gesamtbudget: tauscht teure Teile gegen
 * günstigere Treffer aus demselben Bereich (`pools`) und lässt notfalls
 * Mütze/Accessoire weg. Kommt es trotzdem nicht hin, steht das in `budget.ok`.
 */
export function fitToBudget(
  items: Product[],
  pools: Partial<Record<Slot, Product[]>>,
  req: Pick<OutfitRequest, 'maxBudget' | 'maxItemPrice'>,
): FitResult {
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
      return OPTIONAL_SLOTS.includes(item.slot) ? [] : [item];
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
      .filter((p) => OPTIONAL_SLOTS.includes(p.slot) && p.source !== 'own')
      .sort((a, b) => b.price - a.price)[0];
    if (drop) {
      current = current.filter((p) => p.id !== drop.id);
      continue;
    }
    break;
  }
  // 3. Budget nutzen (Davin 21.12.): liegt das Outfit klar unter dem Budget, teurere passende Teile aus demselben
  //    Bereich einwechseln – nie über das Budget, nie über die Grenze pro Teil
  //    (über 10.000 € nicht: dort ist das Budget nur eine Obergrenze)
  const floor = isCeilingOnly(max) ? null : budgetFloor(max);
  for (let round = 0; floor && round < 16; round++) {
    const total = outfitTotal(current);
    if (total >= floor) break;
    let best: { from: Product; to: Product; score: number } | null = null;
    for (const item of current) {
      // eine Uhr wird nie teurer getauscht, nur um das Budget zu füllen (Davin 22.12.)
      if (item.source === 'own' || item.type === 'watch') continue;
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
    },
  };
}

/**
 * Hält mindestens ein Outfit das Gesamtbudget ein, fliegen die anderen raus
 * (das Budget ist eine harte Grenze). Hält keins es ein, bleiben alle –
 * dann zeigt die App klar „Für X € gibt es kein ganzes Outfit“.
 */
export function keepWithinBudget<T extends { budget?: BudgetCheck }>(outfits: T[]): T[] {
  const ok = outfits.filter((o) => !o.budget || o.budget.ok);
  return ok.length ? ok : outfits;
}

export interface BudgetMiss {
  /** eingestelltes Budget */
  max: number;
  /** günstigstes ganzes Outfit, das gefunden wurde (null = gar keins) */
  cheapest: number | null;
  /** Vorschlag zum Neu-Suchen: auf 50 € aufgerundet */
  suggest: number | null;
}

/** Nichts passt ins Gesamtbudget? Dann sagen wir das deutlich. */
export function budgetMiss(
  outfits: { budget?: BudgetCheck; items: Product[] }[],
  maxBudget: number | null | undefined,
): BudgetMiss | null {
  if (!maxBudget || maxBudget <= 0) return null;
  if (outfits.some((o) => (o.budget ? o.budget.ok : outfitTotal(o.items) <= maxBudget))) return null;
  const totals = outfits.map((o) => o.budget?.total ?? outfitTotal(o.items));
  const cheapest = totals.length ? Math.min(...totals) : null;
  return {
    max: maxBudget,
    cheapest,
    suggest: cheapest ? Math.ceil(cheapest) : null,
  };
}

/** Davin 21.12.: höchstens so viel mehr Budget, und nur nach seinem „Ja“ */
export const BUDGET_RAISE = 0.1;

/** neues Budget nach „Ja, um bis zu 10 % erhöhen“ (auf ganze Euro abgerundet, damit es nie mehr als 10 % sind) */
export function raisedBudget(max: number): number {
  return Math.floor(max * (1 + BUDGET_RAISE));
}

/** Outfits über dem Budget, die mit +10 % passen würden (günstigste zuerst) */
export function withinRaised<T extends { budget?: BudgetCheck; items: Product[] }>(outfits: T[], max: number): T[] {
  const limit = raisedBudget(max);
  return outfits
    .map((o) => ({ o, total: o.budget?.total ?? outfitTotal(o.items) }))
    .filter((x) => x.total <= limit)
    .sort((a, b) => a.total - b.total)
    .map((x) => x.o);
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
