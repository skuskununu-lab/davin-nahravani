/**
 * Produktsuche aus der App heraus: jede Suche und jede Foto-Prüfung ist eine eigene Server-Anfrage
 * (/api/search, /api/photo-check). Grund: EAS Hosting erlaubt pro Server-Anfrage nur 10 Abrufe nach draußen,
 * ein ganzes Outfit braucht aber ca. 20 Suchen.
 */
import { postApi } from '@/services/api';
import { measure, type Trace } from '@/services/timing';
import type { Product } from '@/services/types';

import { loadPhotoData } from './photoData';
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
// Schuhe: erst 1 Foto je Schuh, nur unklare bekommen weitere (Davin 21.12., S3) → 4 Schuhe pro Paket
// (weniger Pakete = der lange Regel-Text wird seltener mitgeschickt)
const SHOE_BATCH = 4;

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

async function post<T>(path: string, body: unknown, timeoutMs: number, trace?: Trace): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await postApi(path, body, controller.signal, trace?.id);
    // Fehlerseiten (z. B. 429 Tageslimit) ohne Fehler-JSON zählen in der Zeitmessung als „HTTP …“
    if (!res.ok && !(res.headers.get('content-type') ?? '').includes('json')) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

/** trace = Zeitmessung der Outfit-Anfrage (timing.ts): misst jede Suche und Foto-Prüfung, ändert nichts am Ergebnis */
export function remoteProvider(trace?: Trace): ProductProvider {
  return {
    id: 'channel3',
    async search(query: ProductQuery): Promise<Product[]> {
      let data: { products?: Product[]; error?: { reason?: ProductSourceError['reason']; message?: string } };
      photoCheckStats.searches++;
      try {
        data = await measure(trace, trace?.phase === 'nachsuche' ? 'nachsuche' : 'search', async () => {
          const d = await post<typeof data>('/api/search', { query }, SEARCH_TIMEOUT_MS, trace);
          if (d.error) throw new ProductSourceError(d.error.reason ?? 'http', d.error.message ?? 'bad response');
          return d;
        });
      } catch (error) {
        if (error instanceof ProductSourceError) throw error;
        throw new ProductSourceError('network', error instanceof Error ? error.message : String(error));
      }
      if (data.error || !Array.isArray(data.products)) {
        throw new ProductSourceError(data.error?.reason ?? 'http', data.error?.message ?? 'bad response');
      }
      return data.products;
    },
    async pickPhotos(products, onPart): Promise<Map<string, string | null> | null> {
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
      // schon bekannte Teile sofort melden, jedes weitere Paket, sobald es fertig ist (Davin 22.12., Phase 4)
      if (out.size) onPart?.(new Map(out));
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
          return measure(trace, 'photo-check', async () => {
            const d = await post<{
              results?: Record<string, string | null> | null;
              model?: string | null;
              usage?: { tokens?: Record<string, { in: number; out: number }> };
              error?: string | null;
            }>('/api/photo-check', { products: batch, photos: await loadPhotoData(batch) }, PHOTO_TIMEOUT_MS, trace);
            // keine Antwort der KI = fehlgeschlagener Schritt (die Teile bleiben dann draußen, wie bisher)
            if (!d.results) throw new Error(d.error ? `photo-check: ${d.error.slice(0, 40)}` : 'no result');
            return d;
          })
            .then((d) => {
              if (d.model) photoCheckStats.models[d.model] = (photoCheckStats.models[d.model] ?? 0) + 1;
              Object.entries(d.usage?.tokens ?? {}).forEach(([m, t]) => {
                const sum = (photoCheckStats.tokens[m] ??= { in: 0, out: 0 });
                sum.in += t.in;
                sum.out += t.out;
              });
              return d.results ?? null;
            })
            .then((results) => {
              if (results) onPart?.(new Map(Object.entries(results)));
              return results;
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
