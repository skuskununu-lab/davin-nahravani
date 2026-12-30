/**
 * Angezeigte Teile aktuell halten (Davin 21.12.): Preis und Verfügbarkeit über /api/fresh
 * (kostenlose Produkt-Abfrage von Channel3, keine neue Suche). Läuft im Hintergrund nach dem Anzeigen –
 * schlägt sie fehl, bleibt alles wie es ist (und es wird nicht behauptet, es sei geprüft).
 */
import { postApi } from '@/services/api';
import type { Outfit, Product } from '@/services/types';

import { linkIsBad } from './badLinks';
import { appSizes, type ShopSize } from './sizes';
import { fromCatalog, isShopify } from './types';

/** so lange gilt eine Prüfung als frisch (dann nicht schon wieder fragen) */
export const FRESH_FOR_MS = 30 * 60 * 1000;
/** Shopify: Preis und Bestand nur 10 Minuten merken */
const freshFor = (id: string) => (isShopify(id) ? 10 * 60 * 1000 : FRESH_FOR_MS);
const TIMEOUT_MS = 12_000;

export type Fresh =
  | {
      id: string;
      status: 'ok';
      price: number;
      originalPrice?: number;
      currency: string;
      /** fehlt = Link und Shop aus der Suche gelten weiter */
      url?: string;
      shop?: string;
      shopCount: number;
      /** Angebote verschiedener Shops, günstigstes zuerst */
      offers?: { url: string; shop: string; price: number; originalPrice?: number }[];
      /** Kategorie-Pfad des Shops, z. B. shoes > slippers */
      category?: string[];
      /** Größen des Shops und ob sie gerade kaufbar sind */
      sizes?: ShopSize[];
      /** alle Fotos, beste zuerst (die Suche von Shopify nennt nur eines) */
      photos?: string[];
      /** Shopify: der Shop hat nicht selbst geantwortet, der Katalog musste helfen */
      viaCatalog?: boolean;
      checkedAt: number;
    }
  | { id: string; status: 'soldout'; checkedAt: number }
  | { id: string; status: 'unknown' };

/** Live-Teile, die (noch) nicht frisch geprüft sind */
export function needsRefresh(items: Product[], now = Date.now()): Product[] {
  return items.filter((p) => p.source === 'channel3' && /^(c3|sh)-/.test(p.id) && (!p.checkedAt || now - p.checkedAt > freshFor(p.id)));
}

/** neuer Stand eines Teils – unbekannt (nicht geprüft) → unverändert */
export function applyFresh(p: Product, f: Fresh | undefined): Product {
  if (!f || f.id !== p.id || f.status === 'unknown') return p;
  if (f.status === 'soldout') return { ...p, soldOut: true, checkedAt: f.checkedAt };
  // günstigster Shop, dessen Link nicht als kaputt gemeldet wurde
  const best = f.offers?.find((o) => !linkIsBad(p.id, o.shop) && /^https:\/\//.test(o.url)) ?? f;
  return {
    ...p,
    price: best.price,
    originalPrice: best.originalPrice,
    currency: f.currency,
    url: best.url ?? p.url,
    shop: best.shop ?? p.shop,
    shopCount: f.shopCount,
    sizes: appSizes(p, f.sizes) ?? p.sizes,
    soldOut: false,
    checkedAt: f.checkedAt,
  };
}

/** zuletzt geprüfter Stand je Teil (nur echte Prüfungen) – wird ein Outfit neu gesetzt, kommt er ohne neue Abfrage wieder drauf */
const known = new Map<string, Exclude<Fresh, { status: 'unknown' }>>();
const KNOWN_MAX = 500;
/** nicht prüfbar gewesen (z. B. Channel3 gerade nicht erreichbar) → 2 Minuten nicht erneut fragen */
const tried = new Map<string, number>();
const RETRY_MS = 2 * 60 * 1000;

export function forgetFresh(): void {
  known.clear();
  tried.clear();
  silent = 0;
}

/**
 * So viele Teile pro Sekunde und je Anfrage, der Rest wartet kurz. Dasselbe Teil wird nie doppelt gefragt.
 * channel3: 10 pro Sekunde erlaubt, sonst kommt gar keine Antwort.
 * catalog: Shopify erlaubt 5 pro Sekunde, Suchen zählen mit.
 * shop: jeder Shop hat seine eigene Grenze.
 * Bei Shopify 4 je Anfrage, damit der Server noch neu versuchen kann (subrequests.server.ts).
 */
const PACE = {
  channel3: { perSecond: 10, perRequest: 8 },
  catalog: { perSecond: 5, perRequest: 4 },
  shop: { perSecond: 20, perRequest: 4 },
};
type Lane = keyof typeof PACE;
/** antworten die Shops dem Server nicht selbst, läuft alles über den Katalog → dann auch dessen Grenze */
const SHOPS_SILENT = 3;
/** so oft hintereinander hat ein Shop nicht selbst geantwortet */
let silent = 0;
const laneOf = (id: string): Lane =>
  !isShopify(id) ? 'channel3' : fromCatalog(id) || silent >= SHOPS_SILENT ? 'catalog' : 'shop';
let searchedAt: number[] = [];
/** eine Suche geht los: die Lager-Abfragen beim Shopify-Katalog lassen ihr den Vortritt */
export function noteSearch(): void {
  searchedAt.push(Date.now());
}
const asking = new Map<string, Promise<Fresh | undefined>>();
/** Reihenfolge in der Schlange: Schuhe (auf sie wartet am Ende fast jedes Outfit), alles andere, dann die Reserve */
export const RANK = { shoes: 0, normal: 1, reserve: 2 };
const line: { id: string; rank: number; done: (f?: Fresh) => void }[] = [];
let sending = false;
/** wann die zuletzt gefragten Teile dran waren */
const lately: Record<Lane, number[]> = { channel3: [], catalog: [], shop: [] };

function queue(entry: (typeof line)[number]) {
  const place = line.findIndex((l) => l.rank > entry.rank);
  line.splice(place < 0 ? line.length : place, 0, entry);
}

function ask(id: string, rank: number): Promise<Fresh | undefined> {
  const same = asking.get(id);
  if (same) {
    // wartet noch als Reserve und wird jetzt gebraucht: vorrücken
    const at = line.findIndex((l) => l.id === id && l.rank > rank);
    if (at >= 0) queue({ ...line.splice(at, 1)[0], rank });
    return same;
  }
  const answer = new Promise<Fresh | undefined>((done) => queue({ id, rank, done })).finally(() => asking.delete(id));
  asking.set(id, answer);
  return answer;
}

async function sendLine(): Promise<void> {
  if (sending) return;
  sending = true;
  const recent = (list: number[]) => list.filter((at) => Date.now() - at < 1000);
  while (line.length) {
    searchedAt = recent(searchedAt);
    const chunks = (Object.keys(PACE) as Lane[]).map((lane) => {
      lately[lane] = recent(lately[lane]);
      const used = lately[lane].length + (lane === 'catalog' ? searchedAt.length : 0);
      const free = Math.max(0, Math.min(PACE[lane].perRequest, PACE[lane].perSecond - used));
      const chunk = line.filter((l) => laneOf(l.id) === lane).slice(0, free);
      if (!chunk.length) return false;
      chunk.forEach((c) => line.splice(line.indexOf(c), 1));
      lately[lane].push(...chunk.map(() => Date.now()));
      void request(chunk.map((c) => c.id)).then((found) => chunk.forEach((c) => c.done(found.get(c.id))));
      return true;
    });
    if (!chunks.some(Boolean)) await new Promise((r) => setTimeout(r, 100));
  }
  sending = false;
}

async function request(ids: string[]): Promise<Map<string, Fresh>> {
  const out = new Map<string, Fresh>();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await postApi('/api/fresh', { ids }, controller.signal);
    if (!res.ok) return out;
    const data = (await res.json()) as { items?: Fresh[] };
    (Array.isArray(data.items) ? data.items : []).forEach((f) => {
      if (!f || typeof f.id !== 'string' || !ids.includes(f.id) || !valid(f)) return;
      out.set(f.id, f);
      if (f.status === 'unknown') return;
      if (f.status === 'ok' && isShopify(f.id) && !fromCatalog(f.id)) silent = f.viaCatalog ? silent + 1 : 0;
      if (known.size >= KNOWN_MAX) known.delete(known.keys().next().value as string);
      known.set(f.id, f);
    });
  } catch {
    // egal: dann bleibt der bisherige Stand
  } finally {
    clearTimeout(timer);
  }
  return out;
}

/** Teile prüfen. Fehler oder länger als maxWait → was bis dahin da ist (die Antwort zählt trotzdem beim nächsten Mal). */
export async function fetchFresh(
  items: Product[],
  now = Date.now(),
  maxAge = Infinity,
  maxWait = Infinity,
  rank = RANK.normal,
): Promise<Map<string, Fresh>> {
  const out = new Map<string, Fresh>();
  const answers: Promise<void>[] = [];
  if (tried.size > KNOWN_MAX) tried.clear();
  new Set(items.map((p) => p.id)).forEach((id) => {
    const k = known.get(id);
    if (k && now - k.checkedAt <= Math.min(maxAge, freshFor(id))) return void out.set(id, k);
    if (!asking.has(id) && now - (tried.get(id) ?? -Infinity) < RETRY_MS) return;
    tried.set(id, now);
    answers.push(ask(id, rank).then((f) => void (f && out.set(id, f))));
  });
  void sendLine();
  const all = Promise.all(answers);
  if (maxWait === Infinity) await all;
  else {
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([all, new Promise((r) => (timer = setTimeout(r, maxWait)))]);
    clearTimeout(timer);
  }
  return new Map(out);
}

function valid(f: Fresh): boolean {
  if (f.status === 'unknown') return true;
  if (typeof f.checkedAt !== 'number') return false;
  if (f.status === 'soldout') return true;
  return f.status === 'ok' && typeof f.price === 'number' && f.price > 0 && (f.url === undefined || /^https:\/\//.test(f.url));
}

/** Outfit mit neuem Stand; Budget-Anzeige rechnet mit den neuen Preisen (ehrlich, auch wenn es jetzt teurer ist) */
export function freshOutfit(o: Outfit, fresh: Map<string, Fresh>): Outfit {
  let changed = false;
  const items = o.items.map((p) => {
    const next = applyFresh(p, fresh.get(p.id));
    if (next !== p) changed = true;
    return next;
  });
  if (!changed) return o;
  const total = items.filter((p) => p.source !== 'own').reduce((s, p) => s + p.price, 0);
  const budget = o.request.maxBudget ? { max: o.request.maxBudget, total, ok: total <= o.request.maxBudget } : o.budget;
  return { ...o, items, budget };
}
