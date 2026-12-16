/**
 * Macht aus Outfit-Plänen echte Outfits: sucht für jedes Teil passende
 * Produkte bei der Produkt-Quelle und hält dabei STRENG ein:
 *  - Damen bleibt Damen, Herren bleibt Herren
 *  - Höchstpreis pro Teil und Budget fürs ganze Outfit
 *  - eigene Teile aus dem Schrank sind in jedem Outfit dabei
 */
import { GARMENTS } from '@/data/garments';
import { describeOutfit, newId, sortItems } from '@/services/ai/engine';
import { fitsAudience } from '@/services/ai/intent';
import type { OutfitPlan, PlanPiece } from '@/services/ai/plan';
import type { GarmentType, Locale, Outfit, OutfitRequest, Product, Slot } from '@/services/types';

import { fitToBudget, hardItemCap, keepWithinBudget, slotCap } from './budget';
import { ProductSourceError, type ProductProvider } from './types';

const REQUIRED: Slot[] = ['top', 'bottom', 'shoes'];
// Channel3 berechnet pro Suche, nicht pro Treffer → immer die volle Trefferzahl holen
const OPTIONS_PER_SLOT = 30;
// Schuhe: mehrere Schuh-Arten zur Auswahl (z. B. Sneaker, Stiefel, Loafer)
const SHOE_TYPES: GarmentType[] = ['sneakers', 'boots', 'loafers', 'heels'];
const EXTRA_SHOE_SEARCHES = 2;
const SHOE_OPTIONS = 90;

export interface FulfillContext {
  request: OutfitRequest;
  provider: ProductProvider;
  ownItems?: Product[];
  locale: Locale;
  generatedBy: 'claude' | 'gemini' | 'demo';
  /** Beschreibung aus dem Plan übernehmen (Claude) oder neu bauen (Demo) */
  usePlanText?: boolean;
}

/** Plan aufräumen: ein Teil pro Bereich, eigene Teile erzwingen, Preise begrenzen. */
export function normalizePieces(plan: OutfitPlan, ctx: FulfillContext): PlanPiece[] {
  const own = ctx.ownItems ?? [];
  const ownSlots = new Set(own.map((p) => p.slot));
  const bySlot = new Map<Slot, PlanPiece>();
  plan.pieces.forEach((piece) => {
    if (!piece || !GARMENTS[piece.type]) return;
    const slot = GARMENTS[piece.type].slot; // Bereich immer aus der Art ableiten
    if (ownSlots.has(slot) || bySlot.has(slot)) return;
    if (!GARMENTS[piece.type].audiences.includes(ctx.request.gender)) return; // z. B. Pumps im Herren-Outfit
    bySlot.set(slot, { ...piece, slot, ownItemId: null });
  });
  const buySlots = [...bySlot.keys()];
  const hard = hardItemCap(ctx.request);
  const pieces = [...bySlot.values()].map((piece) => {
    const caps = [piece.maxPrice, slotCap(piece.slot, buySlots, ctx.request), hard].filter(
      (v): v is number => typeof v === 'number' && v > 0,
    );
    return {
      ...piece,
      maxPrice: caps.length ? Math.floor(Math.min(...caps)) : null,
    };
  });
  own.forEach((p) =>
    pieces.push({
      slot: p.slot,
      type: p.type,
      query: '',
      maxPrice: null,
      ownItemId: p.id,
    }),
  );
  return pieces;
}

// Mehrere Suchen gleichzeitig: sobald eine fertig ist, startet die nächste (nicht auf die langsamste warten)
const PARALLEL_SEARCHES = 6;
async function runPooled(tasks: (() => Promise<void>)[], size: number): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < tasks.length) await tasks[next++]();
  };
  await Promise.all(Array.from({ length: Math.min(size, tasks.length) }, worker));
}

export async function fulfillPlans(plans: OutfitPlan[], ctx: FulfillContext): Promise<Outfit[]> {
  const { request, provider, locale } = ctx;
  const ownById = new Map((ctx.ownItems ?? []).map((p) => [p.id, p]));
  const normalized = plans.map((plan) => ({
    plan,
    pieces: normalizePieces(plan, ctx),
  }));

  // gleiche Suchen nur einmal ausführen (spart Guthaben)
  const searchKey = (p: PlanPiece) => `${request.gender}|${p.slot}|${p.type}|${p.query}|${p.maxPrice ?? ''}`;
  const unique = new Map<string, PlanPiece>();
  normalized.forEach(({ pieces }) => pieces.filter((p) => !p.ownItemId).forEach((p) => unique.set(searchKey(p), p)));

  const results = new Map<string, Product[]>();
  const search = async (piece: PlanPiece, text: string) => {
    try {
      const found = await provider.search({
        gender: request.gender,
        slot: piece.slot,
        type: piece.type,
        text,
        maxPrice: piece.maxPrice,
        tier: request.budget,
        styles: request.styles,
        limit: 30,
      });
      return found
        .map((p) => ({ ...p, slot: piece.slot, type: piece.type }))
        .filter((p) => fitsAudience(p, request.gender) && (!piece.maxPrice || p.price <= piece.maxPrice));
    } catch (error) {
      // Schlüssel falsch / Guthaben leer → ganz abbrechen, sonst nur dieses Teil leer lassen
      if (error instanceof ProductSourceError && (error.reason === 'auth' || error.reason === 'credits')) throw error;
      console.warn('[fulfill] search failed', piece.query, error);
      return [];
    }
  };

  const mainSearches = [...unique.entries()].map(([key, piece]) => async () => {
    let found = await search(piece, piece.query);
    if (!found.length && REQUIRED.includes(piece.slot)) {
      // zweiter Versuch mit einfacherem Suchtext
      const simple = `${request.gender === 'men' ? 'Herren' : 'Damen'} ${GARMENTS[piece.type].name.de.split(' / ')[0]}`;
      found = await search(piece, simple);
    }
    results.set(key, found);
  });

  // Schuhe: alle Outfits hätten sonst dieselbe eine Schuh-Suche zur Auswahl → 2 weitere Schuh-Arten dazusuchen
  // (läuft gleichzeitig mit den anderen Suchen)
  const shoePieces = [...unique.values()].filter((p) => p.slot === 'shoes');
  const extraShoes: Product[] = [];
  const searched = new Set(shoePieces.map((p) => p.type));
  const caps = shoePieces.map((p) => p.maxPrice).filter((v): v is number => typeof v === 'number' && v > 0);
  const extraTypes = shoePieces.length
    ? SHOE_TYPES.filter((ty) => !searched.has(ty) && GARMENTS[ty].audiences.includes(request.gender)).slice(
        0,
        EXTRA_SHOE_SEARCHES,
      )
    : [];
  const extraFound: Product[][] = extraTypes.map(() => []);
  const extraSearches = extraTypes.map((type, i) => async () => {
    extraFound[i] = await search(
      { slot: 'shoes', type, query: '', maxPrice: caps.length ? Math.max(...caps) : null, ownItemId: null },
      `${request.gender === 'men' ? 'Herren' : 'Damen'} ${GARMENTS[type].name.de.split(' / ')[0]}`,
    );
  });
  await runPooled([...mainSearches, ...extraSearches], PARALLEL_SEARCHES);
  extraShoes.push(...extraFound.flat());

  // Hat die Person selbst gewählt, welche Teile sie braucht, sind nur diese Pflicht.
  const required = REQUIRED.filter((s) => !request.slots?.length || request.slots.includes(s));
  const slotPool = (slot: Slot) =>
    [...unique.entries()].filter(([, p]) => p.slot === slot).flatMap(([key]) => results.get(key) ?? []);
  const usedIds = new Set<string>();
  const usedTitles = new Set<string>();
  const outfits: Outfit[] = [];
  for (const { plan, pieces } of normalized) {
    const items: Product[] = [];
    const options: Partial<Record<Slot, Product[]>> = {};
    let missingRequired = false;
    for (const piece of pieces) {
      if (piece.ownItemId) {
        const own = ownById.get(piece.ownItemId);
        if (own) items.push(own);
        continue;
      }
      let found = (results.get(searchKey(piece)) ?? []).filter((p) => !items.some((i) => i.id === p.id));
      // Suche leer (z. B. kurz überlastet)? Dann Treffer anderer Suchen für denselben Bereich nehmen – kostet nichts extra
      if (!found.length) found = slotPool(piece.slot).filter((p) => !items.some((i) => i.id === p.id));
      const pick = found.find((p) => !usedIds.has(p.id)) ?? found[0];
      if (!pick) {
        if (required.includes(piece.slot)) missingRequired = true;
        continue;
      }
      items.push(pick);
      if (piece.slot === 'shoes') {
        // eigene Suche zuerst, dann die Schuhe der anderen Suchen (ohne doppelte)
        const all = [...found, ...slotPool('shoes'), ...extraShoes];
        options.shoes = all.filter((p, i) => p.id !== pick.id && all.findIndex((q) => q.id === p.id) === i);
      } else {
        options[piece.slot] = found.filter((p) => p.id !== pick.id).slice(0, OPTIONS_PER_SLOT);
      }
    }
    if (missingRequired) continue;

    const pools: Partial<Record<Slot, Product[]>> = {};
    (Object.keys(options) as Slot[]).forEach((slot) => {
      const chosen = items.find((p) => p.slot === slot);
      pools[slot] = [...(chosen ? [chosen] : []), ...(options[slot] ?? [])];
    });
    const fitted = fitToBudget(items, pools, request);
    const finalItems = sortItems(fitted.items);
    const slots = new Set(finalItems.map((p) => p.slot));
    if (!required.every((s) => slots.has(s))) continue;
    finalItems.forEach((p) => usedIds.add(p.id));
    // Alternativen ohne die gewählten Teile
    (Object.keys(pools) as Slot[]).forEach((slot) => {
      options[slot] = (pools[slot] ?? [])
        .filter((p) => !finalItems.some((i) => i.id === p.id))
        .slice(0, slot === 'shoes' ? SHOE_OPTIONS : OPTIONS_PER_SLOT);
    });

    const fallback = describeOutfit(finalItems, request, locale);
    let title = ctx.usePlanText ? plan.title?.trim() || fallback.title : fallback.title;
    // gleicher Stil zweimal? Dann das Schuhmodell dazuschreiben, z. B. "Old Money Look · Loafer"
    const shoes = finalItems.find((p) => p.slot === 'shoes');
    if (usedTitles.has(title) && shoes) title = `${title} · ${GARMENTS[shoes.type].name[locale].split(' / ')[0]}`;
    usedTitles.add(title);
    outfits.push({
      id: newId('outfit'),
      title,
      description: ctx.usePlanText && plan.description?.trim() ? plan.description.trim() : fallback.description,
      items: finalItems,
      createdAt: Date.now(),
      request,
      generatedBy: ctx.generatedBy,
      options,
      budget: fitted.budget,
    });
  }
  return keepWithinBudget(outfits).slice(0, 3);
}
