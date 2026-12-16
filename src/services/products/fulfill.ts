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
// Schuh-Suchen liefern manchmal Zubehör (z. B. Wildleder-Handschuhe) – das sind keine Schuhe
const NOT_SHOES =
  /handschuh|glove|socke|\bsocks?\b|schnürsenkel|shoelace|einlegesohle|insole|schuhcreme|schuhpflege|shoe ?care|schuhspanner|shoe ?tree|schuhanzieher|shoe ?horn|t-?shirt|\bshirt|hemd|\bhose\b|trousers|\bjacke|jacket|mütze|tasche|\bbag\b/i;
// Channel3 berechnet pro Suche, nicht pro Treffer → immer die volle Trefferzahl holen
const OPTIONS_PER_SLOT = 30;
// Schuhe: mehrere Schuh-Arten zur Auswahl (z. B. Sneaker, Stiefel, Loafer)
// Zusätzliche Schuh-Suchen (verschiedene Arten und Modelle), damit beim Tauschen viele verschiedene Schuhe ins Budget passen
const SHOE_SEARCHES: Record<'men' | 'women', [GarmentType, string][]> = {
  men: [
    ['sneakers', 'Sneaker'],
    ['boots', 'Chelsea Boots'],
    ['loafers', 'Loafer'],
    ['sneakers', 'Retro Sneaker Wildleder'],
    ['boots', 'Schnürstiefel'],
  ],
  women: [
    ['sneakers', 'Sneaker'],
    ['boots', 'Stiefeletten'],
    ['loafers', 'Loafer'],
    ['heels', 'Pumps'],
    ['sneakers', 'Plateau Sneaker'],
  ],
};
const EXTRA_SHOE_SEARCHES = 4;
const SHOE_OPTIONS = 150;

/** Fehlgeschlagene Suchen der letzten Anfrage (nur zur Fehlersuche, kommt in die Server-Antwort) */
export const searchDiag: { errors: string[] } = { errors: [] };

export interface FulfillContext {
  request: OutfitRequest;
  provider: ProductProvider;
  ownItems?: Product[];
  locale: Locale;
  generatedBy: 'claude' | 'gemini' | 'demo';
  /** Beschreibung aus dem Plan übernehmen (Claude) oder neu bauen (Demo) */
  usePlanText?: boolean;
  /** false = keine weiteren Schuh-Suchen für die Tausch-Auswahl (spart Suchen, z. B. Outfit des Tages) */
  extraShoes?: boolean;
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
const PARALLEL_SEARCHES = 4;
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
        .filter((p) => fitsAudience(p, request.gender) && (!piece.maxPrice || p.price <= piece.maxPrice))
        .filter((p) => piece.slot !== 'shoes' || !NOT_SHOES.test(`${p.name.de} ${p.name.en}`));
    } catch (error) {
      // Schlüssel falsch / Guthaben leer → ganz abbrechen, sonst nur dieses Teil leer lassen
      if (error instanceof ProductSourceError && (error.reason === 'auth' || error.reason === 'credits')) throw error;
      console.warn('[fulfill] search failed', piece.query, error);
      searchDiag.errors.push(`${text}: ${error instanceof Error ? error.message : String(error)}`);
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

  // Schuhe: alle Outfits hätten sonst nur ihre eine Schuh-Suche zur Auswahl → 4 weitere Schuh-Suchen dazu
  // (verschiedene Arten/Modelle, läuft gleichzeitig mit den anderen Suchen)
  const shoePieces = [...unique.values()].filter((p) => p.slot === 'shoes');
  const extraShoes: Product[] = [];
  const caps = shoePieces.map((p) => p.maxPrice).filter((v): v is number => typeof v === 'number' && v > 0);
  const prefix = request.gender === 'men' ? 'Herren' : 'Damen';
  const planned = new Set(shoePieces.map((p) => p.query.trim().toLowerCase()));
  const extraTypes =
    shoePieces.length && ctx.extraShoes !== false
      ? SHOE_SEARCHES[request.gender]
          .filter(([, text]) => !planned.has(`${prefix} ${text}`.toLowerCase()))
          .slice(0, EXTRA_SHOE_SEARCHES)
      : [];
  const extraFound: Product[][] = extraTypes.map(() => []);
  const extraSearches = extraTypes.map(([type, text], i) => async () => {
    extraFound[i] = await search(
      { slot: 'shoes', type, query: '', maxPrice: caps.length ? Math.max(...caps) : null, ownItemId: null },
      `${prefix} ${text}`,
    );
  });
  await runPooled([...mainSearches, ...extraSearches], PARALLEL_SEARCHES);
  extraShoes.push(...extraFound.flat());

  // Foto-Prüfung: für jede Suche so viele Treffer prüfen, wie Outfits sie brauchen (+1 Reserve).
  // Geprüfte Teile mit passendem Foto kommen nach vorne (mit genau diesem Foto), Teile ohne passendes Foto fliegen raus.
  const okIds = new Set<string>();
  const chosenPhoto = new Map<string, string | null>();
  let checked = false;
  if (provider.pickPhotos) {
    const verdict = new Map<string, string | null>();
    const needed = new Map<string, number>();
    normalized.forEach(({ pieces }) =>
      pieces.filter((p) => !p.ownItemId).forEach((p) => needed.set(searchKey(p), (needed.get(searchKey(p)) ?? 0) + 1)),
    );
    const okCount = (key: string) => (results.get(key) ?? []).filter((p) => typeof verdict.get(p.id) === 'string').length;
    const round = async (extra: number) => {
      const todo: Product[] = [];
      needed.forEach((n, key) => {
        if (okCount(key) >= n) return;
        (results.get(key) ?? [])
          .filter((p) => !verdict.has(p.id) && !todo.some((t) => t.id === p.id))
          // Schuhe: mehr prüfen, viele Shops zeigen nur einen Schuh (wir brauchen ein Paar-Foto)
          .slice(0, n - okCount(key) + extra + (unique.get(key)?.slot === 'shoes' ? 3 : 0))
          .forEach((p) => todo.push(p));
      });
      if (!todo.length) return;
      const found = await provider.pickPhotos!(todo);
      found?.forEach((url, id) => verdict.set(id, url));
    };
    await round(1);
    await round(2);
    // Jedes Outfit braucht Schuhe (Regel 6i): fehlen noch Schuhe mit Paar-Foto, weitere Schuhe prüfen
    const shoeKeys = [...needed.keys()].filter((k) => unique.get(k)?.slot === 'shoes' && okCount(k) < needed.get(k)!);
    if (shoeKeys.length) {
      const all = [...shoeKeys.flatMap((k) => results.get(k) ?? []), ...extraShoes];
      const pool = all.filter((p, i) => !verdict.has(p.id) && all.findIndex((q) => q.id === p.id) === i).slice(0, 16);
      const found = pool.length ? await provider.pickPhotos(pool) : null;
      found?.forEach((url, id) => verdict.set(id, url));
      const okShoes = pool.filter((p) => typeof verdict.get(p.id) === 'string');
      shoeKeys.forEach((k) => {
        const list = results.get(k) ?? [];
        results.set(k, [...list, ...okShoes.filter((p) => !list.some((q) => q.id === p.id))]);
      });
    }
    verdict.forEach((url, id) => url && okIds.add(id));
    // Hat die Prüfung gar nichts durchgelassen (z. B. Fotos nicht ladbar), lieber ungeprüft zeigen als gar nichts
    checked = okIds.size > 0;
    verdict.forEach((url, id) => chosenPhoto.set(id, url));
  }
  // Ausgelegt zeigt nie ein Model: erlaubt sind nur Teile, deren Foto die Prüfung durchgelassen hat,
  // oder – ungeprüft – deren Shop-Foto vom Shop als flach ausgelegt / reines Produktfoto markiert ist.
  // Schuhe im Outfit: NUR mit geprüftem Paar-Foto (beide Schuhe) – Davins Wahl, 16.12.
  // In der Tausch-Liste dürfen ungeprüfte Schuhe stehen; sie werden beim Tauschen geprüft.
  const strictShoes = provider.id === 'channel3';
  if (provider.id === 'channel3') {
    const allowed = (p: Product, swapList = false) =>
      okIds.has(p.id) || ((swapList || p.slot !== 'shoes') && !chosenPhoto.has(p.id) && !!p.flatShot);
    const clean = (list: Product[], swapList = false) => {
      const ok = list
        .filter((p) => okIds.has(p.id))
        .map((p) => ({ ...p, imageUrl: chosenPhoto.get(p.id) as string, photoOk: true }));
      return [...ok, ...list.filter((p) => !okIds.has(p.id) && allowed(p, swapList))];
    };
    // ungeprüfte Schuhe der Schuh-Suchen kommen in die Tausch-Liste
    const swapShoes = [...unique.entries()]
      .filter(([, p]) => p.slot === 'shoes')
      .flatMap(([key]) => clean(results.get(key) ?? [], true).filter((p) => !okIds.has(p.id)));
    results.forEach((list, key) => results.set(key, clean(list)));
    extraShoes.splice(0, extraShoes.length, ...clean([...extraShoes, ...swapShoes], true));
    // Pflicht-Teil ohne erlaubtes Foto? Einmal mit einfachem Suchtext nachsuchen (nur flache Fotos)
    await runPooled(
      [...unique.entries()]
        // (Schuhe nicht: ein neuer Treffer hätte kein geprüftes Paar-Foto)
        .filter(([key, piece]) => REQUIRED.includes(piece.slot) && piece.slot !== 'shoes' && !(results.get(key) ?? []).length)
        .map(([key, piece]) => async () => {
          const simple = `${request.gender === 'men' ? 'Herren' : 'Damen'} ${GARMENTS[piece.type].name.de.split(' / ')[0]}`;
          if (simple === piece.query) return;
          results.set(key, clean(await search(piece, simple)));
        }),
      PARALLEL_SEARCHES,
    );
  }

  // Hat die Person selbst gewählt, welche Teile sie braucht, sind nur diese Pflicht.
  // Ohne geprüftes Paar-Foto bleibt das Outfit lieber ohne Schuhe (Schuhe dann über „Tauschen“), statt ganz zu fehlen.
  const required = REQUIRED.filter(
    (s) => (!request.slots?.length || request.slots.includes(s)) && !(strictShoes && s === 'shoes'),
  );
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
        // keine Schuhe mit Paar-Foto: trotzdem die Schuh-Auswahl zum Tauschen anbieten
        if (piece.slot === 'shoes' && strictShoes) options.shoes = [...extraShoes];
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

    const allOptions = { ...options };
    const pools: Partial<Record<Slot, Product[]>> = {};
    (Object.keys(options) as Slot[]).forEach((slot) => {
      const chosen = items.find((p) => p.slot === slot);
      // beim Budget-Anpassen nur Teile mit geprüftem Foto einwechseln
      const swaps = (options[slot] ?? []).filter((p) => (!checked && !(strictShoes && slot === 'shoes')) || okIds.has(p.id));
      pools[slot] = [...(chosen ? [chosen] : []), ...swaps];
    });
    const fitted = fitToBudget(items, pools, request);
    const finalItems = sortItems(fitted.items);
    const slots = new Set(finalItems.map((p) => p.slot));
    if (!required.every((s) => slots.has(s))) continue;
    finalItems.forEach((p) => usedIds.add(p.id));
    // Alternativen ohne die gewählten Teile (Teile mit geprüftem Foto zuerst)
    (Object.keys(pools) as Slot[]).forEach((slot) => {
      const all = [...(pools[slot] ?? []), ...(allOptions[slot] ?? [])];
      options[slot] = all
        .filter((p, i) => !finalItems.some((f) => f.id === p.id) && all.findIndex((q) => q.id === p.id) === i)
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
