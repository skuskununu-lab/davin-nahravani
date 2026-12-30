/**
 * So spricht die App mit dem Stylisten.
 * Erst wird der Server gefragt (dort können die echte KI und echte Produkte laufen).
 * Ist der Server nicht erreichbar, rechnet die Demo-KI direkt im Handy.
 */
import type { AiTokens } from './aiCost';
import { aiReply, demoReply, demoStylist, ownProducts, productSourceNotice, quoted } from './demo-stylist';
import { needsJacket } from './engine';
import { postApi } from '@/services/api';
import { blockedByQuota, giveBackRound, quotaFromResponse, quotaRefused, readQuota, setQuota } from '@/services/quota';
import { earlySearches } from '@/services/products/early';
import { emptyDiag, emptyReason, fulfillInBudget, searchesFor, type FulfillProgress } from '@/services/products/fulfill';
import { loadPhotoData } from '@/services/products/photoData';
import { deviceVerdicts, noteCheck, rememberVerdicts, runningCheck } from '@/services/products/photoVerdicts';
import i18n from '@/i18n';
import { classFloor, CLOTHES_MAX, euroText } from '@/services/products/budget';
import { remoteProvider } from '@/services/products/remote';
import { addAi, addStep, finishTrace, markSince, newTrace, reasonOf, type Trace } from '@/services/timing';
import { currentPhoto, photoVerdictKey, ProductSourceError, strictPhoto, withoutMark, type ProductProvider } from '@/services/products/types';
import { type Outfit, type Product, type Slot } from '@/services/types';
import { loadJson, saveJson } from '@/state/storage';

import type { PlannedLook, StylistRequestBody, StylistResponseBody } from './protocol';
import type { StyleResearch } from './research';
import { wishesOf } from './wishes';

export type { OwnItemPayload, StylistRequestBody, StylistResponseBody } from './protocol';

const TIMEOUT_MS = 60_000;

/**
 * Letzte Stil-Recherchen (gleiche Fotos/Worte am selben Tag) und Beschreibungen der Stilbilder: der Server spart sich
 * damit Recherche und erneutes Ansehen. Nur Text, liegt auf dem Handy, damit er auch nach einem Neustart noch da ist.
 */
const RESEARCH_KEY = 'ob.research.v1';
const loadResearch = () => loadJson<StyleResearch[]>(RESEARCH_KEY, []);
async function keepResearch(notes: StyleResearch[]) {
  const others = (await loadResearch()).filter((n) => !notes.some((note) => note.key === n.key));
  await saveJson(RESEARCH_KEY, [...notes, ...others].slice(0, 8));
}

/** Antwort, wenn das Limit erreicht ist: keine KI, die letzten Outfits bleiben stehen */
function limitAnswer(body: StylistRequestBody): StylistResponseBody {
  const notice =
    body.locale === 'en'
      ? 'You have used all outfit rounds for this month. Your last outfits stay. New ones arrive on the 1st.'
      : 'Deine Outfit-Runden für diesen Monat sind aufgebraucht. Deine letzten Outfits bleiben stehen. Am 1. gibt es neue.';
  return { ...demoStylist(body), outfits: [], reply: notice, notice, products: 'demo', limitReached: true };
}

/** Outfit 1 zuerst (Davin 21.12. abends): erstes fertiges Outfit + wie viele noch kommen */
export type FirstOutfit = (outfits: Outfit[], pending: number) => void;

/** echte Schritte für den Fortschritts-Balken: „plan“ = der Stylist hat geplant, danach Suchen, Prüfen, Outfits */
export type StylistProgress = (event: FulfillProgress | { stage: 'plan' }) => void;

/** Antwort lesen; kommt sie stückweise, geht jedes fertig geplante Outfit sofort an onLook */
async function readAnswer(res: Response, onLook: (planned: PlannedLook) => void): Promise<StylistResponseBody> {
  if (!(res.headers.get('content-type') ?? '').includes('ndjson')) return (await res.json()) as StylistResponseBody;
  let last: StylistResponseBody | null = null;
  const line = (text: string) => {
    if (!text.trim()) return;
    const data = JSON.parse(text) as PlannedLook | StylistResponseBody;
    if ('look' in data) onLook(data);
    else last = data;
  };
  const reader = res.body?.getReader();
  if (!reader) (await res.text()).split('\n').forEach(line);
  else {
    const decoder = new TextDecoder();
    let waiting = '';
    for (let end = false; !end; ) {
      const { done, value } = await reader.read();
      end = done;
      waiting += done ? decoder.decode() : decoder.decode(value, { stream: true });
      const lines = waiting.split('\n');
      waiting = done ? '' : lines.pop()!;
      lines.forEach(line);
    }
  }
  if (!last) throw new Error('bad response');
  return last;
}

export async function askStylist(
  body: StylistRequestBody,
  onFirst?: FirstOutfit,
  onProgress?: StylistProgress,
  /** Schuhe der letzten Runde (siehe FulfillContext) */
  earlierShoes?: Product[],
  /** im Chat: die Outfits, über die gesprochen wird (body.shown ist der Text dazu) */
  shown?: Outfit[],
): Promise<StylistResponseBody> {
  // Limit schon erreicht → gar nicht erst fragen (spart Anfragen); der Server prüft trotzdem selbst
  if (!body.askFirst && blockedByQuota('outfits')) return limitAnswer(body);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  // Zeitmessung pro Schritt (timing.ts): nur Dauer und Fehlercodes, zufällige Nummer je Anfrage
  const trace = body.askFirst ? undefined : newTrace();
  const askStart = Date.now();
  const early = earlySearches(remoteProvider(trace));
  // der Server hat die Runde gezählt, aber es gibt (noch) kein Outfit
  let emptyRound = false;
  const show = onFirst && ((...look: Parameters<FirstOutfit>) => ((emptyRound = false), onFirst(...look)));
  const ownItems = ownProducts(body.ownItems);
  const wardrobe = ownProducts(body.wardrobe);
  // sehr hohes Budget: die Outfits teilen sich dort Suchen, das steht erst mit dem ganzen Plan fest
  const stream = !body.askFirst && !((body.request.maxBudget ?? 0) > CLOTHES_MAX);
  try {
    const research = body.images?.length || body.message ? await loadResearch() : undefined;
    const res = await postApi(
      '/api/stylist',
      { ...body, deferProducts: true, stream, research },
      controller.signal,
      trace?.id,
    );
    const limit = await quotaFromResponse(res);
    if (limit) {
      quotaRefused(limit);
      return limitAnswer(body);
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await readAnswer(res, ({ look, request }) => early.start(searchesFor(look, { request, ownItems, wardrobe })));
    const q = readQuota(data.quota);
    if (q) setQuota(q);
    emptyRound = !!q && !!data.deferred?.plans.length;
    if (!Array.isArray(data.outfits) || typeof data.reply !== 'string') throw new Error('bad response');
    if (data.research || data.reading) void keepResearch([data.reading ?? [], data.research ?? []].flat());
    serverSteps(trace, data, Date.now() - askStart);
    onProgress?.({ stage: 'plan' });
    const result = withoutDemo(
      data.deferred ? await completeDeferred(body, data, early.provider, show, trace, onProgress, earlierShoes, shown) : data,
      body.locale,
    );
    if (result.outfits.length) {
      markSince(trace, 'all');
      emptyRound = false;
    }
    if (trace) trace.looks = result.outfits.length;
    return result;
  } catch (error) {
    addStep(trace, 'error', Date.now() - askStart, false, reasonOf(error));
    // Davin 17.12.: nie mehr Demo-Teile (alte Beispiel-Liste, Schuhe von der Seite) – die letzten echten
    // Outfits bleiben stehen, oben steht, warum keine neuen kamen
    console.warn('[stylist] server not reachable:', error);
    // Tageslimit des Servers erreicht (Schutz vor Missbrauch, guard.server.ts)
    const limited = error instanceof Error && error.message === 'HTTP 429';
    const notice = limited
      ? body.locale === 'en'
        ? 'You have reached today’s limit – your last outfits stay. Tomorrow you can create new ones.'
        : 'Für heute ist das Limit erreicht – deine letzten Outfits bleiben stehen. Morgen geht es weiter.'
      : body.locale === 'en'
        ? 'The server is not reachable right now – your last outfits stay. Please try again in a moment.'
        : 'Der Server ist gerade nicht erreichbar – deine letzten Outfits bleiben stehen. Bitte gleich nochmal versuchen.';
    return { ...demoStylist(body), outfits: [], reply: notice, notice, products: 'demo' };
  } finally {
    clearTimeout(timer);
    finishTrace(trace);
    if (emptyRound) void giveBackRound();
  }
}

/**
 * Outfits aus der alten Beispiel-Liste (Demo-Teile) zeigt die App nie (Davin 17.12.: Schuhe von der Seite,
 * immer dieselben 5). Kommen welche, bleiben die letzten echten Outfits stehen und es gibt nur die Meldung.
 */
function withoutDemo(result: StylistResponseBody, locale?: string): StylistResponseBody {
  if (!result.outfits.some((o) => o.items.some((p) => p.source === 'demo'))) return result;
  const notice =
    result.notice ??
    (locale === 'en'
      ? 'The product search is not reachable right now – your last outfits stay. Please try again in a moment.'
      : 'Die Produktsuche ist gerade nicht erreichbar – deine letzten Outfits bleiben stehen. Bitte gleich nochmal versuchen.');
  return { ...result, outfits: [], reply: notice, notice, products: 'demo' };
}

/**
 * Der Server hat nur geplant: die App sucht jetzt die Teile (jede Suche eine eigene Server-Anfrage)
 * und baut daraus die Outfits – mit denselben strengen Regeln wie vorher auf dem Server.
 */
/** Zeiten des Servers (Recherche, Planen) übernehmen + die ganze Server-Anfrage aus Sicht der App */
function serverSteps(trace: Trace | undefined, data: StylistResponseBody, ms: number) {
  if (!trace) return;
  const usage = (data as { usage?: { steps?: { step: string; ms: number; ok: boolean; note?: string }[]; calls?: AiTokens[] } })
    .usage;
  const steps = usage?.steps;
  (Array.isArray(steps) ? steps : []).forEach((s) => addStep(trace, s.step, s.ms, s.ok, s.note));
  addStep(trace, 'stylist', ms, true);
  addAi(trace, 'plan', usage?.calls);
}

async function completeDeferred(
  body: StylistRequestBody,
  data: StylistResponseBody,
  provider: ProductProvider,
  onFirst?: FirstOutfit,
  trace?: Trace,
  onProgress?: StylistProgress,
  earlierShoes?: Product[],
  shown?: Outfit[],
): Promise<StylistResponseBody> {
  const { plans, usePlanText, replyBase, understood } = data.deferred!;
  // nur eine Frage zum gezeigten Outfit: die Antwort der KI genügt, die Outfits bleiben stehen
  if (!plans.length && replyBase?.trim()) return { ...data, reply: replyBase, deferred: undefined };
  const locale = body.locale ?? 'de';
  const request = data.request;
  const diag = emptyDiag();
  const ctx = {
    request,
    ownItems: ownProducts(body.ownItems),
    wardrobe: ownProducts(body.wardrobe),
    shown,
    locale,
    generatedBy: data.mode,
    usePlanText,
    onOutfit: onFirst
      ? (first: Outfit[]) => {
          markSince(trace, 'look1');
          onFirst(first, Math.max(0, Math.min(3, plans.length) - first.length));
        }
      : undefined,
    onProgress,
    ownStyle: !!(body.images?.length || body.message?.trim() || request.styleText?.trim()),
    // „mach es günstiger“ oder „fürs Büro“ sagt nichts über den Stil (wie im Text für die KI, s. buildUserText)
    exactStyle: !!(body.images?.length || request.styleText?.trim()),
    taste: body.taste,
    earlierShoes,
    diag,
    trace,
  };
  let outfits: Outfit[];
  let notice = data.notice;
  let products = data.products;
  try {
    outfits = await fulfillInBudget(plans, { ...ctx, provider });
  } catch (error) {
    // Schlüssel falsch / Guthaben leer → keine Demo-Teile (Davin 17.12.), nur die Meldung
    if (!(error instanceof ProductSourceError)) throw error;
    outfits = [];
    notice = productSourceNotice(error, locale);
    products = 'demo';
  }
  let tryBudget: number | undefined;
  let suggestions = data.suggestions;
  // Live-Teile kommen nur mit KI-geprüftem Foto ins Outfit – bleibt die Liste leer, steht der echte Grund da
  const reason = outfits.length || products === 'demo' ? null : emptyReason(diag);
  if (reason) {
    // ab einem mittleren Budget liegt es nicht am Geld, wenn ein Teil fehlt: dann steht das auch nicht da
    const priced = diag.missing?.some((slot) => classFloor(slot, request));
    const why = reason !== 'tooDear' ? reason : diag.cheapest ? 'tooDearFrom' : priced ? 'missingPriced' : reason;
    notice = i18n.t(`results.none.${why}`, {
      lng: locale,
      max: euroText(request.maxBudget ?? 0, locale),
      total: euroText(diag.tooCheap || diag.cheapest || 0, locale),
      piece: (diag.missing ?? [])
        .map((slot) => {
          const wish = wishesOf(plans).find((w) => w.slot === slot);
          return wish ? quoted([wish], locale) : i18n.t(`slots.${slot}`, { lng: locale });
        })
        .join(', '),
    });
    // im Chat geht es immer weiter (Davin 25.12.): noch einmal versuchen, oder das Budget gleich einstellen, wenn es
    // daran liegt; der Regler startet beim günstigsten gefundenen Outfit, sonst beim jetzigen Budget
    if (diag.tooCheap || reason === 'tooDear')
      tryBudget = Math.ceil(diag.tooCheap || diag.cheapest || request.maxBudget || 0) || undefined;
    suggestions = [i18n.t('chat.retry', { lng: locale }), ...(suggestions ?? [])];
  }
  // bei Kälte ohne die geplante Jacke, weil keine passende zu finden war (Davin 26.12.)
  const wear = (list: { slot: Slot }[]) => list.some((p) => p.slot === 'outer');
  if (needsJacket(request) && plans.some((plan) => wear(plan.pieces)) && outfits.some((o) => !wear(o.items)))
    notice ??= i18n.t('results.noJacket', { lng: locale });
  // weniger als drei Outfits, weil nichts doppelt kommt (Davin 24.12.): das steht ehrlich dabei
  // (liegen sie über dem Budget, steht schon das da)
  if (outfits.length && diag.fewPieces && outfits[0].budget?.ok !== false)
    notice ??= i18n.t('results.fewPieces', { lng: locale, count: outfits.length });
  // … oder weil weitere über dem Budget lägen (26.12.: vorher stand gar nichts da)
  if (outfits.length && diag.fewBudget)
    notice ??= i18n.t('results.fewBudget', {
      lng: locale,
      count: outfits.length,
      max: euroText(request.maxBudget ?? 0, locale),
    });
  const said = understood
    ? demoReply(body, understood, outfits, request, plans)
    : aiReply(replyBase ?? '', outfits, request, locale, plans);
  // Kein Outfit: der Grund genügt
  const reply = reason ? '' : said;
  return { ...data, reply, outfits, notice, products, suggestions, tryBudget, deferred: undefined };
}

export interface ServerStatus {
  ai: 'claude' | 'gemini' | 'demo' | 'offline';
  products: 'channel3' | 'demo';
  /** "Am Model"-Foto möglich (FASHN-Schlüssel auf dem Server) */
  tryon: boolean;
}

export async function fetchServerStatus(): Promise<ServerStatus> {
  try {
    const res = await fetch('/api/health');
    if (!res.ok) return { ai: 'offline', products: 'demo', tryon: false };
    const data = (await res.json()) as { ai?: string; products?: string; tryon?: boolean };
    return {
      ai: data.ai === 'claude' || data.ai === 'gemini' ? data.ai : 'demo',
      products: data.products === 'channel3' ? 'channel3' : 'demo',
      tryon: data.tryon === true,
    };
  } catch {
    return { ai: 'offline', products: 'demo', tryon: false };
  }
}

/** Fragt beim Server ein Foto "am Model" an. Gibt die Bild-Adresse zurück oder null. */
export async function requestTryOn(
  items: { src: string; slot: string; type?: string; label?: string }[],
  gender: 'women' | 'men',
  age?: number | null,
): Promise<string | null> {
  // Limit „Am Model“ (limits.ts): erreicht → kein teures Bild anfragen
  if (blockedByQuota('model')) return null;
  try {
    const res = await postApi('/api/tryon', { items, gender, age: age ?? null });
    const limit = await quotaFromResponse(res);
    if (limit) {
      quotaRefused(limit);
      return null;
    }
    const data = (await res.json().catch(() => ({}))) as { image?: string; quota?: unknown };
    const q = readQuota(data.quota);
    if (q) setQuota(q);
    if (!res.ok) return null;
    return data.image ?? null;
  } catch {
    return null;
  }
}

/**
 * Fragt den Server, welches Shop-Foto nur das Teil zeigt (ausgelegt, kein Model, Schuhe als Paar).
 * Rückgabe: Foto-URL · null = kein passendes Foto · undefined = Prüfung nicht möglich.
 */
export async function checkPhoto(product: Product): Promise<string | null | undefined> {
  // schon einmal geprüft (auf diesem Handy) → sofort, ohne Gemini
  const store = await deviceVerdicts();
  const key = photoVerdictKey(product);
  if (store.has(key)) {
    const known = currentPhoto(product, store.get(key) ?? null);
    return known && withoutMark(known);
  }
  const busy = runningCheck(product);
  if (busy) return busy.then(() => checkPhoto(product));
  return noteCheck([product], askPhoto(product));
}

async function askPhoto(product: Product): Promise<string | null | undefined> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 40_000);
  try {
    const res = await postApi(
      '/api/photo-check',
      { products: [product], photos: await loadPhotoData([product]), turned: true },
      controller.signal,
    );
    if (!res.ok) return undefined;
    const data = (await res.json()) as { results?: Record<string, string | null> | null };
    if (!data.results || !(product.id in data.results)) return undefined;
    // beim Tauschen hat die Person den Schuh selbst gewählt: auch die 3/4-Notlösung ist dann ok
    const answer = data.results[product.id];
    await rememberVerdicts([[product, answer]]);
    const url = strictPhoto(answer);
    return url && withoutMark(url);
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}
