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
    suggest: cheapest ? Math.ceil(cheapest / 50) * 50 : null,
  };
}
