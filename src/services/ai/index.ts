/**
 * So spricht die App mit dem Stylisten.
 * Erst wird der Server gefragt (dort können die echte KI und echte Produkte laufen).
 * Ist der Server nicht erreichbar, rechnet die Demo-KI direkt im Handy.
 */
import { aiReply, demoReply, demoStylist, ownProducts, productSourceNotice } from './demo-stylist';
import { postApi } from '@/services/api';
import { blockedByQuota, quotaFromResponse, quotaRefused, readQuota, setQuota } from '@/services/quota';
import { fulfillPlans, prefetchShoes, type PrefetchedShoes } from '@/services/products/fulfill';
import { deviceVerdicts, rememberVerdicts } from '@/services/products/photoVerdicts';
import i18n from '@/i18n';
import { euroText, raisedBudget, withinRaised } from '@/services/products/budget';
import { remoteProvider } from '@/services/products/remote';
import { photoVerdictKey, ProductSourceError, withoutMark } from '@/services/products/types';
import { normalizeRequest, type Outfit, type Product } from '@/services/types';

import type { StylistRequestBody, StylistResponseBody } from './protocol';
import type { StyleResearch } from './research';

export type { OwnItemPayload, StylistRequestBody, StylistResponseBody } from './protocol';

const TIMEOUT_MS = 60_000;

/** Stil-Recherche der letzten Anfrage: gleiche Fotos/Worte → der Server spart sich die Recherche (Neu mischen ist schneller) */
let lastResearch: StyleResearch | null = null;
/** Server sucht echte Produkte (Channel3)? Nur dann lohnt sich der Schuh-Vorlauf */
let liveProducts = false;

/**
 * Schuh-Vorlauf nur, wenn sicher Outfits mit gekauften Schuhen kommen: Outfits aus dem Formular (ohne Chat-Frage,
 * auch mit Style-Fotos – dort dauert die KI wegen der Foto-Recherche länger, der Vorlauf spart also besonders viel),
 * Schuhe sind gewünscht und kein eigenes Paar ist dabei. Sonst keine Suchen „auf Vorrat“ (Kosten).
 */
function wantsShoePrefetch(body: StylistRequestBody): boolean {
  const slots = body.request.slots ?? [];
  return (
    liveProducts &&
    !body.askFirst &&
    !body.message?.trim() &&
    (!slots.length || slots.includes('shoes')) &&
    !(body.ownItems ?? []).some((p) => p.slot === 'shoes')
  );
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

export async function askStylist(body: StylistRequestBody, onFirst?: FirstOutfit): Promise<StylistResponseBody> {
  // Limit schon erreicht → gar nicht erst fragen (spart Anfragen); der Server prüft trotzdem selbst
  if (!body.askFirst && blockedByQuota('outfits')) return limitAnswer(body);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  // läuft gleichzeitig mit der KI-Planung (Davin 17.12.: schneller, gleiche Qualität)
  const shoes = wantsShoePrefetch(body) ? prefetchShoes(normalizeRequest(body.request), remoteProvider()) : null;
  try {
    const res = await postApi(
      '/api/stylist',
      { ...body, deferProducts: true, research: body.research ?? lastResearch ?? undefined },
      controller.signal,
    );
    const limit = await quotaFromResponse(res);
    if (limit) {
      quotaRefused(limit);
      return limitAnswer(body);
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as StylistResponseBody;
    const q = readQuota(data.quota);
    if (q) setQuota(q);
    if (!Array.isArray(data.outfits) || typeof data.reply !== 'string') throw new Error('bad response');
    if (data.research) lastResearch = data.research;
    liveProducts = data.products === 'channel3';
    return withoutDemo(data.deferred ? await completeDeferred(body, data, shoes, onFirst) : data, body.locale);
  } catch (error) {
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
  return { ...result, outfits: [], notice, products: 'demo' };
}

/**
 * Der Server hat nur geplant: die App sucht jetzt die Teile (jede Suche eine eigene Server-Anfrage)
 * und baut daraus die Outfits – mit denselben strengen Regeln wie vorher auf dem Server.
 */
async function completeDeferred(
  body: StylistRequestBody,
  data: StylistResponseBody,
  prefetchedShoes: Promise<PrefetchedShoes | null> | null,
  onFirst?: FirstOutfit,
): Promise<StylistResponseBody> {
  const { plans, usePlanText, replyBase, understood } = data.deferred!;
  const locale = body.locale ?? 'de';
  const request = data.request;
  const overBudget: Outfit[] = [];
  const ctx = {
    request,
    ownItems: ownProducts(body.ownItems),
    locale,
    generatedBy: data.mode,
    usePlanText,
    prefetchedShoes: prefetchedShoes ?? undefined,
    overBudget,
    onOutfit: onFirst ? (first: Outfit[]) => onFirst(first, Math.max(0, Math.min(3, plans.length) - first.length)) : undefined,
  };
  let outfits: Outfit[];
  let notice = data.notice;
  let products = data.products;
  try {
    outfits = await fulfillPlans(plans, { ...ctx, provider: remoteProvider() });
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
  // Live-Teile kommen nur mit KI-geprüftem Foto ins Outfit – ist die Prüfung gerade weg, bleibt die Liste leer
  if (!outfits.length && products !== 'demo')
    notice =
      locale === 'en'
        ? 'The photo check is not reachable right now – please try again in a moment.'
        : 'Die Foto-Prüfung ist gerade nicht erreichbar – bitte gleich nochmal versuchen.';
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

/** prüft weitere Teile (z. B. Schuhe für die Tausch-Liste); die Ergebnisse merkt sich das Handy. false = Prüfung nicht erreichbar */
export async function checkMorePhotos(products: Product[]): Promise<boolean> {
  if (!products.length) return true;
  return (await remoteProvider().pickPhotos!(products)) !== null;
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
    liveProducts = data.products === 'channel3';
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
  items: { src: string; slot: string; label?: string }[],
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
    const known = store.get(key);
    return known ? withoutMark(known) : null;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 40_000);
  try {
    const res = await postApi('/api/photo-check', { products: [product] }, controller.signal);
    if (!res.ok) return undefined;
    const data = (await res.json()) as { results?: Record<string, string | null> | null };
    if (!data.results || !(product.id in data.results)) return undefined;
    // beim Tauschen hat die Person den Schuh selbst gewählt: auch die 3/4-Notlösung ist dann ok
    const url = data.results[product.id];
    await rememberVerdicts([[product, url]]);
    return url && withoutMark(url);
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}
