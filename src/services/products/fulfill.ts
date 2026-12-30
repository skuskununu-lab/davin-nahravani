/**
 * Macht aus Outfit-Plänen echte Outfits: sucht für jedes Teil passende
 * Produkte bei der Produkt-Quelle und hält dabei STRENG ein:
 *  - Damen bleibt Damen, Herren bleibt Herren
 *  - Höchstpreis pro Teil und Budget fürs ganze Outfit
 *  - eigene Teile aus dem Schrank sind in jedem Outfit dabei
 */
import { GARMENTS } from '@/data/garments';
import { describeOutfit, needsJacket, newId, sortItems, winterText, wrongOuter } from '@/services/ai/engine';
import { fitsAudience } from '@/services/ai/intent';
import type { OutfitPlan, PlanPiece } from '@/services/ai/plan';
import { closest, meets, wishText, type Wish } from '@/services/ai/wishes';
import { closedSlots, isExcluded } from '@/services/exclude';
import type { Trace } from '@/services/timing';
import type { GarmentType, Locale, Outfit, OutfitRequest, Product, Slot, TasteProfile } from '@/services/types';

import {
  believablePrice,
  bigPiece,
  budgetFloor,
  classFloor,
  CLOTHES_MAX,
  fitToBudget,
  hardItemCap,
  isFine,
  OPTIONAL_SLOTS,
  outfitTotal,
  slotAim,
  slotCap,
  slotFloor,
  WISH_SHARE,
  WISH_TIGHT,
} from './budget';
import { completeLook, REQUIRED, wrongKind } from './pieceKind';
import { boughtIn, otherPieces, samePiece } from './samePiece';
import { plainText, shorterText, shopText } from './shopText';
import { inSize } from './sizes';
import { bestCombo, byStyle, fitsWith, formalityGap, lookGrade, pieceScore, styleBreaks, type ComboSlot, type Planned } from './styleScore';
import { mixBrands } from './variety';
import { watchCap, watchFloor } from './watches';
import {
  isAngledFallback,
  searchMax,
  searchMin,
  ProductSourceError,
  TURNED,
  turnOf,
  withoutMark,
  type ProductProvider,
  type ProductQuery,
} from './types';
import { sparingSearches } from './early';
import { breaksFabric, byFabric, byPlannedColor, colorIdsOf, colorsInText, hitsNoGoColor, showsColor } from './userRules';

// Channel3 berechnet pro Suche, nicht pro Treffer → immer die volle Trefferzahl holen
const OPTIONS_PER_SLOT = 30;
// Schuhe: mehrere Schuh-Arten zur Auswahl (z. B. Sneaker, Stiefel, Loafer)
// Zusätzliche Schuh-Suchen (verschiedene Arten und Modelle), damit beim Tauschen viele verschiedene Schuhe ins Budget passen
const SHOE_SEARCHES: Record<'men' | 'women', [GarmentType, string][]> = {
  men: [
    ['sneakers', 'sneakers'],
    ['boots', 'Chelsea boots'],
    ['loafers', 'loafers'],
    ['sneakers', 'retro suede sneakers'],
    ['boots', 'lace-up boots'],
  ],
  women: [
    ['sneakers', 'sneakers'],
    ['boots', 'ankle boots'],
    ['loafers', 'loafers'],
    ['heels', 'pumps'],
    ['sneakers', 'platform sneakers'],
  ],
};
// Davin 21.12. abends: weniger Suchen → 2 zusätzliche Schuh-Suchen, und die nur, wenn die Schuhe des Plans nicht reichen
const EXTRA_SHOE_SEARCHES = 2;
const SHOE_OPTIONS = 150;
/** Abzug für ein Teil, das es in dieser Art und Farbe schon in einem anderen Outfit gibt: weniger als eine falsche Farbe */
const SAME_AGAIN = 0.8;
/** Abzug für ein Teil, das in dieser Art und Farbe schon im Schrank hängt: so viel wie eine falsche Farbe */
const ALREADY_OWNED = 1.5;
const sameLook = (a: Product, b: Product) => a.type === b.type && colorIdsOf(a)[0] === colorIdsOf(b)[0];
/** schlechtere Outfits (s. lookGrade) werden nicht gezeigt: im Schnitt ist jedes Teil anders als geplant, und mehr als das */
const MIN_GRADE = -2.5;
/**
 * Schuhe zuerst prüfen (Davin 21.12. abends, S1): 16 Schuhe aus den Schuh-Suchen des Plans, gebraucht werden 3 Paare.
 * Seit 23.12. 16 statt 8: die neue Foto-KI ist günstiger, lehnt aber mehr schräge Paare ab (Davins Ja 23.12.).
 */
const FIRST_SHOES = 16;
/** so viele Paare je Marke zuerst, dann erst weitere derselben Marke */
const SHOES_PER_BRAND = 2;
/** fehlen danach noch Paare: automatisch weitere Runden mit je so vielen Schuhen (nie ein schlechtes Paar nehmen) */
const SHOE_MORE_ROUNDS = 4;
const SHOE_ROUND = 8;
/** nach so vielen weiteren Runden ohne ein einziges gutes Paar kommen andere Schuharten zuerst dran */
const STUCK_AFTER = 2;
/** Kleidung: so viele Teile gehen zusammen in ein Prüf-Paket (wie PHOTO_BATCH in remote.ts) */
const CLOTHES_PACK = 3;
/** Oberteil oder Hose ohne geprüftes Foto: so viele weitere Runden mit den schon gefundenen Teilen, bevor neu gesucht wird */
const CLOTHES_MORE_ROUNDS = 3;
/**
 * fehlt am Ende ein Outfit: so viele weitere Runden, je Bereich nur, bis so viele freie geprüfte Teile da sind. Je Runde
 * zwei Teile auf einmal: zwei Runden finden so mehr Outfits als vorher drei mit einem Teil und sind schneller fertig (25.12.)
 */
const MISSING_ROUNDS = 2;
const ENOUGH_FREE = 3;
/** etwa so viele der ungeprüften Teile haben ein gutes Foto: reicht es damit nicht für alle Outfits, wird gleich nachgesucht */
const GOOD_PHOTOS = 0.5;
/** ausverkaufte Teile: so oft rückt höchstens das nächste nach (jede Runde ist eine kostenlose Lager-Abfrage) */
const STOCK_ROUNDS = 3;
/** Outfit des Tages: fehlen Schuhe, so viele auf einmal nachprüfen */
const DAILY_SHOES = 8;

/** Schuh-Arten für die zusätzlichen Suchen: zum Anlass passend zuerst (Büro/Hochzeit → Loafer, Sport → Sneaker) */
export function shoeKinds(request: Pick<OutfitRequest, 'gender' | 'occasion'>): [GarmentType, string][] {
  const all = SHOE_SEARCHES[request.gender];
  const formal = ['office', 'wedding', 'interview'].includes(request.occasion ?? '');
  const first = formal ? all.filter(([t]) => t === 'loafers' || t === 'heels') : [];
  return [...first, ...all.filter((k) => !first.includes(k))];
}

/** Listen abwechselnd zusammenführen (1. aus jeder Liste, dann 2. …), ohne doppelte Teile */
function interleave(lists: Product[][]): Product[] {
  const out: Product[] = [];
  for (let i = 0; lists.some((l) => l[i]); i++)
    lists.forEach((l) => l[i] && !out.some((p) => p.id === l[i].id) && out.push(l[i]));
  return out;
}
/** Schuhe, zu denen der Shop ein Foto vom Paar hat, zuerst prüfen: ein einzelner Schuh besteht die Prüfung nie */
const pairsFirst = (list: Product[]): Product[] => [...list].sort((a, b) => Number(!!b.pairShot) - Number(!!a.pairShot));
/** nach so vielen ms Foto-Prüfung keine weitere Runde mehr anfangen (die laufende darf fertig werden) */
const PHOTO_BUDGET_MS = 20_000;

/** Stand der Foto-Prüfung, aus dem die Outfits gebaut werden */
interface PhotoEnv {
  okIds: Set<string>;
  chosenPhoto: Map<string, string | null>;
  /** Schuhe, die nur ein 3/4-Foto haben (Notlösung): kommen nach den Paaren von vorne */
  angledOnly: Set<string>;
  /** Drehung der Schuh-Fotos in Grad: je weiter von vorne, desto besser (Regel 6l) */
  turn: Map<string, number>;
  results: Map<string, Product[]>;
  extraShoes: Product[];
  checked: boolean;
}

function envFrom(verdict: Map<string, string | null>, results: Map<string, Product[]>, extraShoes: Product[]): PhotoEnv {
  const env: PhotoEnv = {
    okIds: new Set(),
    chosenPhoto: new Map(),
    angledOnly: new Set(),
    turn: new Map(),
    results,
    extraShoes,
    checked: true,
  };
  verdict.forEach((url, id) => {
    if (url) env.okIds.add(id);
    if (isAngledFallback(url)) env.angledOnly.add(id);
    if (url) env.turn.set(id, turnOf(url));
    env.chosenPhoto.set(id, url && withoutMark(url));
  });
  return env;
}

export interface FulfillProgress {
  stage: 'search' | 'photos' | 'looks';
  done: number;
  total: number;
}

export interface FulfillDiag {
  searches: number;
  searchesFailed: number;
  /** passende Treffer aller Suchen */
  found: number;
  /** Foto-Prüfungen gestartet / davon mit Antwort */
  photoAsked: number;
  photoAnswered: number;
  /** nur Outfits weit unter dem Budget gefunden: so viel hätte das teuerste gekostet */
  tooCheap?: number;
  /** Pflicht-Teile, für die kein lieferbares Teil mit geprüftem Foto da war */
  missing?: Slot[];
  /** am Budget gescheitert: fertige Outfits lagen darüber, oder ein Pflicht-Teil gibt es zu diesem Preis nicht */
  tooDear?: boolean;
  /** so viel hätte das günstigste davon gekostet */
  cheapest?: number;
  /** weniger Outfits als geplant, weil es zu wenige verschiedene Teile mit geprüftem Foto gab (nichts kommt doppelt) */
  fewPieces?: boolean;
  /** weniger Outfits als geplant, weil weitere über dem Budget lägen */
  fewBudget?: boolean;
}

export const emptyDiag = (): FulfillDiag => ({ searches: 0, searchesFailed: 0, found: 0, photoAsked: 0, photoAnswered: 0 });

/** warum kein Outfit herauskam (Davin 22.12., Phase 9: nie wieder pauschal „Foto-Prüfung nicht erreichbar“) */
export function emptyReason(d: FulfillDiag): 'search' | 'nothing' | 'photos' | 'few' | 'missing' | 'tooDear' | 'tooCheap' {
  if (d.tooCheap) return 'tooCheap';
  if (d.searches && d.searchesFailed === d.searches) return 'search';
  if (d.tooDear && !d.photoAsked) return 'tooDear';
  if (!d.found) return 'nothing';
  if (d.photoAsked && d.photoAnswered * 2 < d.photoAsked) return 'photos';
  if (d.tooDear) return 'tooDear';
  return d.missing?.length ? 'missing' : 'few';
}

export interface FulfillContext {
  request: OutfitRequest;
  provider: ProductProvider;
  ownItems?: Product[];
  /** Teile aus dem Schrank, die ein Plan nennen darf (Schalter „Meinen Kleiderschrank einbeziehen“) */
  wardrobe?: Product[];
  /** nur im Chat: Outfits, über die gesprochen wird. Teile daraus kann der Plan behalten (ownItemId, s. shown.ts) */
  shown?: Outfit[];
  locale: Locale;
  generatedBy: 'claude' | 'gemini' | 'demo';
  /** Beschreibung aus dem Plan übernehmen (Claude) oder neu bauen (Demo) */
  usePlanText?: boolean;
  /** Schuhe der letzten Runde mit geprüftem Foto: springen ein, wenn es zu wenige verschiedene Paare gibt (kostet nichts) */
  earlierShoes?: Product[];
  /** false = keine weiteren Schuh-Suchen für die Tausch-Auswahl (spart Suchen, z. B. Outfit des Tages) */
  extraShoes?: boolean;
  /** Fertige, geprüfte Outfits sofort zeigen: wird mit allen bisher fertigen aufgerufen (1, dann 1+2 …) */
  onOutfit?: (ready: Outfit[]) => void;
  /** echter Fortschritt (Davin 22.12.): fertige Suchen, geprüfte Teile, fertige Outfits */
  onProgress?: (event: FulfillProgress) => void;
  /** Stil kommt aus Fotos oder eigenen Worten: was die KI dafür mutig geplant hat, gilt nicht als Stilbruch */
  ownStyle?: boolean;
  /** Fotos oder eigene Stil-Worte (nicht jede Nachricht): genau dieser Stil, auch bei Schuhart und Einzelheiten */
  exactStyle?: boolean;
  /** gelernter Geschmack: entscheidet mit, welches von mehreren passenden Teilen genommen wird */
  taste?: TasteProfile | null;
  /** wird gefüllt: woran es lag, wenn kein Outfit herauskommt (für eine ehrliche Meldung) */
  diag?: FulfillDiag;
  /** das im Chat verlangte Teil gibt es so nicht: dann das ähnlichste dieser Art (s. fulfillInBudget) */
  looseWish?: boolean;
  /** es ist keine passende Jacke zu finden: dann auch bei Kälte ohne (die App sagt es dazu) */
  withoutJacket?: boolean;
  /** Server: fehlgeschlagene Suchen DIESER Anfrage (nur zur Fehlersuche, kommt in die Server-Antwort) */
  searchErrors?: string[];
  /** App: Zeitmessung dieser Outfit-Anfrage (timing.ts) – ändert am Ergebnis nichts */
  trace?: Trace;
}

/** Treffer einer Suche ins Outfit-Format bringen und Unpassendes aussortieren (gleich für Plan- und Vorlauf-Suchen) */
export function shapeFound(
  found: Product[],
  slot: Slot,
  type: GarmentType,
  request: OutfitRequest,
  maxPrice: number | null,
  minPrice = classFloor(slot, request) ?? 0,
): Product[] {
  const shaped = found
    .map((p) => ({ ...p, slot, type, forGender: request.gender }))
    .filter((p) => fitsAudience(p, request.gender) && p.price >= minPrice && (!maxPrice || p.price <= maxPrice))
    .filter((p) => !wrongKind(p) && believablePrice(p))
    // Vorgaben der Person sind hart (Davin 21.12.): nie eine No-Go-Farbe, Kleidung nur aus den gewählten Stoffen
    .filter((p) => !hitsNoGoColor(p, request.preferences?.avoidColors) && !breaksFabric(p, request.fabrics))
    // Größe: was es darin gar nicht gibt, kommt nicht in die Auswahl (ob sie gerade lieferbar ist, zeigt das Lager)
    .filter((p) => inSize(p, request) !== false);
  return byFabric(shaped, request.fabrics);
}

/**
 * Text der KI passt zu den echten Teilen? Nennt er eine Farbe, die auf keinem Teil zu sehen ist (Live-Test 21.12.:
 * „dunkelblaues Overshirt“, das Teil war schwarz), wird der Text aus den echten Teilen gebaut.
 */
function planTextFits(text: string | undefined, items: Product[]): boolean {
  if (!text?.trim()) return false;
  return colorsInText(text).every((c) => items.some((p) => showsColor(p, [c])));
}

const itemsOf = (outfits: Outfit[] = []) => outfits.flatMap((o) => o.items);
/** so viel vom Budget bleibt mindestens für die neuen Teile (sonst gäbe es gar keine Suche; zu teuer wird es dann trotzdem nicht gezeigt) */
const LEAST_REST = 0.15;

/** Plan aufräumen: ein Teil pro Bereich, eigene Teile erzwingen, Preise begrenzen. */
export function normalizePieces(
  plan: OutfitPlan,
  { ...ctx }: Pick<FulfillContext, 'request' | 'ownItems' | 'wardrobe' | 'shown' | 'exactStyle'>,
): PlanPiece[] {
  const own = [...(ctx.ownItems ?? [])];
  // fest gewählte Teile gehen vor, je Bereich höchstens eins aus dem Schrank
  plan.pieces.forEach((piece) => {
    const p = piece?.ownItemId && [...(ctx.wardrobe ?? []), ...itemsOf(ctx.shown)].find((w) => w.id === piece.ownItemId);
    if (p && !own.some((o) => o.slot === p.slot)) own.push(p);
  });
  // behaltene Shop-Teile kosten weiter Geld: die neuen Teile teilen sich den Rest
  const budget = ctx.request.maxBudget;
  const paid = outfitTotal(own);
  if (budget && paid) ctx.request = { ...ctx.request, maxBudget: Math.max(budget - paid, budget * LEAST_REST) };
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
  const max = ctx.request.maxBudget;
  // trägt das Accessoire den großen Teil des Budgets (Uhr, Schmuck), teilen sich nur die anderen Teile den Rest;
  // auch bei kleineren Budgets kostet eine Uhr selbst viel, dann bleibt weniger für den Mantel (Mac-Prüfung 25.12.)
  const clothes = buySlots.filter((s) => !bigPiece(bySlot.get(s)!.type, max));
  const carried = [...bySlot.values()].some((p) => isFine(p.type)) || (!!max && max > CLOTHES_MAX && ownSlots.has('accessory'));
  const tight = !!max && max <= WISH_TIGHT && [...bySlot.values()].some((p) => p.must);
  const high = !!max && max > CLOTHES_MAX;
  const pieces: PlanPiece[] = [...bySlot.values()].map((piece) => {
    const watch = piece.type === 'watch';
    const big = bigPiece(piece.type, max, clothes);
    const lowest = classFloor(piece.slot, ctx.request);
    const share = slotCap(piece.slot, buySlots, ctx.request, carried);
    const caps = [
      // die Grenze der KI zählt nicht, wenn sie unter der Preisklasse des Outfits liegt
      lowest && piece.maxPrice && piece.maxPrice <= lowest ? null : piece.maxPrice,
      big ? big.max : watch ? watchCap(ctx.request) : piece.must && max ? Math.max(share ?? 0, max * WISH_SHARE) : share,
      hard,
    ].filter((v): v is number => typeof v === 'number' && v > 0);
    const maxPrice = caps.length ? Math.floor(Math.min(...caps)) : null;
    // Budget nutzen (Davin 21.12.): Mindestpreis je Teil, damit bei 3.000 € keine 30-€-Teile kommen
    const minPrice = big
      ? big.min
      : watch
        ? watchFloor(ctx.request)
        : (piece.must && !(high && piece.slot === 'outer')) || tight
          ? null
          : slotFloor(piece.slot, clothes, ctx.request, carried);
    const aim = big ? big.aim : watch ? null : slotAim(piece.slot, clothes, ctx.request, carried);
    return {
      ...piece,
      style: plan.style,
      exactStyle: ctx.exactStyle,
      maxPrice,
      minPrice: [minPrice, lowest].find((v) => v && (!maxPrice || v < maxPrice)) ?? null,
      aimPrice: aim && maxPrice ? Math.min(aim, maxPrice) : aim,
      ...(high ? { exactPrice: true } : {}),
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

const queryFor = (piece: PlanPiece, text: string, request: OutfitRequest): ProductQuery => ({
  gender: request.gender,
  slot: piece.slot,
  type: piece.type,
  text,
  maxPrice: piece.maxPrice,
  minPrice: piece.minPrice ?? null,
  ...(piece.exactPrice ? { exactPrice: true } : {}),
  tier: request.budget,
  styles: request.styles,
  limit: 30,
});

/** die Suchen, die fulfillPlans für dieses Outfit braucht (Schuhe zuerst: ihre Fotos zu prüfen dauert am längsten) */
export function searchesFor(plan: OutfitPlan, ctx: Pick<FulfillContext, 'request' | 'ownItems' | 'wardrobe'>): ProductQuery[] {
  return normalizePieces(plan, ctx)
    .filter((p) => !p.ownItemId)
    .sort((a, b) => Number(b.slot === 'shoes') - Number(a.slot === 'shoes'))
    .map((p) => queryFor(p, p.query, ctx.request));
}

/** so viele Kleidungs-Suchen fallen weg, wenn die Suche nach Uhr oder Schmuck dazukommt */
const SHARED_SEARCHES = 2;
/** Je Bereich (außer Schuhe) die zwei ähnlichsten Suchen verschiedener Outfits, am liebsten gleiche Art; die ähnlichsten zuerst */
function similarSearches(looks: PlanPiece[][]): [PlanPiece, PlanPiece][] {
  const words = (p: PlanPiece) => p.query.toLowerCase().split(/\s+/);
  const best = new Map<Slot, { pair: [PlanPiece, PlanPiece]; score: number }>();
  looks.forEach((look, i) =>
    looks.slice(i + 1).forEach((other) =>
      look.forEach((a) => {
        const b = other.find((p) => p.slot === a.slot);
        if (!b || a.slot === 'shoes') return;
        const score = (a.type === b.type ? 100 : 0) + words(b).filter((w) => words(a).includes(w)).length;
        if (score > (best.get(a.slot)?.score ?? -1)) best.set(a.slot, { pair: [a, b], score });
      }),
    ),
  );
  return [...best.values()].sort((a, b) => b.score - a.score).map(({ pair }) => pair);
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
  const ownById = new Map([...itemsOf(ctx.shown), ...(ctx.wardrobe ?? []), ...(ctx.ownItems ?? [])].map((p) => [p.id, p]));
  const normalized = plans.map((plan) => ({
    plan,
    pieces: normalizePieces(plan, ctx),
  }));
  const talked = itemsOf(ctx.shown);
  /** Shop-Teil aus dem Outfit, über das gesprochen wird: die KI hat es behalten */
  const isKept = (p: Product) => p.source !== 'own' && talked.includes(p);
  /** neu Gesuchtes soll auch neu sein („andere Schuhe“), außer es gibt sonst nichts */
  const newOnes = (list: Product[]) => {
    const others = list.filter((p) => !talked.some((q) => samePiece(p, q)));
    return others.length ? others : list;
  };
  // Sehr hohes Budget: Uhr oder Schmuck tragen in jedem Outfit den großen Teil – ohne Mehrkosten (Davin 22.12. abends):
  // alle Outfits teilen sich EINE Suche danach, dafür teilen sich je zwei Outfits zwei Kleidungs-Suchen.
  const dear = !!request.maxBudget && request.maxBudget > CLOTHES_MAX;
  const isBig = (p: PlanPiece) => !p.ownItemId && !!bigPiece(p.type, request.maxBudget);
  const bigPieces = normalized.flatMap(({ pieces }) => pieces.filter(isBig));
  const lead = bigPieces.find((p) => p.type === 'watch') ?? bigPieces[0];
  if (lead)
    normalized.forEach((look) => {
      if (look.pieces.some((p) => isBig(p) || p.wished)) return;
      // (neu verteilen: mit Uhr bleibt weniger für den Mantel)
      const clothes = look.plan.pieces.filter((p) => GARMENTS[p?.type]?.slot !== 'accessory');
      look.pieces = normalizePieces({ ...look.plan, pieces: [...clothes, lead] }, ctx);
    });

  // gleiche Suchen nur einmal ausführen (spart Guthaben, Davin 21.12.: ca. 10 statt 13 Suchen):
  // gleicher Text (ohne Groß/Klein und doppelte Leerzeichen) und gleiche Preisstufe = eine Suche
  // (Channel3 bekommt ohnehin nur die Preisstufe; genau gefiltert wird danach je Teil)
  const ownKey = (p: PlanPiece) =>
    `${request.gender}|${p.slot}|${p.type}|${p.query.trim().toLowerCase().replace(/\s+/g, ' ')}|${
      searchMax(p) ?? p.maxPrice ?? ''
    }|${searchMin(p) ?? ''}`;
  const shared = new Map(
    (lead ? similarSearches(normalized.map((look) => look.pieces.filter((p) => !p.ownItemId && !isBig(p)))) : [])
      .slice(0, SHARED_SEARCHES)
      .map(([a, b]) => [ownKey(b), ownKey(a)]),
  );
  const searchKey = (p: PlanPiece): string => {
    if (isBig(p)) return `${request.gender}|big`;
    return shared.get(ownKey(p)) ?? ownKey(p);
  };
  const unique = new Map<string, PlanPiece>();
  normalized.forEach(({ pieces }) =>
    pieces
      .filter((p) => !p.ownItemId)
      .forEach((p) => {
        const known = unique.get(searchKey(p));
        // die großzügigste Preisgrenze der Gruppe suchen
        const wider = !known || (known.maxPrice && (!p.maxPrice || p.maxPrice > known.maxPrice));
        if (wider) unique.set(searchKey(p), p);
      }),
  );
  if (lead) unique.set(searchKey(lead), lead);

  const results = new Map<string, Product[]>();
  // Schuhe der Zusatz-Suchen (siehe searchExtraShoes)
  const extraShoes: Product[] = [];
  /** stark gedrehte Paare (isTurned): gelten als „kein Foto passt“, nur ganz am Ende die Notlösung */
  const turnedPairs: Product[] = [];
  const isTurnedPair = (p: Product) => !!provider.turnedPhoto?.(p);
  /**
   * Lager (Davin 23.12.: nur direkt Kaufbares): Die Suche meldet manche Teile noch als lieferbar, die im Shop schon
   * ausverkauft sind (Stichprobe 23.12.: 3 von 10). Deshalb wird jedes Teil vor der Foto-Prüfung kostenlos nachgesehen;
   * Ausverkauftes kostet dann auch keine Foto-Prüfung mehr. Nicht erreichbar → Stand der Suche.
   */
  const gone = new Set<string>();
  const inStock = async (list: Product[]): Promise<Product[]> => {
    if (!provider.stock || !list.length) return list;
    const now = await provider.stock(list, request);
    now.forEach((p, id) => p || gone.add(id));
    const update = (p: Product) => {
      const n = now.get(p.id);
      return n ? { ...p, ...n, slot: p.slot, type: p.type } : p;
    };
    results.forEach((found, key) => results.set(key, found.map(update)));
    extraShoes.splice(0, extraShoes.length, ...extraShoes.map(update));
    return list.filter((p) => !gone.has(p.id)).map(update);
  };
  // im Chat verlangt („Lederjacke“): nur was wirklich so ist
  const asWished = (list: Product[], must?: Wish) =>
    !must ? list : ctx.looseWish ? closest(list, must) : list.filter((p) => meets(p, must));
  const search = async (piece: PlanPiece, text: string) => {
    if (ctx.diag) ctx.diag.searches++;
    try {
      const found = await provider.search(queryFor(piece, text, request));
      // geordnet wird immer nach dem Plan, auch wenn mit einfacherem Text gesucht wurde
      const wanted = piece.query || text;
      const fitting = asWished(shapeFound(found, piece.slot, piece.type, request, piece.maxPrice), piece.must);
      // bei Kälte keine zu dünne Jacke, an milden Tagen keine Winterjacke, außer die Person will genau so eine
      const anyJacket = piece.must || wrongOuter(piece.type, piece.query, request);
      const right = newOnes(anyJacket ? fitting : fitting.filter((p) => !wrongOuter(p.type, `${p.name.de} ${p.name.en}`, request)));
      // gewünschter Stoff zuerst, darin die geplante Farbe und der geplante Stil
      const list = byFabric(
        byStyle(
          byPlannedColor(right, wanted),
          { ...piece, query: wanted },
          request,
          ctx.taste,
        ),
        request.fabrics,
      );
      if (ctx.diag) ctx.diag.found += list.length;
      if (piece.slot !== 'shoes') {
        // verschiedene Modelle zuerst (auch zum Prüfen): dasselbe Teil kommt nie in zwei Outfits
        const models = otherPieces(list);
        return [...models, ...list.filter((p) => !models.includes(p))];
      }
      turnedPairs.push(...list.filter(isTurnedPair));
      return pairsFirst(list.filter((p) => !isTurnedPair(p)));
    } catch (error) {
      // Schlüssel falsch / Guthaben leer → ganz abbrechen, sonst nur dieses Teil leer lassen
      if (error instanceof ProductSourceError && (error.reason === 'auth' || error.reason === 'credits')) throw error;
      console.warn('[fulfill] search failed', piece.query, error);
      if (ctx.diag) ctx.diag.searchesFailed++;
      ctx.searchErrors?.push(`${text}: ${error instanceof Error ? error.message : String(error)}`);
      return [];
    }
  };

  // je Suche ein „fertig“-Signal: die Foto-Prüfung für Outfit 1 startet, sobald SEINE Suchen fertig sind
  // (Davin 21.12.: nicht auf die Suchen der anderen Outfits warten; gleiche Teile, gleiche Prüfungen)
  const searched = new Map<string, { done: Promise<void>; finish: () => void }>();
  [...unique.keys()].forEach((key) => {
    let finish = () => {};
    const done = new Promise<void>((resolve) => (finish = resolve));
    searched.set(key, { done, finish });
  });
  const whenSearched = (keys: string[]) => Promise.all(keys.map((k) => searched.get(k)?.done));
  /** eine Suche ist hart fehlgeschlagen (Schlüssel/Guthaben) → keine frühe Foto-Prüfung mehr starten */
  let searchFailed = false;
  // Reihenfolge (Davin 22.12., Phase 4): Outfit 1 und alle Schuhe zuerst – die Schuh-Fotos zu prüfen dauert am längsten
  const lookKeys = normalized.map(({ pieces }) => pieces.filter((p) => !p.ownItemId).map(searchKey));
  const early1 = (key: string) => Number(!lookKeys[0]?.includes(key) && unique.get(key)?.slot !== 'shoes');
  let searchesReady = 0;
  const mainSearches = [...unique.entries()]
    .sort(([a], [b]) => early1(a) - early1(b))
    .map(([key, piece]) => async () => {
      try {
        await searchOne(key, piece);
      } catch (error) {
        searchFailed = true;
        throw error;
      } finally {
        searched.get(key)?.finish();
        ctx.onProgress?.({ stage: 'search', done: ++searchesReady, total: unique.size });
      }
    });
  // (ein verlangtes Teil wird nie nur nach seiner Art gesucht)
  const simplerTexts = ({ query, type, must }: PlanPiece) =>
    [
      ...new Set([
        shorterText(query, request.gender, type),
        must
          ? wishText(must, request.gender, type)
          : winterText(plainText(request.gender, type), request),
      ]),
    ].filter((t) => t !== query);
  // bei Kälte oder Regen gehört die geplante Jacke fest dazu (Davin 26.12.); vorher fiel sie ohne passendes Foto still weg
  const jacket = !ctx.withoutJacket && needsJacket(request);
  const isRequired = (p: PlanPiece) => REQUIRED.includes(p.slot) || !!p.must || (jacket && p.slot === 'outer');
  /** gibt es bei Kälte keinen weiteren Mantel, geht auch eine warme Jacke (und umgekehrt) */
  const otherWarm = (piece: PlanPiece): [PlanPiece, string][] => {
    const type = piece.type === 'coat' ? 'jacket' : 'coat';
    if (!jacket || piece.slot !== 'outer' || piece.must || isExcluded(type, request)) return [];
    return [[{ ...piece, type, query: '' }, winterText(shopText(request.gender, type), request)]];
  };
  /** Suche mit einfacherem Text ab der untersten Grenze der Preisklasse (dieselbe nie zweimal) */
  const simpleSearches = new Map<string, Promise<Product[]>>();
  const halfPrice = ({ slot, minPrice }: PlanPiece) => Math.max(classFloor(slot, request) ?? 0, Math.round((minPrice ?? 0) / 2));
  const searchSimple = (piece: PlanPiece, text: string) => {
    const minPrice = (piece.exactPrice && halfPrice(piece)) || classFloor(piece.slot, request);
    const key = `${piece.type}|${text}|${piece.maxPrice ?? ''}|${minPrice ?? ''}`;
    const known = simpleSearches.get(key) ?? search({ ...piece, minPrice }, text);
    simpleSearches.set(key, known);
    return known;
  };
  /** Nachsuche: erst der einfachere Text, dann nur die Art, zuletzt die andere warme Jacke */
  const moreSearches = (piece: PlanPiece) =>
    [...simplerTexts(piece).map((t) => [piece, t] as const), ...otherWarm(piece)].map(
      ([what, text]) =>
        () =>
          searchSimple(what, text),
    );
  const searchOne = async (key: string, piece: PlanPiece) => {
    // Sehr hohes Budget ohne Uhr: der Mantel trägt fast alles, und so teure gibt es manchmal kaum. Darum läuft gleichzeitig eine
    // Suche ab dem halben Mindestpreis mit: mit teurerem Oberteil reicht das Outfit auch dann an das Budget heran
    const spare = dear && !lead && piece.slot === 'outer' ? searchSimple(piece, simplerTexts(piece).pop() ?? piece.query) : null;
    spare?.catch(() => {});
    let found = await search(piece, piece.query);
    if (spare && otherPieces(found).length < 3) found = [...found, ...(await spare).filter((p) => !found.some((q) => q.id === p.id)).sort((a, b) => b.price - a.price)];
    // nichts nah am Wunschpreis: einmal ab der untersten Grenze der Preisklasse
    // (eine Uhr nicht: lieber keine als eine, die nicht zum Rest passt)
    const wider = { ...piece, minPrice: classFloor(piece.slot, request) };
    const texts = simplerTexts(piece);
    // sehr hohes Budget: alle weiteren Texte gleichzeitig (gibt es nur wenige so teure Teile, sucht topUp nach)
    if (!found.length && piece.exactPrice) found = interleave(await Promise.all(moreSearches(piece).map((next) => next())));
    if (!found.length && piece.minPrice && piece.type !== 'watch' && !isBig(piece))
      found = await search(wider, piece.query);
    if (!found.length && isRequired(piece)) {
      // zweiter Versuch mit einfacherem Suchtext, zuletzt nur mit der Art
      for (const text of texts) if (!found.length) found = await searchSimple(wider, text);
    }
    results.set(key, found);
  };

  // Schuhe: reichen die Schuhe der Plan-Suchen nicht für ein geprüftes Paar je Outfit, kommen bis zu 2 weitere
  // Schuh-Suchen dazu (andere Arten, passend zum Anlass) – nur dann (Davin 21.12. abends: weniger Suchen)
  const shoePieces = [...unique.values()].filter((p) => p.slot === 'shoes');
  const caps = shoePieces.map((p) => p.maxPrice).filter((v): v is number => typeof v === 'number' && v > 0);
  const planned = shoePieces.map((p) => p.query.trim().toLowerCase());
  const shoeWish = shoePieces.find((p) => p.must)?.must;
  const dearShoes = shoePieces.find((p) => p.exactPrice);
  const general = shoeKinds(request)
    .filter(([type]) => (shoeWish?.type ? shoeWish.type === type : !isExcluded(type, request)))
    .map(([type, text]): [GarmentType, string] => [type, shopText(request.gender, text)]);
  const isNew = ([, text]: [GarmentType, string], i: number, all: [GarmentType, string][]) =>
    !planned.includes(text.toLowerCase()) && all.findIndex((k) => k[1] === text) === i;
  // Stil aus Fotos oder Stil-Worten: eine Suche nach weiteren Schuhen der geplanten Art, keine Sneaker zum Goth-Look (Davin
  // 25.12.), die andere nach einer anderen Art: hat die geplante kein passendes Foto, gäbe es sonst gar kein Outfit
  const isPlanned = ([type]: [GarmentType, string]) => !!ctx.exactStyle && shoePieces.some((p) => p.type === type);
  const shorter = shoePieces.map((p): [GarmentType, string] => [p.type, shorterText(p.query, request.gender, p.type)]);
  const same = [...(ctx.exactStyle ? shorter : []), ...general.filter(isPlanned)].filter(isNew);
  const others = general.filter((k) => !isPlanned(k)).filter(isNew);
  const extraTypes =
    shoePieces.length && ctx.extraShoes !== false
      ? [...same.slice(0, 1), ...others, ...same.slice(1)].slice(0, EXTRA_SHOE_SEARCHES)
      : [];
  const extraCap = caps.length ? Math.max(...caps) : null;
  let extrasSearched = !extraTypes.length;
  /** die Zusatz-Schuh-Suchen, nur bei Bedarf (einmal); true = neue Schuhe dazugekommen */
  const searchExtraShoes = async () => {
    if (extrasSearched) return false;
    extrasSearched = true;
    const found = await Promise.all(
      extraTypes.map(([type, text]) =>
        search(
          {
            slot: 'shoes',
            type,
            query: '',
            maxPrice: extraCap,
            minPrice: dearShoes ? dearShoes.minPrice : classFloor('shoes', request),
            exactPrice: !!dearShoes,
            ownItemId: null,
            must: shoeWish,
          },
          text,
        ),
      ),
    );
    const before = extraShoes.length;
    extraShoes.push(...interleave(found));
    return extraShoes.length > before;
  };
  // Suchen laufen; gewartet wird unten (Outfit 1 darf schon vorher mit der Foto-Prüfung anfangen)
  const searching = runPooled(mainSearches, PARALLEL_SEARCHES);
  const searchesDone = async () => {
    await searching;
    // Zeitmessung: alle weiteren Suchen dieser Anfrage zählen als „Nachsuche“
    if (ctx.trace) ctx.trace.phase = 'nachsuche';
  };

  // Foto-Prüfung: für jede Suche so viele Treffer prüfen, wie Outfits sie brauchen (+1 Reserve).
  // Geprüfte Teile mit passendem Foto kommen nach vorne (mit genau diesem Foto), Teile ohne passendes Foto fliegen raus.
  const verdict = new Map<string, string | null>();
  let checked = false;
  // Ausgelegt zeigt nie ein Model und Schuhe nur von vorne als Paar (Regeln 6d, 6j, 6k):
  // Im Outfit stehen NUR Teile, deren Foto die KI-Prüfung durchgelassen hat. Ist die Prüfung nicht
  // erreichbar, gibt es lieber weniger Teile als falsche Fotos (die Shop-Markierung „flach“ ist unzuverlässig).
  // In der Tausch-Liste dürfen ungeprüfte Teile stehen; sie werden beim Tauschen geprüft.
  const strict = provider.id === 'channel3';
  // Bereiche, die die Person ganz ausgeschlossen hat, sind keine Pflicht.
  // Jedes Outfit ist vollständig, mit Schuhen als geprüftem Paar (Davin 21.12. abends: nie ein Outfit ohne Schuhe,
  // nie etwas Unpassendes auffüllen – dann lieber weniger Outfits)
  const closed = closedSlots(request);
  const wishedSlots = [...new Set(normalized.flatMap(({ pieces }) => pieces.filter((p) => p.must).map((p) => p.slot)))];
  const boughtSlots = normalized.flatMap(({ pieces }) => pieces.filter((p) => !p.ownItemId && isRequired(p)).map((p) => p.slot));
  const required = [
    ...REQUIRED.filter((s) => !closed.includes(s)),
    // … und was die Person im Chat verlangt hat, bei Kälte auch die Jacke
    ...[...new Set(boughtSlots)].filter((s) => !REQUIRED.includes(s)),
  ];
  /** geprüfte Teile zuerst (mit dem geprüften Foto), Schuhe nach Winkel; ungeprüfte nur in der Tausch-Liste */
  const cleanFor =
    (env: PhotoEnv) =>
    (list: Product[], swapList = false): Product[] => {
      const byAngle = (a: Product, b: Product) => (env.turn.get(a.id) ?? 90) - (env.turn.get(b.id) ?? 90);
      const ok = list
        .filter((p) => env.okIds.has(p.id))
        .sort((a, b) => Number(env.angledOnly.has(a.id)) - Number(env.angledOnly.has(b.id)) || byAngle(a, b))
        .map((p) => ({ ...p, imageUrl: env.chosenPhoto.get(p.id) as string, photoOk: true }));
      return [...ok, ...list.filter((p) => !env.okIds.has(p.id) && swapList && !env.chosenPhoto.has(p.id))];
    };
  /**
   * Fertige Outfits sofort zeigen (Davin 21.12. abends, 22.12. für alle drei): sobald alle Teile eines Outfits geprüft
   * sind und es im Budget ist. Gleiche Pläne, gleiche Prüfungen: keine Extra-Kosten. Ein gezeigtes Outfit bleibt
   * danach genau so (die anderen Outfits nehmen andere Teile).
   */
  const shown: { index: number; outfit: Outfit }[] = [];
  /** gekaufte Teile der gezeigten Outfits: nichts davon kommt in ein zweites (Davin 24.12.) */
  const used: Product[] = [];
  const usedTitles = new Set<string>();
  /**
   * alle Outfits stehen schon (Davin 23.12., Kosten): was jetzt noch geprüft würde, käme in keins mehr hinein
   * → keine weitere Suche oder Foto-Prüfung anfangen und nicht auf laufende warten
   */
  const allShown = () => !!shown.length && shown.length === normalized.length;
  let endEarly = () => {};
  const complete = new Promise<void>((resolve) => (endEarly = resolve));
  /**
   * Die günstigsten freien Teile der Pflicht-Bereiche dieses Outfits, und wie viel es damit noch über dem Budget liegt.
   * `taken` merkt sich diese Teile, damit das nächste fehlende Outfit nicht mit denselben rechnet.
   */
  const cheapestLook = (index: number, isOk: (p: Product) => boolean, taken: Product[]) => {
    const { pieces } = normalized[index];
    const low = new Map<Slot, Product>();
    pieces.forEach(({ slot, ownItemId }) => {
      if (ownItemId || !required.includes(slot)) return;
      const found = [...unique.entries()].flatMap(([key, p]) => (p.slot === slot ? (results.get(key) ?? []) : []));
      const free = [...found, ...(slot === 'shoes' ? extraShoes : [])]
        .filter((p) => isOk(p) && ![...used, ...taken].some((q) => samePiece(p, q)))
        .sort((a, b) => a.price - b.price);
      if (free.length) low.set(slot, free[0]);
    });
    taken.push(...low.values());
    const own = pieces.flatMap((p) => (p.ownItemId && ownById.get(p.ownItemId)) || []);
    return { low, over: outfitTotal([...own, ...low.values()]) - (request.maxBudget || Infinity) };
  };
  const pickPhotos = provider.pickPhotos?.bind(provider);
  if (pickPhotos) {
    const needed = new Map<string, number>();
    lookKeys.flat().forEach((key) => needed.set(key, (needed.get(key) ?? 0) + 1));
    const isOk = (p: Product) => typeof verdict.get(p.id) === 'string';
    /** verschiedene geprüfte Teile dieser Suche */
    const okCount = (key: string) => otherPieces((results.get(key) ?? []).filter(isOk)).length;
    const slotOf = (key: string) => unique.get(key)?.slot;
    // Schuhe der Plan-Suchen zuerst (passen zum Stil des Outfits), abwechselnd aus jeder Suche, dann die Zusatz-Suchen
    const allShoes = () => {
      const all = [
        ...interleave([...unique.keys()].filter((k) => slotOf(k) === 'shoes').map((k) => results.get(k) ?? [])),
        ...extraShoes,
      ];
      return pairsFirst(all.filter((p, i) => all.findIndex((q) => q.id === p.id) === i));
    };
    /** verschiedene geprüfte Paare (dasselbe Modell zählt einmal) */
    const okShoes = () => otherPieces(allShoes().filter(isOk));
    const okShoeCount = () => okShoes().length;
    const shoeKeys = [...unique.keys()].filter((k) => slotOf(k) === 'shoes');

    /** Suchen, für die keine weitere Prüf-Runde mehr kommt */
    const settled = new Set<string>();
    let distinctDone = false;
    /** so viele Schuh-Runden sind fertig: mit jeder Runde darf der Schuh etwas weiter vom Plan weg sein */
    let shoePasses = 0;
    /** fertige Outfits werden sofort gezeigt, nicht erst, wenn alle fertig sind */
    const showsEarly = !!ctx.onOutfit && strict && normalized.length > 1;
    const showReady = () => {
      if (searchFailed || !showsEarly) return;
      normalized.forEach((look, index) => {
        if (shown.some((s) => s.index === index)) return;
        // Teil bereit = aus SEINER Suche ist ein geprüftes, noch freies Teil da, oder es kommt keine Prüfung mehr nach
        const ready = lookKeys[index].every((key) => {
          if (!results.has(key)) return false;
          const slot = slotOf(key)!;
          // Schuhe: die 3/4-Notlösung reicht erst, wenn kein Paar von vorne mehr kommt
          const free = (p: Product) =>
            isOk(p) && !isAngledFallback(verdict.get(p.id)) && !used.some((q) => samePiece(p, q));
          if ((results.get(key) ?? []).some(free)) return true;
          const wanted = unique.get(key)!;
          const near = (p: Product) => formalityGap(p, wanted) <= shoePasses && (!ctx.exactStyle || p.type === wanted.type);
          if (slot === 'shoes' && shoePasses && allShoes().some((p) => free(p) && near(p))) return true;
          return settled.has(key) && (!required.includes(slot) || slot === 'shoes' || distinctDone || !shown.length);
        });
        if (!ready) return;
        const env = envFrom(verdict, results, extraShoes);
        const clean = cleanFor(env);
        env.results = new Map([...results].map(([k, list]) => [k, clean(list, true)]));
        env.extraShoes = clean(extraShoes, true);
        const titles = new Set(usedTitles);
        const [outfit] = assemble([look], env, [...used], titles);
        if (!outfit || (outfit.budget && !outfit.budget.ok)) return;
        // Farben beißen sich und es werden noch Teile geprüft: lieber kurz auf ein besseres Teil warten
        // (genauso, wenn es noch weit unter dem Budget liegt)
        const better = isBroken(outfit) || styleBreaks(outfit.items, plannedOf(look.pieces)).includes('farbe') || outfit.budget?.low;
        if (tooCheap(outfit)) return;
        if (better && !lookKeys[index].every((k) => settled.has(k))) return;
        if (isBroken(outfit)) return;
        used.push(...boughtIn([outfit]));
        titles.forEach((t) => usedTitles.add(t));
        shown.push({ index, outfit });
        ctx.onProgress?.({ stage: 'looks', done: shown.length, total: normalized.length });
        ctx.onOutfit?.(shown.map((s) => s.outfit));
      });
      if (allShown()) endEarly();
    };
    /**
     * Gehen einem Pflicht-Bereich die Teile aus (meist bei Jacken), sucht die App sofort nach, während noch Fotos geprüft
     * werden. Vorher fing diese Suche erst an, wenn sonst alles fertig war, und das dritte Outfit kam Sekunden später.
     */
    const topUps = new Map<Slot, Promise<unknown>>();
    const topUp = () => {
      if (!showsEarly || searchFailed || allShown()) return;
      // sehr hohes Budget: Mantel und Uhr tragen es, ohne drei davon gibt es keine drei Outfits (Davin 28.12.)
      const carriers: Slot[] = lead ? ['outer', 'accessory'] : dear ? ['outer'] : [];
      new Set([...required, ...carriers]).forEach((slot) => {
        const keys = [...needed.keys()].filter((k) => slotOf(k) === slot);
        if (slot === 'shoes' || topUps.has(slot) || !keys.length || !keys.every((k) => results.has(k))) return;
        const list = keys.flatMap((k) => results.get(k)!);
        const ok = otherPieces(list.filter(isOk));
        const open = otherPieces(list.filter((p) => !verdict.has(p.id)), ok).length;
        const want = keys.reduce((sum, k) => sum + needed.get(k)!, 0);
        if (ok.length + open * GOOD_PHOTOS >= want) return;
        // dort, wo am wenigsten da ist
        const left = (k: string) => results.get(k)!.filter((p) => verdict.get(p.id) !== null).length;
        const key = keys.sort((a, b) => left(a) - left(b))[0];
        const add = (found: Product[]) => {
          // kommt die Suche erst nach der Foto-Prüfung an: das geprüfte Foto fehlt an diesen Treffern
          if (checked) return;
          const fresh = found.filter((p) => !keys.some((k) => results.get(k)!.some((q) => q.id === p.id)));
          results.set(key, [...results.get(key)!, ...fresh]);
        };
        const searching = moreSearches(unique.get(key)!).map((next) => next().then(add));
        topUps.set(slot, Promise.all(searching).catch(() => {}));
      });
    };
    const want = [...needed.values()].reduce((a, b) => a + b, 0);
    const learn = (part: Map<string, string | null>) => {
      if (allShown()) return;
      turnedPairs.push(...allShoes().filter((p) => part.has(p.id) && !verdict.has(p.id) && isTurnedPair(p)));
      part.forEach((url, id) => verdict.set(id, gone.has(id) ? null : url));
      const have = (key: string) => (slotOf(key) === 'shoes' ? okShoeCount() : okCount(key));
      if (ctx.onOutfit) {
        // gezeigt wird, sobald EIN Look fertig ist: der Balken misst den, der am weitesten ist (Davin 24.12.)
        const parts = lookKeys.map((keys) => ({ done: keys.filter(have).length, total: keys.length }));
        const best = parts.reduce((a, b) => (b.done * a.total > a.done * b.total ? b : a));
        ctx.onProgress?.({ stage: 'photos', ...best });
      } else {
        const done = [...needed].reduce((sum, [key, n]) => sum + Math.min(n, have(key)), 0);
        ctx.onProgress?.({ stage: 'photos', done: Math.min(done, want), total: want });
      }
      showReady();
      topUp();
    };
    // Teile, die gerade geprüft werden (zwei gleichzeitige Runden prüfen nichts doppelt)
    const inFlight = new Set<string>();
    const isOpen = (p: Product) => !verdict.has(p.id) && !inFlight.has(p.id);
    /** schon einmal nach diesen Teilen im Lager sehen, falls eins davon gleich gebraucht wird (kostenlos) */
    const lookAhead = (list: Product[]) => {
      if (list.length) void provider.stock?.(list, request, true).catch(() => {});
    };
    /** lieferbare Teile; für jedes ausverkaufte rückt das nächste aus derselben Suche nach */
    const available = async (todo: Product[], taken: Set<string>): Promise<Product[]> => {
      const ready: Product[] = [];
      for (let list = todo, round = 0; list.length && round < STOCK_ROUNDS; round++) {
        const there = await inStock(list);
        ready.push(...there);
        list = list
          .filter((p) => gone.has(p.id))
          .flatMap((p) => {
            verdict.set(p.id, null);
            const same = [...results.values(), extraShoes].find((found) => found.some((q) => q.id === p.id)) ?? [];
            const next = same.find(isOpen);
            if (next) [inFlight, taken].forEach((ids) => ids.add(next.id));
            return next ?? [];
          });
      }
      return ready;
    };
    /** prüft diese Teile; jedes fertige Paket zählt sofort (nicht erst, wenn das langsamste da ist) */
    const check = async (todo: Product[]): Promise<boolean> => {
      if (!todo.length || allShown()) return true;
      const taken = new Set(todo.map((p) => p.id));
      taken.forEach((id) => inFlight.add(id));
      try {
        const ready = provider.stock ? await available(todo, taken) : todo;
        if (!ready.length || allShown()) return true;
        if (ctx.diag) ctx.diag.photoAsked++;
        const found = await pickPhotos(ready, learn, allShown);
        if (found && ctx.diag) ctx.diag.photoAnswered++;
        if (found) learn(found);
        return !!found;
      } finally {
        taken.forEach((id) => inFlight.delete(id));
      }
    };
    /** die nächsten zu prüfenden Teile dieser Suchen */
    const nextFor = (reserve: number, keys: string[], known: Product[] = []) => {
      const todo: Product[] = [];
      keys.forEach((key) => {
        const n = needed.get(key) ?? 0;
        // kommen Uhr oder Schmuck dazu, wird erst nur geprüft, was gebraucht wird, Reserve nur bei Bedarf (gleich viele Prüfungen)
        const extra = lead ? reserve - 1 : reserve;
        if (okCount(key) >= n) return;
        (results.get(key) ?? [])
          .filter((p) => isOpen(p) && ![...known, ...todo].some((t) => t.id === p.id))
          // Schuhe: mehr prüfen, viele Shops zeigen nur einen Schuh (wir brauchen ein Paar-Foto)
          .slice(0, n - okCount(key) + extra + (slotOf(key) === 'shoes' ? 3 : 0))
          .forEach((p) => todo.push(p));
      });
      return todo;
    };
    const known = (p: Product) => !!provider.photoKnown?.(p);
    /**
     * die nächsten ungeprüften Schuhe. Kein Modell, von dem es schon ein geprüftes Paar gibt; zuerst Paare, die auf
     * diesem Handy schon geprüft sind (kostet nichts), dann verschiedene Modelle von verschiedenen Marken (Davin 27.12.: beim
     * Tauschen waren die geprüften Paare fast alle von einer Marke), erst zuletzt ein zweites vom selben Modell.
     */
    const nextShoes = (list: Product[], limit: number) => {
      const ok = okShoes();
      const open = list
        .filter((p) => isOpen(p) && !ok.some((q) => samePiece(p, q)))
        .sort((a, b) => Number(known(b)) - Number(known(a)));
      const coming = allShoes().filter((p) => inFlight.has(p.id));
      const first = mixBrands(otherPieces(open, coming), SHOES_PER_BRAND, [...ok, ...coming]);
      return [...first, ...open.filter((p) => !first.includes(p))].slice(0, limit);
    };
    /** prüft diese Schuhe; reicht es danach nicht, ist für die nächste Runde schon im Lager nachgesehen */
    const checkPairs = async (list: Product[]) => {
      const checking = check(list);
      lookAhead(nextShoes(allShoes(), SHOE_ROUND));
      await checking;
    };
    /** prüft bis zu `limit` noch ungeprüfte Schuhe; false = keine mehr da */
    const checkShoes = async (limit: number, list = allShoes()) => {
      const pool = nextShoes(list, limit);
      await checkPairs(pool);
      if (pool.length) shoePasses++;
      showReady();
      return pool.length > 0;
    };
    // Verschiedene Outfits sollen verschiedene Teile haben: verschiedene Suchen finden oft dasselbe Teil
    // (z. B. denselben Pullover für alle 3 Outfits) → pro Bereich so viele VERSCHIEDENE geprüfte Teile, wie Outfits ihn brauchen.
    const distinctRound = async () => {
      const todo: Product[] = [];
      const slots = new Set([...needed.keys()].map(slotOf).filter((s): s is Slot => !!s && s !== 'shoes'));
      slots.forEach((slot) => {
        const keys = [...needed.keys()].filter((k) => slotOf(k) === slot);
        const want = keys.reduce((sum, k) => sum + (needed.get(k) ?? 0), 0);
        const list = keys.flatMap((k) => results.get(k) ?? []);
        const ok = otherPieces(list.filter(isOk));
        // was gerade geprüft wird, zählt zur Hälfte mit (nicht mehr prüfen als nötig)
        const coming = new Set(list.filter((p) => inFlight.has(p.id)).map((p) => p.id)).size;
        const open = want - ok.length - Math.floor(coming / 2);
        if (open <= 0) return;
        otherPieces(list.filter(isOpen), ok)
          .slice(0, lead ? open + 1 : open * 2)
          .forEach((p) => todo.push(p));
      });
      await check(todo);
    };
    // Zeitgrenze (Davin 22:48: in Sekunden fertig, nie Minuten): weitere Prüf-Runden nur, solange Zeit ist
    const budgetFrom = (start: number) => () => Date.now() - start < PHOTO_BUDGET_MS;
    // Beim Tauschen sollen sehr viele Schuhe zur Wahl stehen (Davin, 16.12.), und nur wenige Shop-Fotos zeigen das Paar
    // von vorne → Schuhe aller Schuh-Suchen in eigenen Runden prüfen (läuft gleichzeitig mit der Kleidung, spart Zeit).
    // Outfit des Tages (ohne Extra-Schuhe): Schuhe wie Kleidung prüfen, nur bei Bedarf mehr.
    const sweep = ctx.extraShoes !== false;
    const clothesKeys = [...needed.keys()].filter((k) => !sweep || slotOf(k) !== 'shoes');
    let clothesStart = 0;
    const clothesTime = () => !clothesStart || budgetFrom(clothesStart)();
    /**
     * Kleidung (Davin 22.12., Tempo): Pakete von 3 Teilen gehen los, sobald genug Suchen fertig sind – nicht erst nach
     * der letzten Suche. Eine Gruppe (mit Vorab-Anzeige jedes Outfit für sich, sonst alle zusammen) wartet auf keine
     * andere: sind ihre Suchen da, geht ihr Rest raus; ist sie geprüft und es fehlt noch ein Teil, kommt ihre zweite Runde.
     */
    const groups = (ctx.onOutfit ? lookKeys : [clothesKeys]).map((keys) => keys.filter((k) => clothesKeys.includes(k)));
    // Outfit des Tages (Schuhe und Kleidung zusammen): in einem Rutsch, damit die Pakete voll sind
    const packSize = sweep ? CLOTHES_PACK : Infinity;
    const queue: Product[] = [];
    /** erste Runde: diese Teile sind eingereiht oder werden gerade geprüft */
    const waiting = new Set<string>();
    const queued = new Set<string>();
    const again = new Set<string>();
    const jobs: Promise<unknown>[] = [];
    const secondRound = () => {
      const judged = (k: string) => queued.has(k) && !(results.get(k) ?? []).some((p) => waiting.has(p.id));
      const keys = [...new Set(groups.filter((g) => g.every(judged)).flat())].filter((k) => !again.has(k));
      if (!keys.length || searchFailed) return;
      keys.forEach((k) => again.add(k));
      jobs.push(
        (async () => {
          await check(clothesTime() ? nextFor(2, keys) : []);
          // Pflicht-Teil immer noch ohne Foto: die nächsten schon gefundenen Teile ansehen (Davin 24.12.). Vorher blieben
          // sie liegen, und die App hat stattdessen noch einmal kostenpflichtig gesucht
          for (let r = 0; r < CLOTHES_MORE_ROUNDS && clothesTime() && !allShown(); r++) {
            const missing = keys.filter((k) => required.includes(slotOf(k)!) && !okCount(k));
            const todo = nextFor(2, missing);
            if (!todo.length) break;
            await check(todo);
          }
          keys.forEach((k) => settled.add(k));
          showReady();
        })(),
      );
    };
    const clothesSearched = clothesKeys.map((key) =>
      whenSearched([key]).then(() => {
        if (searchFailed) return;
        const todo = nextFor(1, [key], queue);
        todo.forEach((p) => waiting.add(p.id));
        queue.push(...todo);
        queued.add(key);
        topUp();
        // die Zeitgrenze zählt wie vorher ab der letzten fertigen Suche
        clothesStart = Date.now();
        const rest = groups.some((g) => g.includes(key) && g.every((k) => queued.has(k)));
        while (queue.length >= packSize || (rest && queue.length)) {
          const pack = queue.splice(0, packSize);
          jobs.push(
            check(pack).then(() => {
              pack.forEach((p) => waiting.delete(p.id));
              secondRound();
            }),
          );
        }
        secondRound();
      }),
    );
    /** wartet, bis alle (auch inzwischen dazugekommene) Prüfungen fertig sind */
    const clothesDone = async () => {
      await Promise.all(clothesSearched);
      for (let n = -1; n !== jobs.length; await Promise.all(jobs)) n = jobs.length;
    };

    const shoeNeed = shoeKeys.reduce((n, k) => n + (needed.get(k) ?? 0), 0);
    const shoeRounds = async () => {
      let start = 0;
      let taken = 0;
      // die Schuhe für Outfit 1 zuerst, sobald SEINE Schuh-Suche fertig ist; die der anderen Outfits danach zusammen
      const own = shoeKeys.filter((k) => lookKeys[0].includes(k));
      const first = [own, shoeKeys.filter((k) => !own.includes(k))].filter((keys) => keys.length);
      await Promise.all(
        first.map(async (keys) => {
          await whenSearched(keys);
          if (searchFailed) return;
          // die Zeitgrenze zählt wie vorher ab der letzten fertigen Suche
          start = Date.now();
          const list = nextShoes(pairsFirst(interleave(keys.map((k) => results.get(k) ?? []))), FIRST_SHOES / first.length);
          taken += list.length;
          await checkPairs(list);
        }),
      );
      if (searchFailed) return;
      // hatte eine Suche zu wenige Schuhe: aus den anderen auffüllen, damit immer gleich viele angesehen werden
      if (taken < FIRST_SHOES) await checkShoes(FIRST_SHOES - taken);
      shoePasses++;
      showReady();
      const timeLeft = budgetFrom(start);
      // Paar-Fotos von vorne sind selten (Davin: nie von der Seite/oben/hinten): so lange weitere Schuhe prüfen,
      // bis jedes Outfit ein eigenes Paar hat – in Runden, damit nur so viel geprüft wird wie nötig (Kosten).
      // Auch die 3/4-Notlösung zählt: in Lauf v hatte keiner von ~28 Shops ein Paar genau von vorne,
      // weiteres Suchen kostete nur Geld (Davin: Preis runter)
      const rounds = SHOE_MORE_ROUNDS + Number(!okShoeCount());
      let stuck = false;
      for (let r = 0; r < rounds && okShoeCount() < shoeNeed && !searchFailed && !allShown() && timeLeft(); r++) {
        // noch gar kein Paar: die geplante Art hat wohl keine passenden Fotos. Die letzten Runden sehen zuerst andere Arten
        // an, sonst gäbe es gar kein Outfit (Mac-Prüfung 25.12.)
        stuck ||= r >= STUCK_AFTER && !okShoeCount();
        if (stuck) {
          await searchExtraShoes();
          const other = (p: Product) => Number(!shoePieces.some((piece) => piece.type === p.type));
          const list = allShoes().sort((a, b) => other(b) - other(a));
          if (await checkShoes(SHOE_ROUND, list)) continue;
          break;
        }
        // alle Schuhe der Plan-Suchen geprüft und es reicht nicht: erst jetzt die Zusatz-Schuh-Suchen
        if (!(await checkShoes(SHOE_ROUND)) && !((await searchExtraShoes()) && (await checkShoes(SHOE_ROUND)))) break;
      }
      if (okShoeCount() < shoeNeed && !searchFailed) {
        const earlier = (ctx.earlierShoes ?? [])
          .flatMap((p) => shapeFound([p], 'shoes', p.type, request, extraCap))
          .filter((p) => known(p) && shoePieces.some((piece) => formalityGap(p, piece) <= 1))
          .filter((p) => (!shoeWish || meets(p, shoeWish)) && !talked.some((q) => samePiece(p, q)));
        extraShoes.push(...earlier.filter((p) => !allShoes().some((q) => q.id === p.id)));
        await check(nextShoes(earlier, SHOE_ROUND));
      }
      shoeKeys.forEach((k) => settled.add(k));
      showReady();
    };
    const work = [
      clothesDone(),
      Promise.all(clothesSearched).then(async () => {
        // erst wenn alle ersten Runden da sind, steht fest, ob es genug VERSCHIEDENE Teile gibt
        await Promise.all(jobs);
        if (searchFailed) return;
        if (clothesTime()) await distinctRound();
        distinctDone = true;
        showReady();
      }),
      ...(sweep && shoeKeys.length ? [shoeRounds()] : []),
    ];
    // schlägt eine Suche fehl (z. B. Guthaben leer), bricht die Anfrage ab – die frühen Prüfungen nicht unbehandelt lassen
    work.forEach((w) => w.catch(() => {}));
    await searchesDone();
    // (Schuhe nicht: für sie gibt es noch die Zusatz-Suchen)
    const nothingFor = (slot: Slot) => {
      const keys = [...unique.keys()].filter((k) => slotOf(k) === slot);
      return keys.length > 0 && !keys.some((k) => results.get(k)?.length);
    };
    await Promise.all(required.filter(nothingFor).map((slot) => topUps.get(slot)));
    // gibt es ein Pflicht-Teil im Budget gar nicht, wird es kein Outfit: gleich aufhören
    if (request.maxBudget && required.some((slot) => slot !== 'shoes' && nothingFor(slot))) {
      // die laufenden Foto-Runden fangen damit nichts Neues mehr an
      searchFailed = true;
      if (ctx.diag) {
        ctx.diag.tooDear = true;
        ctx.diag.missing = required.filter(nothingFor);
      }
      return [];
    }
    await Promise.race([Promise.all(work), complete]);
    // Nichts kommt doppelt (Davin 24.12.), deshalb fehlt manchmal noch ein Outfit: für jedes fehlende je Bereich das nächste
    // freie Teil ansehen, bis es steht. Vorher wurde es einfach nicht gezeigt
    for (let r = 0; r < MISSING_ROUNDS && showsEarly && sweep && !allShown() && clothesTime(); r++) {
      await Promise.race([Promise.all(topUps.values()), complete]);
      const todo: Product[] = [];
      const taken: Product[] = [];
      lookKeys.forEach((keys, index) => {
        if (shown.some((s) => s.index === index)) return;
        const parts = keys.map((key) => {
          const slot = slotOf(key)!;
          const same = [key, ...unique.keys()].filter((k) => slotOf(k) === slot).flatMap((k) => results.get(k) ?? []);
          const list = slot === 'shoes' ? allShoes() : same;
          const free = otherPieces(list.filter(isOk), used);
          return { slot, free, open: otherPieces(list.filter(isOpen), [...used, ...free, ...todo]) };
        });
        // ein Pflicht-Teil ist gar nicht mehr zu bekommen: für dieses Outfit nichts weiter prüfen
        if (parts.some((p) => required.includes(p.slot) && !p.free.length && !p.open.length)) return;
        // selbst mit den günstigsten freien Teilen zu teuer: nur günstigere ansehen, sonst hilft es nicht (Mac-Prüfung 26.12.)
        const { low, over } = cheapestLook(index, isOk, taken);
        if (over > 0)
          parts.forEach(({ slot, open }) => {
            const lower = open.filter((p) => p.price < (low.get(slot)?.price ?? 0)).sort((a, b) => a.price - b.price);
            todo.push(...lower.slice(0, 2));
          });
        parts.filter((p) => p.free.length < ENOUGH_FREE).forEach((p) => todo.push(...p.open.slice(0, 2)));
      });
      if (!todo.length) break;
      await check(todo);
      showReady();
    }
    if (allShown()) return shown.map((s) => s.outfit);
    // Outfit des Tages: jedes Outfit braucht Schuhe (Regel 6i) – fehlt ein Paar-Foto, weitere Schuhe prüfen
    if (!sweep && shoeKeys.some((k) => okCount(k) < needed.get(k)!) && clothesTime()) await checkShoes(DAILY_SHOES);
    checked = true;
  } else await searchesDone();
  const finalEnv: PhotoEnv = { ...envFrom(verdict, results, extraShoes), checked };
  const { okIds, chosenPhoto, angledOnly, turn } = finalEnv;
  if (provider.id === 'channel3') {
    const clean = cleanFor(finalEnv);
    // ungeprüfte Schuhe der Schuh-Suchen kommen in die Tausch-Liste
    const swapShoes = [...unique.entries()]
      .filter(([, p]) => p.slot === 'shoes')
      .flatMap(([key]) => clean(results.get(key) ?? [], true).filter((p) => !okIds.has(p.id)));
    // Tausch-Liste behält ungeprüfte Teile (sie werden beim Tauschen geprüft); ins Outfit kommen nur geprüfte (s. u.)
    results.forEach((list, key) => results.set(key, clean(list, true)));
    extraShoes.splice(0, extraShoes.length, ...clean([...extraShoes, ...swapShoes], true));
    // Pflicht-Teil ohne erlaubtes Foto? Einmal mit einfachem Suchtext nachsuchen (nur flache Fotos). Genauso für ein Outfit,
    // das noch fehlt: wenn alle seine Teile schon in den anderen stecken, und günstiger, wenn es über dem Budget liegt
    const again = new Map<string, PlanPiece>();
    const taken: Product[] = [];
    lookKeys.forEach((keys, index) => {
      if (shown.some((s) => s.index === index)) return;
      const { low, over } = cheapestLook(index, (p) => okIds.has(p.id), taken);
      const bought = normalized[index].pieces.filter((p) => !p.ownItemId && isRequired(p) && p.slot !== 'shoes');
      bought.filter((p) => !low.has(p.slot)).forEach((p) => again.set(searchKey(p), p));
      // Andere Outfits stehen schon, und für dieses passen die günstigsten Teile nur im Preis, nicht im Stil: auch noch einmal
      // suchen (Davin 29.12.). Liegen sie weit unter dem Budget, fehlen teurere Teile, dann hilft es nicht
      if (over <= (shown.length ? -0.3 * (request.maxBudget || Infinity) : 0)) return;
      // das Teil, das am weitesten über seinem Mindestpreis liegt
      const lower = bought
        .flatMap((p) => ({ p, min: classFloor(p.slot, request) ?? 0, max: Math.floor((low.get(p.slot)?.price ?? 0) - over) }))
        .filter(({ min, max }) => max > min)
        .sort((a, b) => b.max - b.min - (a.max - a.min))[0];
      if (lower) again.set(searchKey(lower.p), { ...lower.p, maxPrice: lower.max, minPrice: lower.min });
    });
    /** wird schon für einen anderen Bereich geprüft: kein Foto zweimal */
    const asked = new Set<string>();
    await runPooled(
      [...unique.entries()]
        // (Schuhe nicht: ein neuer Treffer hätte kein geprüftes Paar-Foto)
        .filter(
          ([key, piece]) =>
            again.has(key) ||
            (isRequired(piece) && piece.slot !== 'shoes' && !(results.get(key) ?? []).some((p) => okIds.has(p.id))),
        )
        .map(([key, piece]): [string, PlanPiece] => [key, again.get(key) ?? piece])
        .map(([key, piece]) => async () => {
          let found: Product[] = [];
          let near: Product[] = [];
          // (findet der einfachere Text nur schon angesehene Teile, zählt zuletzt nur die Art)
          for (const searchNext of moreSearches(piece)) {
            if (near.length) break;
            found = await searchNext();
            near = found.filter((p) => !chosenPhoto.has(p.id) && !asked.has(p.id)).slice(0, 4);
            near.forEach((p) => asked.add(p.id));
            near = await inStock(near);
          }
          // neue Treffer brauchen auch die Foto-Prüfung, sonst dürfen sie nicht ins Outfit
          const verdict = near.length && provider.pickPhotos ? await provider.pickPhotos(near) : null;
          verdict?.forEach((url, id) => {
            if (isAngledFallback(url)) angledOnly.add(id);
            if (url) turn.set(id, turnOf(url));
            chosenPhoto.set(id, url && withoutMark(url));
            if (url) okIds.add(id);
          });
          const more = [...near, ...found.filter((p) => !near.some((n) => n.id === p.id))];
          results.set(key, [
            ...clean(more, true),
            ...(results.get(key) ?? []).filter((p) => !more.some((q) => q.id === p.id)),
          ]);
        }),
      PARALLEL_SEARCHES,
    );
    // zwei Bereiche können dieselben Treffer bekommen haben: jedes geprüfte Teil zeigt überall genau das geprüfte Foto
    results.forEach((list, key) => results.set(key, clean(list, true)));
  }

  /**
   * Unter 70 % vom Budget wird ein Outfit nicht gezeigt. Ausnahme: Es wird nur ein Teil des Outfits gekauft
   * (eigene Teile aus dem Schrank oder ohne die ausgeschlossenen Bereiche), dann sagt der Preis nichts über das ganze Outfit.
   */
  function tooCheap(o: Outfit): boolean {
    if (!o.budget?.low) return false;
    // (oder die Person behält Teile und ändert nur eins)
    const own = o.items.filter((p) => p.source === 'own' || isKept(p));
    if (o.budget.max > CLOTHES_MAX) return !own.some((p) => p.slot === 'accessory');
    return !own.length && !closed.some((s) => s === 'outer' || REQUIRED.includes(s));
  }

  function plannedOf(pieces: PlanPiece[]): Planned {
    return Object.fromEntries(pieces.filter((p) => !p.ownItemId).map((p) => [p.slot, { ...p, calm: !ctx.ownStyle }]));
  }

  function gradeOf(o: Outfit): number {
    return lookGrade(o.items, o.plan ?? {}, request.temperature);
  }

  /**
   * Schlechte Kombination: wird nicht gezeigt (Davin 25.12.: „Lieber keine künstlich erzwungene dritte Kombination als ein
   * schlechtes Outfit“). Was die KI selbst so geplant hat, ist nie ein Fehler. Ein einzelner Bruch reicht nicht: bestCombo
   * nimmt ihn nur, wenn es nichts Besseres gibt, und das Warten darauf kostete Zeit, ohne bessere Outfits zu bringen.
   */
  function isBroken(o: Outfit): boolean {
    return styleBreaks(o.items, o.plan).length > 1 || gradeOf(o) < MIN_GRADE;
  }

  /** Outfits aus den Plänen zusammenstellen (gleiche Regeln für „sofort zeigen“ und den Rest) */
  function assemble(
    list: typeof normalized,
    env: PhotoEnv,
    used: Product[],
    usedTitles: Set<string>,
  ): Outfit[] {
    const { okIds, angledOnly, turn, results, extraShoes, checked } = env;
    /** steckt in keinem anderen Outfit (Davin 24.12.: „nichts soll doppelt kommen“, auch keine Uhr) */
    const isFree = (p: Product) => !used.some((q) => samePiece(p, q));
    const byTurn = (a: Product, b: Product) => (turn.get(a.id) ?? 90) - (turn.get(b.id) ?? 90);
    const slotPool = (slot: Slot) =>
      [...unique.entries()].filter(([, p]) => p.slot === slot).flatMap(([key]) => results.get(key) ?? []);
    const outfits: Outfit[] = [];
    for (const { plan, pieces } of list) {
      const own = pieces.flatMap((p) => (p.ownItemId && ownById.get(p.ownItemId)) || []);
      const options: Partial<Record<Slot, Product[]>> = {};
      const slotsToFill: (ComboSlot & { cheap: ComboSlot['list'] })[] = [];
      let missingRequired = false;
      for (const piece of pieces) {
        if (piece.ownItemId) continue;
        // eigene Preisgrenze dieses Teils (die gemeinsame Suche lief mit der großzügigsten der Gruppe)
        const inCap = (p: Product) => !piece.maxPrice || p.price <= piece.maxPrice;
        const shoes = piece.slot === 'shoes';
        // Live-Teile: ins Outfit nur mit KI-geprüftem Foto
        const usable = (p: Product) => inCap(p) && (!strict || okIds.has(p.id)) && isFree(p);
        const mine = (results.get(searchKey(piece)) ?? []).filter(inCap);
        // andere Suchen für denselben Bereich: falls die eigene leer ist oder ihr Teil schon in einem anderen Outfit steckt
        const others = [...slotPool(piece.slot), ...(shoes ? extraShoes : [])].filter(
          (p, i, all) => inCap(p) && !mine.some((m) => m.id === p.id) && all.findIndex((q) => q.id === p.id) === i,
        );
        const found = mine.some(usable) ? mine : [...mine, ...others];
        const candidates = [
          ...mine.filter(usable).map((p, rank) => ({ p, rank })),
          ...others.filter(usable).map((p) => ({ p, rank: 5 })),
        ].map(({ p, rank }) => ({
          p,
          points:
            pieceScore(p, piece, request, ctx.taste) -
            // drei verschiedene Looks (Davin 25.12.): nicht schon wieder dieselbe Art in derselben Farbe
            (used.some((q) => sameLook(p, q)) ? SAME_AGAIN : 0) -
            // schon im Schrank: nicht unnötig noch einmal empfehlen
            (ctx.wardrobe?.some((q) => sameLook(p, q)) ? ALREADY_OWNED : 0) -
            // Kleidung: Reihenfolge des Shops (passt zum Suchtext der KI); Schuhe: je weiter von vorne, desto besser (Regel 6l)
            (shoes ? Math.min(rank, 5) * 0.1 + (turn.get(p.id) ?? 0) * 0.05 : rank * 0.3),
        }));
        // Schuhe: die 3/4-Notlösung nur, wenn kein Paar von vorne da ist
        // (Stil aus Fotos oder Worten: kein Paar der geplanten Art, z. B. Stiefel)
        const byView = (list: typeof candidates) => [
          list.filter(({ p }) => !angledOnly.has(p.id)),
          list.filter(({ p }) => (turn.get(p.id) ?? 0) < TURNED),
        ];
        const sameKind = ctx.exactStyle ? candidates.filter(({ p }) => p.type === piece.type) : [];
        const best = (shoes && [...byView(sameKind), ...byView(candidates)].find((l) => l.length)) || candidates;
        const ranked = best.sort((a, b) => b.points - a.points).slice(0, 5);
        if (ranked.length) {
          const optional = OPTIONAL_SLOTS.includes(piece.slot) && !piece.must && !isBig(piece);
          const cheap = [...best].sort((a, b) => a.p.price - b.p.price).slice(0, 4);
          slotsToFill.push({ slot: piece.slot, list: ranked, optional, cheap });
        } else {
          if (required.includes(piece.slot)) missingRequired = true;
          // keine Schuhe mit Paar-Foto: trotzdem die Schuh-Auswahl zum Tauschen anbieten
          if (shoes && strict) options.shoes = [...extraShoes];
          continue;
        }
        // eigene Suche zuerst, dann die Schuhe der anderen Suchen (ohne doppelte)
        options[piece.slot] = shoes ? [...mine, ...others] : found;
      }
      if (missingRequired) continue;
      // Beste Kombination statt Teil für Teil (Davin 22.12., Phase 7): Farben, Muster, Leder, Schick, Wetter, Budget
      const max = request.maxBudget;
      const planned = plannedOf(pieces);
      const combine = (list: ComboSlot[]) => [...own, ...bestCombo(list, own, { max, floor: budgetFloor(max) }, planned).items];
      let items = combine(slotsToFill);
      // zu teuer: dazu die günstigsten geprüften Teile jedes Bereichs (Mac-Prüfung 26.12.: das dritte Outfit fehlte, obwohl
      // genug günstige da waren, sie standen nur nicht unter den fünf passendsten)
      if (max && outfitTotal(items) > max)
        items = combine(slotsToFill.map((s) => ({ ...s, list: [...new Set([...s.list.slice(0, 3), ...s.cheap])] })));

      const wantedFor = (slot: Slot) => pieces.find((p) => p.slot === slot)!;
      const allOptions = { ...options };
      const pools: Partial<Record<Slot, Product[]>> = {};
      const overMax = !!max && outfitTotal(items) > max;
      (Object.keys(options) as Slot[]).forEach((slot) => {
        const chosen = items.find((p) => p.slot === slot);
        const rest = items.filter((p) => p.slot !== slot);
        // beim Budget-Anpassen nur Teile mit geprüftem Foto einwechseln, die besten zum Rest des Outfits zuerst;
        // Stilbrüche nur, wenn das Outfit sonst über dem Budget liegt
        const swaps = (options[slot] ?? [])
          .filter((p) => p.id !== chosen?.id && ((!checked && !(strict && slot === 'shoes')) || okIds.has(p.id)))
          .filter(isFree)
          .map((p) => ({ p, fit: fitsWith(p, rest, planned) }))
          .filter(({ fit }) => overMax || fit > -3)
          // wie gut es zum Plan passt, zählt auch hier (Davin 25.12.: gleicher Stil); der Preis kommt gleich in fitToBudget
          .map(({ p, fit }) => ({ p, points: fit + pieceScore(p, { ...wantedFor(slot), aimPrice: null }, request, ctx.taste) }))
          .sort((a, b) => Number(angledOnly.has(a.p.id)) - Number(angledOnly.has(b.p.id)) || b.points - a.points)
          .map(({ p }) => p);
        pools[slot] = [...(chosen ? [chosen] : []), ...swaps];
      });
      const fitted = fitToBudget(items, pools, request, [...wishedSlots, ...own.map((p) => p.slot)]);
      const finalItems = sortItems(fitted.items);
      if (!completeLook(finalItems, closed)) continue;
      used.push(...finalItems.filter((p) => p.source !== 'own' && !isKept(p)));
      // Alternativen ohne die gewählten Teile (Teile mit geprüftem Foto zuerst)
      (Object.keys(pools) as Slot[]).forEach((slot) => {
        // stark gedrehte Paare stehen ungeprüft dabei: „Weitere Schuhe prüfen“ zeigt sie, wenn es sonst zu wenig findet
        const turned = slot === 'shoes' ? turnedPairs.filter((p) => !gone.has(p.id)) : [];
        const all = [...(allOptions[slot] ?? []).filter((p) => !isTurnedPair(p)), ...turned];
        // Schuhe zum Tauschen: Paare von vorne zuerst, dann die 3/4-Notlösung, dann ungeprüfte
        const rank = (p: Product) => (slot !== 'shoes' ? 0 : !okIds.has(p.id) ? 2 : angledOnly.has(p.id) ? 1 : 0);
        options[slot] = all
          .filter((p, i) => !finalItems.some((f) => f.id === p.id) && all.findIndex((q) => q.id === p.id) === i)
          .sort((a, b) => rank(a) - rank(b) || (slot === 'shoes' && rank(a) < 2 ? byTurn(a, b) : 0))
          .slice(0, slot === 'shoes' ? SHOE_OPTIONS : OPTIONS_PER_SLOT);
      });

      // behaltene Teile bringen ihre Tausch-Liste mit und dürfen in allen drei Outfits stecken (samePiece.ts)
      const kept = finalItems.filter(isKept);
      const from = kept.map((p) => ctx.shown!.find((o) => o.items.includes(p))!);
      kept.forEach(({ slot }, i) => (options[slot] = from[i].options?.[slot]));
      const fallback = describeOutfit(finalItems, request, locale);
      let title = ctx.usePlanText && planTextFits(plan.title, finalItems) ? plan.title!.trim() : fallback.title;
      // gleicher Stil zweimal? Dann das Schuhmodell dazuschreiben, z. B. "Old Money Look · Loafer"
      const shoes = finalItems.find((p) => p.slot === 'shoes');
      if (usedTitles.has(title) && shoes) title = `${title} · ${GARMENTS[shoes.type].name[locale].split(' / ')[0]}`;
      usedTitles.add(title);
      outfits.push({
        id: newId('outfit'),
        title,
        description:
          ctx.usePlanText && planTextFits(plan.description, finalItems) ? plan.description!.trim() : fallback.description,
        items: finalItems,
        createdAt: Date.now(),
        request: kept.length ? { ...request, ownItemIds: [...(request.ownItemIds ?? []), ...kept.map((p) => p.id)] } : request,
        generatedBy: ctx.generatedBy,
        options,
        budget: fitted.budget,
        plan: Object.fromEntries([
          ...kept.flatMap(({ slot }, i) => (from[i].plan?.[slot] ? [[slot, from[i].plan[slot]]] : [])),
          ...pieces.filter((p) => !p.ownItemId).map(({ slot, type, query }) => [slot, { type, query }]),
        ]),
      });
    }
    return outfits;
  }

  // schon gezeigte Outfits bleiben genau so; die anderen nehmen andere Teile
  const assembleStart = Date.now();
  const looks = normalized
    .filter((_, i) => !shown.some((o) => o.index === i))
    .map((look) => ({ look, outfit: assemble([look], finalEnv, used, usedTitles).at(0) }));
  const affordable = (o: Outfit) => (!o.budget || o.budget.ok) && !tooCheap(o);
  const fits = (o?: Outfit): o is Outfit => !!o && affordable(o) && !isBroken(o);
  const missing = looks.filter((l) => !fits(l.outfit));
  if (missing.length) {
    // Notlösung (Davin 24.12.: „Ja, nur als Notlösung“): fehlt sonst ein Outfit, dürfen auch stark gedrehte Paare hinein
    const good = [...shown.map((o) => o.outfit), ...looks.flatMap((l) => (fits(l.outfit) ? l.outfit : []))];
    const photoOf = (p: Product) => provider.turnedPhoto!(p)!;
    turnedPairs.sort((a, b) => turnOf(photoOf(a)) - turnOf(photoOf(b)));
    const last = await inStock(otherPieces(turnedPairs, boughtIn(good)).slice(0, SHOE_ROUND));
    last.forEach((p) => {
      const url = photoOf(p);
      okIds.add(p.id);
      angledOnly.add(p.id);
      turn.set(p.id, turnOf(url));
      extraShoes.push({ ...p, imageUrl: withoutMark(url), photoOk: true });
    });
    for (const l of missing) {
      const outfit = assemble([l.look], finalEnv, boughtIn(good), new Set(good.map((o) => o.title))).at(0);
      if (!fits(outfit)) continue;
      l.outfit = outfit;
      good.push(outfit);
    }
  }
  const outfits = [...shown.map((o) => o.outfit), ...looks.flatMap((l) => l.outfit ?? [])];
  ctx.trace?.steps.push({ step: 'assembly', ms: Date.now() - assembleStart, ok: true });

  // Budget ist hart (Davin 21.12. und 26.12.): Outfits über dem Budget kommen nie, auch wenn dann keins übrig bleibt.
  // Weit unter dem Budget (unter 70 %) ist genauso falsch (Davin 22.12.: „für 400.000 € kein Outfit für 10.000 €“)
  // Gibt es nur schlechte Kombinationen, ist die beste davon besser als gar kein Outfit
  const within = outfits.some(fits)
    ? outfits.filter(fits)
    : outfits.filter(affordable).sort((a, b) => gradeOf(b) - gradeOf(a)).slice(0, 1);
  if (ctx.diag && !within.length) {
    ctx.diag.tooCheap = Math.max(0, ...outfits.filter(tooCheap).map((o) => o.budget!.total));
    const dear = outfits.filter((o) => o.budget && !o.budget.ok);
    const good = dear.filter((o) => !isBroken(o));
    if (dear.length) ctx.diag.cheapest = Math.min(...(good.length ? good : dear).map((o) => o.budget!.total));
    const pool = [...extraShoes, ...[...results.values()].flat()].filter((p) => !strict || okIds.has(p.id));
    const own = normalized.flatMap((l) => l.pieces.filter((p) => p.ownItemId));
    ctx.diag.missing = required.filter((slot) => ![...own, ...pool].some((p) => p.slot === slot));
    // auch wenn es ein Pflicht-Teil zu diesem Preis gar nicht gibt
    const none = (slot: Slot) =>
      !normalized.some((l) => l.pieces.some((p) => p.slot === slot && results.get(searchKey(p))?.length));
    ctx.diag.tooDear = outfits.length > 0 || (!!request.maxBudget && ctx.diag.missing.some(none));
  }
  if (ctx.diag && within.length < normalized.length) {
    const ok = [...extraShoes, ...[...results.values()].flat()].filter((p) => !strict || okIds.has(p.id));
    const dear = outfits.some((o) => o.budget && !o.budget.ok);
    ctx.diag.fewPieces =
      // … oder die übrigen Teile hätten kein gutes Outfit ergeben
      outfits.some((o) => affordable(o) && isBroken(o)) ||
      [...required, ...(lead ? [lead.slot] : [])].some(
        (slot) =>
          otherPieces(ok.filter((p) => p.slot === slot)).length <
          normalized.filter((l) => l.pieces.some((p) => p.slot === slot && !p.ownItemId)).length,
      ) ||
      !dear;
    // genug Teile, aber zusammen zu teuer
    ctx.diag.fewBudget = !ctx.diag.fewPieces;
  }
  return within.slice(0, 3);
}

/** mehr Suchen macht eine Outfit-Anfrage nie (sonst sind es etwa 12) */
const MOST_SEARCHES = 40;

/**
 * Das Budget wird nie überschritten (Davin 26.12.: „Wenn kein passendes Outfit innerhalb des Budgets möglich ist, soll
 * keines angezeigt werden“, das ersetzt das nächstgünstige Outfit vom 25.12.). Gibt es das im Chat verlangte Teil im
 * Budget nicht genau so, kommt das ähnlichste dieser Art (die App schreibt das dazu). Genauso, wenn für den Winter keine
 * Jacke zu finden ist: dann ohne. Ohne neuen KI-Aufruf.
 */
export async function fulfillInBudget(plans: OutfitPlan[], context: FulfillContext): Promise<Outfit[]> {
  const diag = context.diag ?? emptyDiag();
  const { provider, only } = sparingSearches(context.provider, MOST_SEARCHES);
  const ctx = { ...context, provider, diag };
  let outfits = await fulfillPlans(plans, ctx);
  const wished = plans.flatMap((plan) => plan.pieces.filter((p) => p.must).map((p) => p.slot));
  const onlyJacket = () => !outfits.length && diag.missing?.join() === 'outer' && !wished.includes('outer');
  const again = (more: Pick<FulfillContext, 'looseWish' | 'withoutJacket'>) => {
    // was schon da ist, reicht: neu gesucht wird nur, was fehlt
    only(diag.missing?.length ? diag.missing : null);
    diag.missing = diag.tooDear = diag.fewPieces = diag.fewBudget = undefined;
    return fulfillPlans(plans, { ...ctx, ...more });
  };
  // Suche oder Foto-Prüfung nicht erreichbar, oder alles zu billig: am Wunsch liegt es dann nicht
  const reason = emptyReason(diag);
  const down = reason === 'search' || (reason === 'photos' && !diag.tooDear);
  // … genauso, wenn es genau so nur über dem Budget geht: dann steht das da, statt etwas anderes zu zeigen
  const looseWish = !outfits.length && !!wished.length && !onlyJacket() && !diag.tooCheap && !diag.cheapest && !down;
  if (looseWish) outfits = await again({ looseWish });
  if (onlyJacket()) outfits = await again({ looseWish, withoutJacket: true });
  return outfits;
}
