/**
 * Angezeigte Teile aktuell halten (Davin 21.12.): Preis und Verfügbarkeit über /api/fresh
 * (kostenlose Produkt-Abfrage von Channel3, keine neue Suche). Läuft im Hintergrund nach dem Anzeigen –
 * schlägt sie fehl, bleibt alles wie es ist (und es wird nicht behauptet, es sei geprüft).
 */
import { postApi } from '@/services/api';
import type { Outfit, Product } from '@/services/types';

import { linkIsBad } from './badLinks';

/** so lange gilt eine Prüfung als frisch (dann nicht schon wieder fragen) */
export const FRESH_FOR_MS = 30 * 60 * 1000;
const PER_REQUEST = 8;
const TIMEOUT_MS = 12_000;

export type Fresh =
  | {
      id: string;
      status: 'ok';
      price: number;
      originalPrice?: number;
      currency: string;
      url: string;
      shop: string;
      shopCount: number;
      /** Angebote verschiedener Shops, günstigstes zuerst */
      offers?: { url: string; shop: string; price: number; originalPrice?: number }[];
      checkedAt: number;
    }
  | { id: string; status: 'soldout'; checkedAt: number }
  | { id: string; status: 'unknown' };

/** Live-Teile, die (noch) nicht frisch geprüft sind */
export function needsRefresh(items: Product[], now = Date.now()): Product[] {
  return items.filter((p) => p.source === 'channel3' && /^c3-/.test(p.id) && (!p.checkedAt || now - p.checkedAt > FRESH_FOR_MS));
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
    url: best.url,
    shop: best.shop,
    shopCount: f.shopCount,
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
}

/** Teile prüfen (höchstens 8 je Server-Anfrage, höchstens 2 Anfragen gleichzeitig). Fehler → leere Antwort. */
export async function fetchFresh(
  items: Product[],
  now = Date.now(),
  maxAge = FRESH_FOR_MS,
): Promise<Map<string, Fresh>> {
  const out = new Map<string, Fresh>();
  const ids: string[] = [];
  new Set(items.map((p) => p.id)).forEach((id) => {
    const k = known.get(id);
    if (k && now - k.checkedAt <= maxAge) out.set(id, k);
    else if (now - (tried.get(id) ?? -Infinity) >= RETRY_MS) ids.push(id);
  });
  if (tried.size > KNOWN_MAX) tried.clear();
  ids.forEach((id) => tried.set(id, now));
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += PER_REQUEST) chunks.push(ids.slice(i, i + PER_REQUEST));
  const run = async (chunk: string[]) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await postApi('/api/fresh', { ids: chunk }, controller.signal);
      if (!res.ok) return;
      const data = (await res.json()) as { items?: Fresh[] };
      (Array.isArray(data.items) ? data.items : []).forEach((f) => {
        if (!f || typeof f.id !== 'string' || !chunk.includes(f.id) || !valid(f)) return;
        out.set(f.id, f);
        if (f.status === 'unknown') return;
        if (known.size >= KNOWN_MAX) known.delete(known.keys().next().value as string);
        known.set(f.id, f);
      });
    } catch {
      // egal: dann bleibt der bisherige Stand
    } finally {
      clearTimeout(timer);
    }
  };
  for (let i = 0; i < chunks.length; i += 2) await Promise.all(chunks.slice(i, i + 2).map(run));
  return out;
}

function valid(f: Fresh): boolean {
  if (f.status === 'unknown') return true;
  if (typeof f.checkedAt !== 'number') return false;
  if (f.status === 'soldout') return true;
  return f.status === 'ok' && typeof f.price === 'number' && f.price > 0 && /^https:\/\//.test(f.url ?? '');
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
