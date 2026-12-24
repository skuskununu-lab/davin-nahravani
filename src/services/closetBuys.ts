/**
 * Kaufempfehlungen zu einem Schrank-Outfit als echte Shop-Teile.
 * Läuft erst, wenn man das Outfit anschaut: pro Idee eine Produktsuche, dann EINE Foto-Prüfung für die besten Treffer
 * (nur das Teil, kein Model, Schuhe als Paar von vorne). Ergebnisse werden 3 Tage auf dem Handy gemerkt,
 * damit „Neu mischen“ oder erneutes Anschauen nichts mehr kostet.
 */
import { pairScore } from '@/services/ai/engine';
import { fitsAudience } from '@/services/ai/intent';
import { needsRefresh } from '@/services/products/fresh';
import { wrongKind } from '@/services/products/pieceKind';
import { remoteProvider } from '@/services/products/remote';
import { inSize } from '@/services/products/sizes';
import { ProductSourceError, isAngledFallback, turnOf, withoutMark, type ProductProvider } from '@/services/products/types';
import { normalizeRequest, type BuyIdea, type Outfit, type Product } from '@/services/types';
import { loadJson, saveJson } from '@/state/storage';

import { ideaCap } from './closet';

const KEY = 'ob.closetBuys.v1';
const MAX_ENTRIES = 60;
const TTL_MS = 3 * 24 * 60 * 60 * 1000;
/** so viele Treffer je Idee gehen in die Foto-Prüfung (Schuhe: mehr, Paar-Fotos von vorne sind selten – Live-Test 17.12.) */
const CANDIDATES = 3;
const SHOE_CANDIDATES = 4;

export interface BuyPick {
  idea: BuyIdea;
  product: Product;
}

export interface BuyResult {
  picks: BuyPick[];
  /** credits = Produktsuche gerade leer; down = Suche oder Foto-Prüfung nicht erreichbar */
  error?: 'credits' | 'down';
}

/** more = weitere Treffer derselben Suche mit geprüftem Foto: Ersatz, wenn das Teil ausverkauft ist (kostet nichts) */
type Entry = { at: number; product: Product | null; more?: Product[] };
let memory: Map<string, Entry> | null = null;
const byOutfit = new Map<string, BuyResult>();

async function store(): Promise<Map<string, Entry>> {
  memory ??= new Map(await loadJson<[string, Entry][]>(KEY, []));
  return memory;
}

/** schon geladene Empfehlungen eines Outfits (für sofortiges Anzeigen beim Zurückwechseln) */
export function cachedBuys(outfitId: string): BuyResult | undefined {
  return byOutfit.get(outfitId);
}

export async function findBuys(outfit: Outfit, provider: ProductProvider = remoteProvider()): Promise<BuyResult> {
  const known = byOutfit.get(outfit.id);
  if (known && !known.error) return known;
  const ideas = outfit.closet?.ideas ?? [];
  const req = normalizeRequest(outfit.request);
  const cache = await store();
  const keyOf = (idea: BuyIdea) =>
    `${req.gender}|${idea.slot}|${idea.type}|${idea.query.toLowerCase()}|${ideaCap(idea, ideas, req) ?? ''}`;
  const now = Date.now();
  const chosen = new Map<BuyIdea, Product | null>();
  const hits = new Map<BuyIdea, Product[]>();
  const open = ideas.filter((idea) => {
    const hit = cache.get(keyOf(idea));
    if (!hit || now - hit.at >= TTL_MS) return true;
    hits.set(idea, hit.product ? [hit.product, ...(hit.more ?? [])] : []);
    return false;
  });
  // gemerkte Teile: kostenlos nachsehen, ob es sie noch gibt; ausverkauft → der nächste Treffer von damals
  const stock = await provider.stock?.(needsRefresh([...hits.values()].flat()), req);
  hits.forEach((list, idea) => {
    const p = list.find((q) => stock?.get(q.id) !== null && inSize(q, req) !== false);
    chosen.set(idea, p ? (stock?.get(p.id) ?? p) : null);
  });

  let error: BuyResult['error'];
  if (open.length) {
    // 1. suchen (alle gleichzeitig)
    const found = await Promise.all(
      open.map(async (idea) => {
        const cap = ideaCap(idea, ideas, req);
        try {
          const list = await provider.search({
            gender: req.gender,
            slot: idea.slot,
            type: idea.type,
            text: idea.query,
            maxPrice: cap,
            tier: req.budget,
            styles: req.styles,
            limit: 30,
          });
          const ranked = list
            .map((p) => ({ ...p, slot: idea.slot, type: idea.type, forGender: req.gender }))
            .filter((p) => fitsAudience(p, req.gender) && (!cap || p.price <= cap))
            .filter((p) => !wrongKind(p) && !provider.turnedPhoto?.(p))
            .map((p, rank) => ({ p, s: outfit.items.reduce((sum, o) => sum + pairScore(p, o), 0) - rank * 0.15 }))
            .sort((a, b) => b.s - a.s)
            .map((x) => x.p);
          // nur direkt Kaufbares in der eigenen Größe (Davin 23.12.): alles andere braucht auch keine Foto-Prüfung.
          // Fällt etwas weg, rücken die nächsten Treffer nach; geprüft werden nie mehr als n Fotos.
          const n = idea.slot === 'shoes' ? SHOE_CANDIDATES : CANDIDATES;
          const best: Product[] = [];
          for (let at = 0; best.length < n && at < Math.min(ranked.length, n * 3); at += n) {
            const part = ranked.slice(at, at + n);
            const now = await provider.stock?.(part, req);
            best.push(...part.filter((p) => now?.get(p.id) !== null).map((p) => now?.get(p.id) ?? p));
          }
          return best.slice(0, n);
        } catch (e) {
          error = e instanceof ProductSourceError && e.reason === 'credits' ? 'credits' : (error ?? 'down');
          return null;
        }
      }),
    );
    // 2. Fotos prüfen (ein Aufruf für alle Treffer; schon geprüfte Teile kosten nichts)
    const all = found.flatMap((list) => list ?? []);
    const verdicts = all.length && provider.pickPhotos ? await provider.pickPhotos(all) : null;
    if (all.length && !verdicts) error ??= 'down';
    const learned: [string, Entry][] = [];
    open.forEach((idea, i) => {
      const list = found[i];
      if (!list || (list.length && !verdicts)) return; // Fehler: nicht merken, beim nächsten Mal neu versuchen
      const ok = list
        .filter((p) => typeof verdicts?.get(p.id) === 'string')
        .sort((a, b) => {
          const ua = verdicts!.get(a.id) as string;
          const ub = verdicts!.get(b.id) as string;
          return Number(isAngledFallback(ua)) - Number(isAngledFallback(ub)) || turnOf(ua) - turnOf(ub);
        });
      const [product = null, ...more] = ok.map((p) => ({
        ...p,
        imageUrl: withoutMark(verdicts!.get(p.id) as string),
        photoOk: true,
      }));
      chosen.set(idea, product);
      learned.push([keyOf(idea), { at: now, product, more }]);
    });
    if (learned.length) {
      learned.forEach(([k, v]) => {
        cache.delete(k);
        cache.set(k, v);
      });
      while (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value as string);
      await saveJson(KEY, [...cache.entries()]);
    }
  }

  // 3. zusammen nie über dem Outfit-Budget: zuerst fallen die zuletzt genannten (weniger wichtigen) Ideen weg
  const picks: BuyPick[] = ideas
    .map((idea) => ({ idea, product: chosen.get(idea) ?? null }))
    .filter((x): x is BuyPick => !!x.product);
  if (req.maxBudget) {
    while (picks.length && picks.reduce((sum, x) => sum + x.product.price, 0) > req.maxBudget) picks.pop();
  }
  const result: BuyResult = error ? { picks, error } : { picks };
  byOutfit.set(outfit.id, result);
  return result;
}

/** nur für Tests */
export function resetClosetBuys(): void {
  memory = null;
  byOutfit.clear();
}

/** nach „Alle Daten löschen“: auch im Arbeitsspeicher vergessen */
export function forgetBuys(): void {
  memory = null;
  byOutfit.clear();
}
