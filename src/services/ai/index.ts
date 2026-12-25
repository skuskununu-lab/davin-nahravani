/**
 * So spricht die App mit dem Stylisten.
 * Erst wird der Server gefragt (dort können die echte KI und echte Produkte laufen).
 * Ist der Server nicht erreichbar, rechnet die Demo-KI direkt im Handy.
 */
import type { AiTokens } from './aiCost';
import { aiReply, demoReply, demoStylist, ownProducts, productSourceNotice } from './demo-stylist';
import { postApi } from '@/services/api';
import { blockedByQuota, giveBackRound, quotaFromResponse, quotaRefused, readQuota, setQuota } from '@/services/quota';
import { earlySearches } from '@/services/products/early';
import { emptyDiag, emptyReason, fulfillPlans, searchesFor, type FulfillProgress } from '@/services/products/fulfill';
import { loadPhotoData } from '@/services/products/photoData';
import { deviceVerdicts, rememberVerdicts } from '@/services/products/photoVerdicts';
import i18n from '@/i18n';
import { CLOTHES_MAX, euroText, raisedBudget, withinRaised } from '@/services/products/budget';
import { remoteProvider } from '@/services/products/remote';
import { addAi, addStep, finishTrace, markSince, newTrace, reasonOf, type Trace } from '@/services/timing';
import { currentPhoto, photoVerdictKey, ProductSourceError, strictPhoto, withoutMark, type ProductProvider } from '@/services/products/types';
import { type Outfit, type Product } from '@/services/types';
import { loadJson, saveJson } from '@/state/storage';

import type { PlannedLook, StylistRequestBody, StylistResponseBody } from './protocol';
import type { StyleResearch } from './research';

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

/** Antwort, wenn das Tageslimit erreicht ist: keine KI, die letzten Outfits bleiben stehen */
function limitAnswer(body: StylistRequestBody): StylistResponseBody {
  const notice =
    body.locale === 'en'
      ? 'You have used all outfit rounds for today – your last outfits stay. New ones at midnight.'
      : 'Für heute sind alle Outfit-Runden aufgebraucht – deine letzten Outfits bleiben stehen. Ab Mitternacht gibt es neue.';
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
      data.deferred ? await completeDeferred(body, data, early.provider, show, trace, onProgress, earlierShoes) : data,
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
): Promise<StylistResponseBody> {
  const { plans, usePlanText, replyBase, understood } = data.deferred!;
  const locale = body.locale ?? 'de';
  const request = data.request;
  const overBudget: Outfit[] = [];
  const diag = emptyDiag();
  const ctx = {
    request,
    ownItems: ownProducts(body.ownItems),
    wardrobe: ownProducts(body.wardrobe),
    locale,
    generatedBy: data.mode,
    usePlanText,
    overBudget,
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
    outfits = await fulfillPlans(plans, { ...ctx, provider });
  } catch (error) {
    // Schlüssel falsch / Guthaben leer → keine Demo-Teile (Davin 17.12.), nur die Meldung
    if (!(error instanceof ProductSourceError)) throw error;
    outfits = [];
    notice = productSourceNotice(error, locale);
    products = 'demo';
  }
  // Budget nie überschreiten (Davin 21.12.): passt keins, fragt die App, ob sie um bis zu 10 % erhöhen darf
  const max = request.maxBudget;
  if (!outfits.length && overBudget.length && max && max > 0 && !body.budgetRaised) {
    const budgetAsk = { max, raised: raisedBudget(max), outfits: withinRaised(overBudget, max).slice(0, 3) };
    const texts = budgetAskTexts(locale, budgetAsk);
    // im Chat: dieselbe Frage mit zwei Antworten zum Antippen
    return {
      ...data,
      reply: texts.question,
      suggestions: [texts.yes, texts.no],
      outfits: [],
      notice,
      products,
      deferred: undefined,
      budgetAsk,
    };
  }
  // Live-Teile kommen nur mit KI-geprüftem Foto ins Outfit – bleibt die Liste leer, steht der echte Grund da
  if (!outfits.length && products !== 'demo')
    notice = i18n.t(`results.none.${emptyReason(diag)}`, {
      lng: locale,
      max: euroText(max ?? 0, locale),
      total: euroText(diag.tooCheap ?? 0, locale),
      piece: i18n.t(`slots.${diag.missing ?? 'shoes'}`, { lng: locale }),
    });
  // weniger als drei Outfits, weil nichts doppelt kommt (Davin 24.12.): das steht ehrlich dabei
  if (outfits.length && diag.fewPieces) notice ??= i18n.t('results.fewPieces', { lng: locale, count: outfits.length });
  const reply = understood ? demoReply(body, understood, outfits, request) : aiReply(replyBase ?? '', outfits, request, locale);
  return { ...data, reply, outfits, notice, products, deferred: undefined };
}

/** Texte der Budget-Frage (Startseite, Ergebnis-Seite und Chat sagen dasselbe) */
export function budgetAskTexts(locale: 'de' | 'en', ask: { max: number; raised: number }) {
  const lng = locale;
  return {
    question: i18n.t('results.budgetAskText', { lng, max: euroText(ask.max, locale) }),
    yes: i18n.t('results.budgetAskYes', { lng, raised: euroText(ask.raised, locale) }),
    no: i18n.t('results.budgetAskNo', { lng }),
  };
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
  // Tageslimit „Am Model“ (limits.ts): erreicht → kein teures Bild anfragen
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
