/**
 * Produktsuche aus der App heraus: jede Suche und jede Foto-Prüfung ist eine eigene Server-Anfrage
 * (/api/search, /api/photo-check). Grund: EAS Hosting erlaubt pro Server-Anfrage nur 10 Abrufe nach draußen,
 * ein ganzes Outfit braucht aber ca. 20 Suchen.
 */
import { postApi } from '@/services/api';
import type { AiTokens } from '@/services/ai/aiCost';
import { addAi, measure, type Trace } from '@/services/timing';
import type { Product } from '@/services/types';

import { applyFresh, fetchFresh, noteSearch, RANK } from './fresh';
import { loadPhotoData, preloadPhotos } from './photoData';
import { deviceVerdicts, knownVerdict, noteCheck, rememberVerdicts, runningCheck, turnedPhoto } from './photoVerdicts';
import { wrongKind } from './pieceKind';
import { inSize, kidsSizes } from './sizes';
import {
  currentPhoto,
  photoVerdictKey,
  ProductSourceError,
  strictPhoto,
  type ProductProvider,
  type ProductQuery,
  type ShoeLook,
  fromCatalog,
} from './types';

const SEARCH_TIMEOUT_MS = 15_000;
const RATE_RETRIES = 2;
const RATE_WAIT_MS = 1_000;
const PHOTO_TIMEOUT_MS = 30_000;
/** Lager nachsehen darf ein Outfit nie lange aufhalten: danach gilt der Stand der Suche */
const STOCK_TIMEOUT_MS = 5_000;
/** Shopify: weniger Abfragen pro Sekunde, und erst sie bringen alle Fotos und Größen */
const STOCK_TIMEOUT_SHOPIFY_MS = 8_000;
/**
 * so viele Teile prüft der Server pro Anfrage: höchstens 6 Fotos (jedes ist ein eigener KI-Aufruf), weil der Server pro
 * Anfrage nur 10 Abrufe machen darf und noch welche für das Ersatz-Modell und den Speicher braucht (photoCheck.server.ts).
 */
const PHOTO_BATCH = 3;
// Schuhe: erst 1 Foto je Schuh, nur unklare bekommen ihre bis zu 3 weiteren (Davin 21.12., S3)
const SHOE_BATCH = 4;
const SHOE_REST_BATCH = 2;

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

/** Die Suche von Shopify nennt nur ein Foto, der Lager-Blick alle. Ein schon geprüftes Foto bleibt. */
const allPhotos = (p: Product, photos?: string[]): Partial<Product> =>
  photos?.length ? { gallery: photos, ...(p.imageUrl === p.gallery?.[0] ? { imageUrl: photos[0] } : {}) } : {};

/** trace = Zeitmessung der Outfit-Anfrage (timing.ts): misst jede Suche und Foto-Prüfung, ändert nichts am Ergebnis */
export function remoteProvider(trace?: Trace): ProductProvider {
  const provider: ProductProvider = {
    id: 'channel3',
    async search(query: ProductQuery): Promise<Product[]> {
      let data: { products?: Product[]; error?: { reason?: ProductSourceError['reason']; message?: string } };
      photoCheckStats.searches++;
      const ask = () => {
        noteSearch();
        return post<typeof data>('/api/search', { query }, SEARCH_TIMEOUT_MS, trace);
      };
      try {
        data = await measure(trace, trace?.phase === 'nachsuche' ? 'nachsuche' : 'search', async () => {
          let d = await ask();
          // zu viele Suchen auf einmal: etwas versetzt noch einmal fragen, statt das Teil leer zu lassen
          for (let again = 0; d.error?.reason === 'rate' && again < RATE_RETRIES; again++) {
            await new Promise((r) => setTimeout(r, RATE_WAIT_MS * (1 + Math.random())));
            d = await ask();
          }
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
      // hier schon geprüft und kein Foto passt: gar nicht erst in die Auswahl (sonst kostet es nur eine Prüf-Runde)
      const known = await deviceVerdicts();
      return data.products.filter((p) => {
        const q = { ...p, forGender: query.gender };
        return known.get(photoVerdictKey(q)) !== null || !!turnedPhoto(q);
      });
    },
    photoKnown: (p) => !!knownVerdict(p),
    turnedPhoto,
    async stock(products, wish, reserve) {
      const now = new Map<string, Product | null>();
      // vorsorglich nachsehen lohnt beim Shopify-Katalog nicht: es bremst alle anderen, und fast nichts ist ausverkauft
      if (reserve) products = products.filter((p) => !fromCatalog(p.id));
      const shoes = products.some((p) => p.slot === 'shoes');
      const rank = reserve ? RANK.reserve : shoes ? RANK.shoes : RANK.normal;
      // nach dem Lager kommt die Foto-Prüfung: die Fotos laden schon, während die Lager-Abfrage läuft
      if (!reserve)
        void deviceVerdicts().then((known) => {
          // Teile aus dem Shopify-Katalog: ihre Fotos stehen erst nach dem Lager-Blick fest
          const open = products.filter((p) => !fromCatalog(p.id) && !known.has(photoVerdictKey(p)));
          preloadPhotos(open, shoes ? 'first' : undefined);
        });
      const maxWait = products.some((p) => fromCatalog(p.id)) ? STOCK_TIMEOUT_SHOPIFY_MS : STOCK_TIMEOUT_MS;
      const look = () => fetchFresh(products, Date.now(), undefined, maxWait, rank);
      const fresh = await (reserve ? look() : measure(trace, 'stock', look));
      products.forEach((p) => {
        const f = fresh.get(p.id);
        if (!f || f.status === 'unknown') return;
        const next = { ...applyFresh(p, f), ...allPhotos(p, f.status === 'ok' ? f.photos : undefined) };
        const wrong = f.status === 'soldout' || wrongKind(p, f.category) || kidsSizes(f.sizes);
        now.set(p.id, wrong || inSize(next, wish) === false ? null : next);
      });
      return now;
    },
    async pickPhotos(products, onPart, enough): Promise<Map<string, string | null> | null> {
      // schon auf diesem Handy geprüfte Teile: sofort da, kein Gemini
      const out = new Map<string, string | null>();
      const store = await deviceVerdicts();
      const open = products.filter((p) => {
        const key = photoVerdictKey(p);
        if (!store.has(key)) return true;
        out.set(p.id, currentPhoto(p, store.get(key) ?? null));
        return false;
      });
      // schon bekannte Teile sofort melden, jedes weitere Paket, sobald es fertig ist (Davin 22.12., Phase 4)
      if (out.size) onPart?.(new Map(out));
      if (!open.length) return out;
      // läuft die Prüfung eines Teils gerade schon (andere Runde, Tauschen), deren Ergebnis nehmen
      const busy = open.filter(runningCheck);
      if (busy.length) {
        const free = open.filter((p) => !busy.includes(p));
        const parts = await Promise.all([
          free.length ? provider.pickPhotos!(free, onPart, enough) : null,
          Promise.all(busy.map(runningCheck)).then(() => provider.pickPhotos!(busy, onPart, enough)),
        ]);
        parts.forEach((part) => part?.forEach((url, id) => out.set(id, url)));
        return out.size || parts.some(Boolean) ? out : null;
      }
      const shoes = open.filter((p) => p.slot === 'shoes');
      const rest = open.filter((p) => p.slot !== 'shoes');
      const split = (list: Product[], size: number) =>
        Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
      const batches = [...split(shoes, SHOE_BATCH), ...split(rest, PHOTO_BATCH)];
      type Answer = {
        results?: Record<string, string | null> | null;
        /** Schuhe, bei denen erst die weiteren Fotos entscheiden (Ergebnis des ersten Fotos) */
        unclear?: Record<string, string | null>;
        model?: string | null;
        usage?: { tokens?: Record<string, { in: number; out: number }>; calls?: AiTokens[] };
        error?: string | null;
      };
      /** eine Prüf-Anfrage; fertige Teile zählen sofort und werden gemerkt (auch wenn die App danach geschlossen wird) */
      const ask = async (batch: Product[], look?: ShoeLook, unclear?: Answer['unclear']): Promise<Answer | null> => {
        const started = Date.now();
        photoCheckStats.calls++;
        try {
          // Laden der Fotos und die Prüfung selbst einzeln messen (Davin 22.12.: wo geht die Zeit hin?)
          const photos = await measure(trace, 'photo-load', () => loadPhotoData(batch, look));
          // Schuhe: die meisten brauchen den zweiten Blick, ihre weiteren Fotos laden schon während des ersten
          if (look === 'first') preloadPhotos(batch, 'rest');
          const d = await measure(trace, 'photo-check', async () => {
            const a = await post<Answer>(
              '/api/photo-check',
              { products: batch, photos: photos ?? (look && {}), look, unclear, turned: true },
              PHOTO_TIMEOUT_MS,
              trace,
            );
            addAi(trace, batch[0].slot === 'shoes' ? 'schuhe' : 'kleidung', a.usage?.calls);
            // keine Antwort der KI = fehlgeschlagener Schritt (die Teile bleiben dann draußen, wie bisher)
            if (!a.results) throw new Error(a.error ? `photo-check: ${a.error.slice(0, 40)}` : 'no result');
            return a;
          });
          if (d.model) photoCheckStats.models[d.model] = (photoCheckStats.models[d.model] ?? 0) + 1;
          Object.entries(d.usage?.tokens ?? {}).forEach(([m, t]) => {
            const sum = (photoCheckStats.tokens[m] ??= { in: 0, out: 0 });
            sum.in += t.in;
            sum.out += t.out;
          });
          const answer = new Map(Object.entries(d.results!));
          void rememberVerdicts(batch.filter((p) => answer.has(p.id)).map((p) => [p, answer.get(p.id) ?? null]));
          const part = new Map([...answer].map(([id, url]) => [id, strictPhoto(url)]));
          part.forEach((url, id) => out.set(id, url));
          if (part.size) onPart?.(part);
          return d;
        } catch {
          photoCheckStats.failed++;
          return null;
        } finally {
          photoCheckStats.slowestMs = Math.max(photoCheckStats.slowestMs, Date.now() - started);
        }
      };
      const check = async (batch: Product[]) => {
        if (batch[0].slot !== 'shoes') return ask(batch);
        // Schuhe: erst nur das erste Foto (klare Paare sind sofort da), dann die weiteren der unklaren
        const first = await ask(batch, 'first');
        const unclear = first?.unclear ?? {};
        const more = batch.filter((p) => p.id in unclear);
        if (more.length && !enough?.()) await Promise.all(split(more, SHOE_REST_BATCH).map((part) => ask(part, 'rest', unclear)));
        return first;
      };
      const answers = await Promise.all(batches.map((batch) => noteCheck(batch, check(batch))));
      if (answers.every((a) => !a)) return out.size ? out : null;
      return out;
    },
  };
  return provider;
}
