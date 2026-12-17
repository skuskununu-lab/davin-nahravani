/**
 * So spricht die App mit dem Stylisten.
 * Erst wird der Server gefragt (dort können die echte KI und echte Produkte laufen).
 * Ist der Server nicht erreichbar, rechnet die Demo-KI direkt im Handy.
 */
import { aiReply, demoReply, demoStylist, ownProducts, productSourceNotice } from './demo-stylist';
import { api } from '@/services/api';
import { demoProvider } from '@/services/products';
import { fulfillPlans } from '@/services/products/fulfill';
import { deviceVerdicts, rememberVerdicts } from '@/services/products/photoVerdicts';
import { remoteProvider } from '@/services/products/remote';
import { photoVerdictKey, ProductSourceError, withoutMark } from '@/services/products/types';
import type { Product } from '@/services/types';

import type { StylistRequestBody, StylistResponseBody } from './protocol';
import type { StyleResearch } from './research';

export type { OwnItemPayload, StylistRequestBody, StylistResponseBody } from './protocol';

const TIMEOUT_MS = 60_000;

/** Stil-Recherche der letzten Anfrage: gleiche Fotos/Worte → der Server spart sich die Recherche (Neu mischen ist schneller) */
let lastResearch: StyleResearch | null = null;

export async function askStylist(body: StylistRequestBody): Promise<StylistResponseBody> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(api('/api/stylist'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, deferProducts: true, research: body.research ?? lastResearch ?? undefined }),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as StylistResponseBody;
    if (!Array.isArray(data.outfits) || typeof data.reply !== 'string') throw new Error('bad response');
    if (data.research) lastResearch = data.research;
    return data.deferred ? await completeDeferred(body, data) : data;
  } catch (error) {
    console.warn('[stylist] server not reachable, using on-device demo:', error);
    const result = demoStylist(body);
    return {
      ...result,
      notice:
        body.locale === 'en'
          ? 'Server not reachable – the demo AI on your phone answered.'
          : 'Server nicht erreichbar – die Demo-KI auf dem Handy hat geantwortet.',
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Der Server hat nur geplant: die App sucht jetzt die Teile (jede Suche eine eigene Server-Anfrage)
 * und baut daraus die Outfits – mit denselben strengen Regeln wie vorher auf dem Server.
 */
async function completeDeferred(body: StylistRequestBody, data: StylistResponseBody): Promise<StylistResponseBody> {
  const { plans, usePlanText, replyBase, understood } = data.deferred!;
  const locale = body.locale ?? 'de';
  const request = data.request;
  const ctx = { request, ownItems: ownProducts(body.ownItems), locale, generatedBy: data.mode, usePlanText };
  let outfits;
  let notice = data.notice;
  let products = data.products;
  try {
    outfits = await fulfillPlans(plans, { ...ctx, provider: remoteProvider() });
  } catch (error) {
    // Schlüssel falsch / Guthaben leer → Demo-Produkte
    if (!(error instanceof ProductSourceError)) throw error;
    outfits = await fulfillPlans(plans, { ...ctx, provider: demoProvider, usePlanText: false });
    notice = notice ?? productSourceNotice(error, locale);
    products = 'demo';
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
  try {
    const res = await fetch(api('/api/tryon'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items, gender, age: age ?? null }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { image?: string };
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
    const res = await fetch(api('/api/photo-check'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ products: [product] }),
      signal: controller.signal,
    });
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
