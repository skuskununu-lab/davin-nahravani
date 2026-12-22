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
import type { Trace } from '@/services/timing';
import type { GarmentType, Locale, Outfit, OutfitRequest, Product, Slot } from '@/services/types';
import { colorsClash } from '@/utils/colorHarmony';

import { fitToBudget, hardItemCap, slotCap, slotFloor } from './budget';
import { NOT_A_WATCH, watchCap, watchFloor } from './watches';
import {
  isAngledFallback,
  priceFloorStep,
  priceStep,
  ProductSourceError,
  turnOf,
  withoutMark,
  type ProductProvider,
} from './types';
import { breaksFabric, byFabric, byPlannedColor, colorsInText, hitsNoGoColor, showsColor } from './userRules';

const REQUIRED: Slot[] = ['top', 'bottom', 'shoes'];
// Schuh-Suchen liefern manchmal Zubehör (z. B. Wildleder-Handschuhe) – das sind keine Schuhe
const NOT_SHOES =
  /handschuh|glove|socke|\bsocks?\b|schnürsenkel|shoelace|einlegesohle|insole|schuhcreme|schuhpflege|shoe ?care|schuhspanner|shoe ?tree|schuhanzieher|shoe ?horn|t-?shirt|\bshirt|hemd|\bhose\b|trousers|\bjacke|jacket|mütze|tasche|\bbag\b/i;
// Suchen liefern manchmal Teile einer anderen Art (z. B. eine Hose bei der Jacken-Suche) – die gehören nicht in diesen Bereich
export const WRONG_KIND: Partial<Record<Slot, RegExp>> = {
  shoes: NOT_SHOES,
  // deutsche Wörter auch am Wortende (z. B. „Chinohose“, „Strickjacke“, „Minirock“)
  outer:
    /hosen?\b|trousers|\bpants\b|jeans|shorts|rock\b|skirt|schuhe?\b|sneaker|\bboots?\b|stiefel|loafer|t-?shirt|hemd\b|socke|\bsocks?\b|mütze|tasche|\bbag\b|gürtel|\bbelt\b/i,
  top: /hosen?\b|trousers|\bpants\b|jeans|shorts|rock\b|skirt|schuhe?\b|sneaker|\bboots?\b|stiefel|loafer|mantel\b|\bcoat\b|socke|\bsocks?\b|tasche|\bbag\b|gürtel|\bbelt\b/i,
  bottom:
    /jacke\b|jacket|mantel\b|\bcoat\b|blazer|shirt\b|hemd\b|bluse\b|pullover|sweater|hoodie|strick(?!hose)|schuhe?\b|sneaker|\bboots?\b|stiefel|loafer|socke|\bsocks?\b|tasche|\bbag\b|gürtel|\bbelt\b/i,
};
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
// Davin 21.12. abends: weniger Suchen → 2 zusätzliche Schuh-Suchen, und die nur, wenn die Schuhe des Plans nicht reichen
const EXTRA_SHOE_SEARCHES = 2;
const SHOE_OPTIONS = 150;
/**
 * Schuhe zuerst prüfen (Davin 21.12. abends, S1): 8 Schuhe aus den Schuh-Suchen des Plans.
 * Vorher waren es bis zu 24 Schuhe mit je 4 Fotos (≈ 80 % der Kosten einer Anfrage), gebraucht werden nur 3 Paare.
 */
const FIRST_SHOES = 8;
/** fehlen danach noch Paare: automatisch weitere Runden mit je so vielen Schuhen (nie ein schlechtes Paar nehmen) */
const SHOE_MORE_ROUNDS = 4;
const SHOE_ROUND = 4;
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
  /** Outfit 1 zuerst: wird mit dem ersten fertigen, geprüften Outfit aufgerufen, bevor die anderen fertig sind */
  onOutfit?: (first: Outfit[]) => void;
  /** wird gefüllt mit den Outfits, die über dem Budget lagen (nie anzeigen – nur nach „Budget +10 %?“) */
  overBudget?: Outfit[];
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
): Product[] {
  const shaped = found
    .map((p) => ({ ...p, slot, type, forGender: request.gender }))
    .filter((p) => fitsAudience(p, request.gender) && (!maxPrice || p.price <= maxPrice))
    .filter((p) => !(type === 'watch' ? NOT_A_WATCH : WRONG_KIND[slot])?.test(`${p.name.de} ${p.name.en}`))
    // Vorgaben der Person sind hart (Davin 21.12.): nie eine No-Go-Farbe, Kleidung nur aus den gewählten Stoffen
    .filter((p) => !hitsNoGoColor(p, request.preferences?.avoidColors) && !breaksFabric(p, request.fabrics));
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
  const pieces: PlanPiece[] = [...bySlot.values()].map((piece) => {
    const watch = piece.type === 'watch';
    const caps = [piece.maxPrice, watch ? watchCap(ctx.request) : slotCap(piece.slot, buySlots, ctx.request), hard].filter(
      (v): v is number => typeof v === 'number' && v > 0,
    );
    const maxPrice = caps.length ? Math.floor(Math.min(...caps)) : null;
    // Budget nutzen (Davin 21.12.): Mindestpreis je Teil, damit bei 3.000 € keine 30-€-Teile kommen
    const minPrice = watch ? watchFloor(ctx.request) : slotFloor(piece.slot, buySlots, ctx.request);
    return { ...piece, maxPrice, minPrice: minPrice && (!maxPrice || minPrice < maxPrice) ? minPrice : null };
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

  // gleiche Suchen nur einmal ausführen (spart Guthaben, Davin 21.12.: ca. 10 statt 13 Suchen):
  // gleicher Text (ohne Groß/Klein und doppelte Leerzeichen) und gleiche Preisstufe = eine Suche
  // (Channel3 bekommt ohnehin nur die Preisstufe; genau gefiltert wird danach je Teil)
  const searchKey = (p: PlanPiece) =>
    `${request.gender}|${p.slot}|${p.type}|${p.query.trim().toLowerCase().replace(/\s+/g, ' ')}|${
      p.maxPrice ? (priceStep(p.maxPrice) ?? p.maxPrice) : ''
    }|${p.minPrice ? (priceFloorStep(p.minPrice) ?? '') : ''}`;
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

  const results = new Map<string, Product[]>();
  const search = async (piece: PlanPiece, text: string) => {
    try {
      const found = await provider.search({
        gender: request.gender,
        slot: piece.slot,
        type: piece.type,
        text,
        maxPrice: piece.maxPrice,
        minPrice: piece.minPrice ?? null,
        tier: request.budget,
        styles: request.styles,
        limit: 30,
      });
      // gewünschter Stoff zuerst (shapeFound), darin die geplante Farbe zuerst
      return byFabric(byPlannedColor(shapeFound(found, piece.slot, piece.type, request, piece.maxPrice), text), request.fabrics);
    } catch (error) {
      // Schlüssel falsch / Guthaben leer → ganz abbrechen, sonst nur dieses Teil leer lassen
      if (error instanceof ProductSourceError && (error.reason === 'auth' || error.reason === 'credits')) throw error;
      console.warn('[fulfill] search failed', piece.query, error);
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
  const mainSearches = [...unique.entries()].map(([key, piece]) => async () => {
    try {
      await searchOne(key, piece);
    } catch (error) {
      searchFailed = true;
      throw error;
    } finally {
      searched.get(key)?.finish();
    }
  });
  const searchOne = async (key: string, piece: PlanPiece) => {
    let found = await search(piece, piece.query);
    // nichts in der Preisklasse des Budgets: einmal ohne Mindestpreis (lieber günstiger als gar kein Teil)
    // (eine Uhr nicht: lieber keine als eine, die nicht zum Rest passt)
    if (!found.length && piece.minPrice && piece.type !== 'watch')
      found = await search({ ...piece, minPrice: null }, piece.query);
    if (!found.length && REQUIRED.includes(piece.slot)) {
      // zweiter Versuch mit einfacherem Suchtext
      const simple = `${request.gender === 'men' ? 'Herren' : 'Damen'} ${GARMENTS[piece.type].name.de.split(' / ')[0]}`;
      found = await search(piece, simple);
    }
    results.set(key, found);
  };

  // Schuhe: reichen die Schuhe der Plan-Suchen nicht für ein geprüftes Paar je Outfit, kommen bis zu 2 weitere
  // Schuh-Suchen dazu (andere Arten, passend zum Anlass) – nur dann (Davin 21.12. abends: weniger Suchen)
  const shoePieces = [...unique.values()].filter((p) => p.slot === 'shoes');
  const extraShoes: Product[] = [];
  const caps = shoePieces.map((p) => p.maxPrice).filter((v): v is number => typeof v === 'number' && v > 0);
  const prefix = request.gender === 'men' ? 'Herren' : 'Damen';
  const planned = new Set(shoePieces.map((p) => p.query.trim().toLowerCase()));
  const extraTypes =
    shoePieces.length && ctx.extraShoes !== false
      ? shoeKinds(request)
          .filter(([, text]) => !planned.has(`${prefix} ${text}`.toLowerCase()))
          .slice(0, EXTRA_SHOE_SEARCHES)
      : [];
  const extraCap = caps.length ? Math.max(...caps) : null;
  let extrasSearched = !extraTypes.length;
  /** die Zusatz-Schuh-Suchen, nur bei Bedarf (einmal); true = neue Schuhe dazugekommen */
  const searchExtraShoes = async () => {
    if (extrasSearched) return false;
    extrasSearched = true;
    const found = await Promise.all(
      extraTypes.map(([type, text]) =>
        search({ slot: 'shoes', type, query: '', maxPrice: extraCap, ownItemId: null }, `${prefix} ${text}`),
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
  const okIds = new Set<string>();
  const chosenPhoto = new Map<string, string | null>();
  /** Schuhe, die nur ein 3/4-Foto haben (Notlösung, s. ANGLED_FALLBACK): kommen nach den Paaren von vorne */
  const angledOnly = new Set<string>();
  /** Drehung der Schuh-Fotos in Grad: je weiter von vorne, desto besser (Regel 6l) */
  const turn = new Map<string, number>();
  let checked = false;
  // Ausgelegt zeigt nie ein Model und Schuhe nur von vorne als Paar (Regeln 6d, 6j, 6k):
  // Im Outfit stehen NUR Teile, deren Foto die KI-Prüfung durchgelassen hat. Ist die Prüfung nicht
  // erreichbar, gibt es lieber weniger Teile als falsche Fotos (die Shop-Markierung „flach“ ist unzuverlässig).
  // In der Tausch-Liste dürfen ungeprüfte Teile stehen; sie werden beim Tauschen geprüft.
  const strict = provider.id === 'channel3';
  // Hat die Person selbst gewählt, welche Teile sie braucht, sind nur diese Pflicht.
  // Jedes Outfit ist vollständig, mit Schuhen als geprüftem Paar (Davin 21.12. abends: nie ein Outfit ohne Schuhe,
  // nie etwas Unpassendes auffüllen – dann lieber weniger Outfits)
  const required = REQUIRED.filter((s) => !request.slots?.length || request.slots.includes(s));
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
   * Outfit 1 zuerst (Davin 21.12. abends): sobald alle Teile von Outfit 1 geprüft sind und es vollständig im Budget ist,
   * wird es gezeigt – Outfits 2 und 3 kommen danach. Gleiche Pläne, gleiche Prüfungen: keine Extra-Kosten.
   * Das gezeigte Outfit 1 bleibt danach genau so (die anderen Outfits nehmen andere Teile).
   */
  let early: Outfit | null = null;
  if (provider.pickPhotos) {
    const verdict = new Map<string, string | null>();
    const needed = new Map<string, number>();
    normalized.forEach(({ pieces }) =>
      pieces.filter((p) => !p.ownItemId).forEach((p) => needed.set(searchKey(p), (needed.get(searchKey(p)) ?? 0) + 1)),
    );
    const okCount = (key: string) => (results.get(key) ?? []).filter((p) => typeof verdict.get(p.id) === 'string').length;
    const slotOf = (key: string) => unique.get(key)?.slot;
    const tryEarly = () => {
      if (early || searchFailed || !ctx.onOutfit || !strict || normalized.length < 2) return;
      const env = envFrom(verdict, results, extraShoes);
      const clean = cleanFor(env);
      env.results = new Map([...results].map(([k, list]) => [k, clean(list, true)]));
      env.extraShoes = clean(extraShoes, true);
      // Schuhe: geprüfte Paare aller Schuh-Suchen stehen jedem Schuh-Teil zur Wahl (wie unten bei fehlenden Schuhen)
      const okExtra = clean(allShoes(), true).filter((p) => env.okIds.has(p.id));
      [...unique.keys()]
        .filter((k) => slotOf(k) === 'shoes')
        .forEach((k) => {
          const list = env.results.get(k) ?? [];
          env.results.set(k, [...list, ...okExtra.filter((p) => !list.some((q) => q.id === p.id))]);
        });
      const [first] = assemble(normalized.slice(0, 1), env, new Set(), new Set());
      if (!first || (first.budget && !first.budget.ok)) return;
      early = first;
      ctx.onOutfit([first]);
    };
    // Beim Tauschen sollen sehr viele Schuhe zur Wahl stehen (Davin, 16.12.), und nur wenige Shop-Fotos zeigen das Paar
    // von vorne → alle Schuhe aller Schuh-Suchen vorab prüfen (läuft gleichzeitig mit der Kleidung, spart Zeit).
    // Outfit des Tages (ohne Extra-Schuhe): Schuhe wie Kleidung prüfen, nur bei Bedarf mehr.
    const sweep = ctx.extraShoes !== false;
    // Teile, die gerade geprüft werden (zwei gleichzeitige Runden prüfen nichts doppelt)
    const inFlight = new Set<string>();
    const round = async (extra: number, keys: string[], skip?: Set<string>) => {
      const todo: Product[] = [];
      keys.forEach((key) => {
        const n = needed.get(key) ?? 0;
        if (okCount(key) >= n) return;
        (results.get(key) ?? [])
          .filter((p) => !verdict.has(p.id) && !skip?.has(p.id) && !todo.some((t) => t.id === p.id))
          // Schuhe: mehr prüfen, viele Shops zeigen nur einen Schuh (wir brauchen ein Paar-Foto)
          .slice(0, n - okCount(key) + extra + (slotOf(key) === 'shoes' ? 3 : 0))
          .forEach((p) => todo.push(p));
      });
      todo.forEach((p) => inFlight.add(p.id));
      if (!todo.length) return;
      const found = await provider.pickPhotos!(todo);
      found?.forEach((url, id) => verdict.set(id, url));
      tryEarly();
    };
    // Schuhe der Plan-Suchen zuerst (passen zum Stil des Outfits), abwechselnd aus jeder Suche, dann die Zusatz-Suchen
    const allShoes = () => {
      const all = [
        ...interleave([...unique.keys()].filter((k) => slotOf(k) === 'shoes').map((k) => results.get(k) ?? [])),
        ...extraShoes,
      ];
      return all.filter((p, i) => all.findIndex((q) => q.id === p.id) === i);
    };
    /** prüft bis zu `limit` noch ungeprüfte Schuhe; gibt zurück, wie viele es waren */
    const checkShoes = async (limit: number) => {
      const pool = allShoes()
        .filter((p) => !verdict.has(p.id))
        .slice(0, limit);
      const found = pool.length ? await provider.pickPhotos!(pool) : null;
      found?.forEach((url, id) => verdict.set(id, url));
      tryEarly();
      return found ? pool.length : 0;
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
        const ok = new Set(list.filter((p) => typeof verdict.get(p.id) === 'string').map((p) => p.id));
        if (ok.size >= want) return;
        list
          .filter((p, i) => !verdict.has(p.id) && list.findIndex((q) => q.id === p.id) === i)
          .filter((p) => !inFlight.has(p.id) && !todo.some((t) => t.id === p.id))
          .slice(0, (want - ok.size) * 2)
          .forEach((p) => todo.push(p));
      });
      if (!todo.length) return;
      const found = await provider.pickPhotos!(todo);
      found?.forEach((url, id) => verdict.set(id, url));
      tryEarly();
    };
    const clothesKeys = [...needed.keys()].filter((k) => !sweep || slotOf(k) !== 'shoes');
    // Zeitgrenze (Davin 22:48: in Sekunden fertig, nie Minuten): weitere Prüf-Runden nur, solange Zeit ist
    const budgetFrom = (start: number) => () => Date.now() - start < PHOTO_BUDGET_MS;
    // Outfit 1 zuerst: seine Teile in einer eigenen Prüfung (läuft gleichzeitig, ist aber nicht von den anderen abhängig)
    const firstKeys = new Set(
      ctx.onOutfit ? (normalized[0]?.pieces ?? []).filter((p) => !p.ownItemId).map((p) => searchKey(p)) : [],
    );
    const firstClothes = clothesKeys.filter((k) => firstKeys.has(k));
    const okShoeCount = () => allShoes().filter((p) => typeof verdict.get(p.id) === 'string').length;
    // Live-Test 21.12.: Outfit 1 wartete auf die zweite Prüf-Runde aller Outfits → fehlt Outfit 1 noch ein geprüftes
    // Teil, wird es sofort nachgeprüft (diese Teile wären danach ohnehin dran: keine Extra-Kosten).
    // Start, sobald die Suchen von Outfit 1 fertig sind (nicht erst, wenn alle Suchen fertig sind).
    const firstRound = whenSearched(firstClothes).then(async () => {
      if (searchFailed) return;
      const firstLeft = budgetFrom(Date.now());
      await round(1, firstClothes);
      if (!early && !searchFailed && firstClothes.some((k) => okCount(k) < 1) && firstLeft()) await round(2, firstClothes);
    });
    // dasselbe bei den Schuhen: sobald alle Schuh-Suchen fertig sind, die ersten 8 prüfen (dieselben 8 wie bisher:
    // die Zusatz-Schuhe kommen erst später); noch kein geprüftes Paar → gleich die nächsten 4 (statt später)
    const firstShoes = sweep
      ? whenSearched([...unique.keys()].filter((k) => slotOf(k) === 'shoes')).then(async () => {
          if (searchFailed) return;
          const shoesLeft = budgetFrom(Date.now());
          await checkShoes(FIRST_SHOES);
          if (!early && !searchFailed && ctx.onOutfit && !okShoeCount() && shoesLeft()) await checkShoes(SHOE_ROUND);
        })
      : null;
    // schlägt eine Suche fehl (z. B. Guthaben leer), bricht die Anfrage ab – die frühen Prüfungen nicht unbehandelt lassen
    firstRound.catch(() => {});
    firstShoes?.catch(() => {});
    await searchesDone();
    const photoStart = Date.now();
    const timeLeft = budgetFrom(photoStart);
    // was Outfit 1 schon prüft (oder geprüft hat), prüfen die anderen nicht noch einmal
    const firstTodo = new Set(inFlight);
    await Promise.all([
      firstRound,
      round(
        1,
        clothesKeys.filter((k) => !firstKeys.has(k)),
        firstTodo,
      ),
      firstShoes,
    ]);
    if (timeLeft()) await Promise.all([round(2, clothesKeys), distinctRound()]);
    // Jedes Outfit braucht Schuhe (Regel 6i): fehlen noch Schuhe mit Paar-Foto, weitere Schuhe prüfen
    const missingShoes = () => [...needed.keys()].filter((k) => slotOf(k) === 'shoes' && okCount(k) < needed.get(k)!);
    if (missingShoes().length && !sweep && timeLeft()) await checkShoes(DAILY_SHOES);
    // Paar-Fotos von vorne sind selten (Davin: nie von der Seite/oben/hinten): so lange weitere Schuhe prüfen,
    // bis jedes Outfit ein eigenes Paar hat – in Runden, damit nur so viel geprüft wird wie nötig (Kosten)
    if (sweep) {
      const shoeNeed = [...needed.entries()].filter(([k]) => slotOf(k) === 'shoes').reduce((n, [, c]) => n + c, 0);
      // auch die 3/4-Notlösung zählt: in Lauf v hatte keiner von ~28 Shops ein Paar genau von vorne,
      // weiteres Suchen kostete nur Geld (Davin: Preis runter)
      for (let r = 0; r < SHOE_MORE_ROUNDS && okShoeCount() < shoeNeed && timeLeft(); r++) {
        // alle Schuhe der Plan-Suchen geprüft und es reicht nicht: erst jetzt die Zusatz-Schuh-Suchen
        if (!(await checkShoes(SHOE_ROUND)) && !((await searchExtraShoes()) && (await checkShoes(SHOE_ROUND)))) break;
      }
    }
    const shoeKeys = missingShoes();
    if (shoeKeys.length) {
      const all = [
        ...[...unique.keys()].filter((k) => slotOf(k) === 'shoes').flatMap((k) => results.get(k) ?? []),
        ...extraShoes,
      ];
      const okShoes = all.filter((p, i) => typeof verdict.get(p.id) === 'string' && all.findIndex((q) => q.id === p.id) === i);
      shoeKeys.forEach((k) => {
        const list = results.get(k) ?? [];
        results.set(k, [...list, ...okShoes.filter((p) => !list.some((q) => q.id === p.id))]);
      });
    }
    verdict.forEach((url, id) => url && okIds.add(id));
    checked = true;
    verdict.forEach((url, id) => {
      if (isAngledFallback(url)) angledOnly.add(id);
      if (url) turn.set(id, turnOf(url));
      chosenPhoto.set(id, url && withoutMark(url));
    });
  } else await searchesDone();
  const finalEnv: PhotoEnv = { okIds, chosenPhoto, angledOnly, turn, results, extraShoes, checked };
  if (provider.id === 'channel3') {
    const clean = cleanFor(finalEnv);
    // ungeprüfte Schuhe der Schuh-Suchen kommen in die Tausch-Liste
    const swapShoes = [...unique.entries()]
      .filter(([, p]) => p.slot === 'shoes')
      .flatMap(([key]) => clean(results.get(key) ?? [], true).filter((p) => !okIds.has(p.id)));
    // Tausch-Liste behält ungeprüfte Teile (sie werden beim Tauschen geprüft); ins Outfit kommen nur geprüfte (s. u.)
    results.forEach((list, key) => results.set(key, clean(list, true)));
    extraShoes.splice(0, extraShoes.length, ...clean([...extraShoes, ...swapShoes], true));
    // Pflicht-Teil ohne erlaubtes Foto? Einmal mit einfachem Suchtext nachsuchen (nur flache Fotos)
    await runPooled(
      [...unique.entries()]
        // (Schuhe nicht: ein neuer Treffer hätte kein geprüftes Paar-Foto)
        .filter(
          ([key, piece]) =>
            REQUIRED.includes(piece.slot) && piece.slot !== 'shoes' && !(results.get(key) ?? []).some((p) => okIds.has(p.id)),
        )
        .map(([key, piece]) => async () => {
          const simple = `${request.gender === 'men' ? 'Herren' : 'Damen'} ${GARMENTS[piece.type].name.de.split(' / ')[0]}`;
          if (simple === piece.query) return;
          const found = await search(piece, simple);
          // neue Treffer brauchen auch die Foto-Prüfung, sonst dürfen sie nicht ins Outfit
          const verdict = found.length && provider.pickPhotos ? await provider.pickPhotos(found.slice(0, 4)) : null;
          verdict?.forEach((url, id) => {
            if (isAngledFallback(url)) angledOnly.add(id);
            if (url) turn.set(id, turnOf(url));
            chosenPhoto.set(id, url && withoutMark(url));
            if (url) okIds.add(id);
          });
          results.set(key, [...clean(found, true), ...(results.get(key) ?? [])]);
        }),
      PARALLEL_SEARCHES,
    );
  }

  /** Outfits aus den Plänen zusammenstellen (gleiche Regeln für „Outfit 1 zuerst“ und den Rest) */
  function assemble(list: typeof normalized, env: PhotoEnv, usedIds: Set<string>, usedTitles: Set<string>): Outfit[] {
    const { okIds, angledOnly, turn, results, extraShoes, checked } = env;
    const byTurn = (a: Product, b: Product) => (turn.get(a.id) ?? 90) - (turn.get(b.id) ?? 90);
    const slotPool = (slot: Slot) =>
      [...unique.entries()].filter(([, p]) => p.slot === slot).flatMap(([key]) => results.get(key) ?? []);
    const outfits: Outfit[] = [];
    for (const { plan, pieces } of list) {
      const items: Product[] = [];
      const options: Partial<Record<Slot, Product[]>> = {};
      let missingRequired = false;
      for (const piece of pieces) {
        if (piece.ownItemId) {
          const own = ownById.get(piece.ownItemId);
          if (own) items.push(own);
          continue;
        }
        // eigene Preisgrenze dieses Teils (die gemeinsame Suche lief mit der großzügigsten der Gruppe)
        const inCap = (p: Product) => !piece.maxPrice || p.price <= piece.maxPrice;
        let found = (results.get(searchKey(piece)) ?? []).filter((p) => inCap(p) && !items.some((i) => i.id === p.id));
        // Suche leer (z. B. kurz überlastet)? Dann Treffer anderer Suchen für denselben Bereich nehmen – kostet nichts extra
        if (!found.some((p) => !strict || okIds.has(p.id)))
          found = [...found, ...slotPool(piece.slot)].filter(
            (p, i, all) => inCap(p) && !items.some((x) => x.id === p.id) && all.findIndex((q) => q.id === p.id) === i,
          );
        // Live-Teile: ins Outfit nur mit KI-geprüftem Foto
        const usable = strict ? found.filter((p) => okIds.has(p.id)) : found;
        // lieber ein anderes geprüftes Teil aus einer anderen Suche für denselben Bereich als dasselbe Teil zweimal
        const fresh = slotPool(piece.slot)
          .filter((p) => inCap(p) && (!strict || okIds.has(p.id)) && !usedIds.has(p.id) && !items.some((i) => i.id === p.id))
          .sort((a, b) => Number(b.type === piece.type) - Number(a.type === piece.type));
        // Schuhe: zuerst ein Paar von vorne (auch aus einer anderen Suche), die 3/4-Notlösung nur wenn keins da ist
        // je weiter von vorne, desto besser (Regel 6l); bei ähnlichem Winkel (±10°) die eigene Suche zuerst
        // Kleidung: unter den ersten 3 Treffern eins nehmen, dessen Farbe sich nicht mit dem Rest beißt (Schuhe bleiben nach Winkel sortiert)
        const harmonious = (list: Product[]) =>
          list.slice(0, 3).find((p) => !items.some((i) => colorsClash(i.colorHex, p.colorHex))) ?? list[0];
        const step = (p: Product) => Math.round((turn.get(p.id) ?? 90) / 10) + (angledOnly.has(p.id) ? 10 : 0);
        const pick =
          (piece.slot === 'shoes'
            ? [...usable, ...fresh].filter((p) => !usedIds.has(p.id)).sort((a, b) => step(a) - step(b))[0]
            : undefined) ??
          harmonious(usable.filter((p) => !usedIds.has(p.id))) ??
          fresh[0] ??
          usable[0];
        if (!pick) {
          if (required.includes(piece.slot)) missingRequired = true;
          // keine Schuhe mit Paar-Foto: trotzdem die Schuh-Auswahl zum Tauschen anbieten
          if (piece.slot === 'shoes' && strict) options.shoes = [...extraShoes];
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
        const swaps = (options[slot] ?? []).filter((p) => (!checked && !(strict && slot === 'shoes')) || okIds.has(p.id));
        // beim Budget-Anpassen lieber Teile, die noch in keinem anderen Outfit stecken
        pools[slot] = [
          ...(chosen ? [chosen] : []),
          ...swaps.filter((p) => !usedIds.has(p.id)),
          ...swaps.filter((p) => usedIds.has(p.id)),
        ];
      });
      const fitted = fitToBudget(items, pools, request);
      const finalItems = sortItems(fitted.items);
      const slots = new Set(finalItems.map((p) => p.slot));
      if (!required.every((s) => slots.has(s))) continue;
      finalItems.forEach((p) => usedIds.add(p.id));
      // Alternativen ohne die gewählten Teile (Teile mit geprüftem Foto zuerst)
      (Object.keys(pools) as Slot[]).forEach((slot) => {
        const all = [...(pools[slot] ?? []), ...(allOptions[slot] ?? [])];
        // Schuhe zum Tauschen: Paare von vorne zuerst, dann die 3/4-Notlösung, dann ungeprüfte
        const rank = (p: Product) => (slot !== 'shoes' ? 0 : !okIds.has(p.id) ? 2 : angledOnly.has(p.id) ? 1 : 0);
        options[slot] = all
          .filter((p, i) => !finalItems.some((f) => f.id === p.id) && all.findIndex((q) => q.id === p.id) === i)
          .sort((a, b) => rank(a) - rank(b) || (slot === 'shoes' && rank(a) < 2 ? byTurn(a, b) : 0))
          .slice(0, slot === 'shoes' ? SHOE_OPTIONS : OPTIONS_PER_SLOT);
      });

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
        request,
        generatedBy: ctx.generatedBy,
        options,
        budget: fitted.budget,
      });
    }
    return outfits;
  }

  const usedIds = new Set<string>();
  const usedTitles = new Set<string>();
  const outfits: Outfit[] = [];
  // schon gezeigtes Outfit 1 bleibt genau so; die anderen nehmen andere Teile
  const shownFirst = early as Outfit | null;
  if (shownFirst) {
    outfits.push(shownFirst);
    shownFirst.items.forEach((p) => usedIds.add(p.id));
    usedTitles.add(shownFirst.title);
  }
  const assembleStart = Date.now();
  outfits.push(...assemble(shownFirst ? normalized.slice(1) : normalized, { ...finalEnv, checked }, usedIds, usedTitles));
  ctx.trace?.steps.push({ step: 'assembly', ms: Date.now() - assembleStart, ok: true });

  // Budget ist hart (Davin 21.12.: nie überschreiten): Outfits über dem Budget werden nie gezeigt.
  // Passt keins, merkt sich die App die günstigsten für die Frage „Budget um bis zu 10 % erhöhen?“
  const within = outfits.filter((o) => !o.budget || o.budget.ok);
  if (ctx.overBudget) ctx.overBudget.splice(0, ctx.overBudget.length, ...outfits.filter((o) => o.budget && !o.budget.ok));
  return within.slice(0, 3);
}
