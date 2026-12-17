/**
 * Produktsuche aus der App heraus: jede Suche und jede Foto-Prüfung ist eine eigene Server-Anfrage
 * (/api/search, /api/photo-check). Grund: EAS Hosting erlaubt pro Server-Anfrage nur 10 Abrufe nach draußen,
 * ein ganzes Outfit braucht aber ca. 20 Suchen.
 */
import { api } from '@/services/api';
import type { Product } from '@/services/types';

import { deviceVerdicts, rememberVerdicts } from './photoVerdicts';
import { photoVerdictKey, ProductSourceError, type ProductProvider, type ProductQuery } from './types';

const SEARCH_TIMEOUT_MS = 15_000;
const PHOTO_TIMEOUT_MS = 30_000;
/**
 * so viele Teile prüft der Server pro Anfrage. Kleinere Pakete laufen gleichzeitig und jedes ist schneller fertig
 * (die KI schreibt pro Paket weniger) – gleiches Modell, gleiche Regeln, gleiche Qualität (Davin 17.12.: schneller,
 * ohne Qualität zu senken). Kostet nur den kurzen Regel-Text pro Paket zusätzlich (ca. 0,3–0,5 ct pro Anfrage).
 */
const PHOTO_BATCH = 4;
// Schuhe: 4 Fotos je Schuh → 2 Schuhe pro Paket
const SHOE_BATCH = 2;

/** Zur Fehlersuche (Live-Test): wie viele Foto-Prüfungen liefen, wie viele scheiterten, längste Dauer */
export const photoCheckStats = {
  calls: 0,
  failed: 0,
  slowestMs: 0,
  models: {} as Record<string, number>,
  /** KI-Bausteine der Foto-Prüfungen (zur Kostenmessung) */
  tokens: {} as Record<string, { in: number; out: number }>,
  /** Produktsuchen (Channel3) dieser Anfragen */
  searches: 0,
};

async function post<T>(path: string, body: unknown, timeoutMs: number): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(api(path), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export function remoteProvider(): ProductProvider {
  return {
    id: 'channel3',
    async search(query: ProductQuery): Promise<Product[]> {
      let data: { products?: Product[]; error?: { reason?: ProductSourceError['reason']; message?: string } };
      photoCheckStats.searches++;
      try {
        data = await post('/api/search', { query }, SEARCH_TIMEOUT_MS);
      } catch (error) {
        throw new ProductSourceError('network', error instanceof Error ? error.message : String(error));
      }
      if (data.error || !Array.isArray(data.products)) {
        throw new ProductSourceError(data.error?.reason ?? 'http', data.error?.message ?? 'bad response');
      }
      return data.products;
    },
    async pickPhotos(products: Product[]): Promise<Map<string, string | null> | null> {
      // schon auf diesem Handy geprüfte Teile: sofort da, kein Gemini
      const out = new Map<string, string | null>();
      const store = await deviceVerdicts();
      const open = products.filter((p) => {
        const key = photoVerdictKey(p);
        if (!store.has(key)) return true;
        out.set(p.id, store.get(key) ?? null);
        return false;
      });
      if (!open.length) return out;
      // Schuhe: mehr Fotos pro Schuh (das Foto von vorne ist oft weiter hinten) → kleinere Pakete, sonst dauert es zu lange
      const batches: Product[][] = [];
      const shoes = open.filter((p) => p.slot === 'shoes');
      const rest = open.filter((p) => p.slot !== 'shoes');
      for (let i = 0; i < shoes.length; i += SHOE_BATCH) batches.push(shoes.slice(i, i + SHOE_BATCH));
      for (let i = 0; i < rest.length; i += PHOTO_BATCH) batches.push(rest.slice(i, i + PHOTO_BATCH));
      const answers = await Promise.all(
        batches.map((batch) => {
          const started = Date.now();
          photoCheckStats.calls++;
          return post<{
            results?: Record<string, string | null> | null;
            model?: string | null;
            usage?: { tokens?: Record<string, { in: number; out: number }> };
          }>('/api/photo-check', { products: batch }, PHOTO_TIMEOUT_MS)
            .then((d) => {
              if (!d.results) photoCheckStats.failed++;
              if (d.model) photoCheckStats.models[d.model] = (photoCheckStats.models[d.model] ?? 0) + 1;
              Object.entries(d.usage?.tokens ?? {}).forEach(([m, t]) => {
                const sum = (photoCheckStats.tokens[m] ??= { in: 0, out: 0 });
                sum.in += t.in;
                sum.out += t.out;
              });
              return d.results ?? null;
            })
            .catch(() => {
              photoCheckStats.failed++;
              return null;
            })
            .finally(() => {
              photoCheckStats.slowestMs = Math.max(photoCheckStats.slowestMs, Date.now() - started);
            });
        }),
      );
      if (answers.every((a) => !a)) return out.size ? out : null;
      const learned: [Product, string | null][] = [];
      answers.forEach(
        (a) =>
          a &&
          Object.entries(a).forEach(([id, url]) => {
            out.set(id, url);
            const p = open.find((x) => x.id === id);
            if (p) learned.push([p, url]);
          }),
      );
      await rememberVerdicts(learned);
      return out;
    },
  };
}
