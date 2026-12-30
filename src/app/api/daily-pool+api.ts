/**
 * /api/daily-pool – gemeinsamer Vorrat für „Outfit des Tages“ (Davin 20.12., spart Kosten):
 * GET ?gender=women&bucket=cool → bis zu 30 fertige Outfits · POST { gender, bucket, outfit } → einstellen.
 * Ohne Upstash: GET liefert eine leere Liste, POST tut nichts (jedes Handy baut dann selbst).
 */
import { pipeline } from '@/services/inbox.server';
import { POOL_MAX, POOL_MAX_BYTES, POOL_TTL_DAYS, poolKey, shareableOutfit, validPoolKey } from '@/services/dailyPool.shared';
import { guard, readJson } from '@/services/guard.server';
import { checkableGallery } from '@/services/ai/photoCheck.server';
import { loadVerdicts } from '@/services/photoStore.server';
import { refreshLive } from '@/services/products/sources.server';
import { photoId, photoVerdictKey } from '@/services/products/types';
import { scoped } from '@/services/requestScope.server';
import { resetSubrequests } from '@/services/subrequests.server';
import type { Outfit, Product } from '@/services/types';

/** eigene Zähler je Anfrage (requestScope.server.ts) */
export const GET = scoped(handleGET);

async function handleGET(request: Request): Promise<Response> {
  resetSubrequests();
  const blocked = await guard(request, 'daily-pool');
  if (blocked) return blocked;
  const q = new URL(request.url).searchParams;
  const gender = q.get('gender');
  const bucket = q.get('bucket');
  if (!validPoolKey(gender, bucket)) return Response.json({ error: 'bad_request' }, { status: 400 });
  const result = await pipeline([['LRANGE', poolKey(gender!, bucket!), '0', String(POOL_MAX - 1)]]);
  const raw = Array.isArray(result?.[0]) ? (result![0] as string[]) : [];
  const outfits = raw.flatMap((r) => {
    try {
      const o = shareableOutfit(JSON.parse(r) as Outfit);
      return o ? [o] : [];
    } catch {
      return [];
    }
  });
  return Response.json({ outfits });
}

/** eigene Zähler je Anfrage (requestScope.server.ts) */
export const POST = scoped(handlePOST);

async function handlePOST(request: Request): Promise<Response> {
  resetSubrequests();
  const blocked = await guard(request, 'daily-pool');
  if (blocked) return blocked;
  const body = await readJson<{ gender?: unknown; bucket?: unknown; outfit?: unknown }>(request, 2 * POOL_MAX_BYTES);
  if (body instanceof Response) return body;
  if (!validPoolKey(body.gender, body.bucket)) return Response.json({ error: 'bad_request' }, { status: 400 });
  let outfit: Outfit | null = null;
  try {
    outfit = shareableOutfit(body.outfit as Outfit);
  } catch {
    outfit = null;
  }
  if (!outfit || outfit.request.gender !== body.gender) return Response.json({ error: 'bad_request' }, { status: 400 });
  // Nur Outfits, deren Fotos dieser Server selbst geprüft hat (Davin 21.12.: ein gespeichertes Outfit darf nie eine
  // Prüfung überspringen). Sonst könnte jemand ungeprüfte Bilder in das „Outfit des Tages“ anderer Leute schieben.
  if (!(await allChecked(outfit))) return Response.json({ ok: true, stored: false, reason: 'unchecked' });
  const items = await confirmed(outfit.items);
  if (!items) return Response.json({ ok: true, stored: false, reason: 'unconfirmed' });
  const key = poolKey(body.gender as string, body.bucket as string);
  const stored = await pipeline([
    ['LPUSH', key, JSON.stringify({ ...outfit, items })],
    ['LTRIM', key, '0', String(POOL_MAX - 1)],
    ['EXPIRE', key, String(POOL_TTL_DAYS * 24 * 60 * 60)],
  ]);
  return Response.json({ ok: true, stored: stored !== null });
}

/**
 * Link und Preis nennt die Produktquelle selbst (kostenlose Abfrage), nicht das Handy: sonst könnte jemand anderen Leuten
 * einen falschen Shop-Link unterschieben (Davin 27.12.). null = mindestens ein Teil ist nicht bestätigt
 */
async function confirmed(items: Product[]): Promise<Product[] | null> {
  // ohne Shop-Nummer antwortet immer der Katalog, nur er nennt auch den Link
  const states = await refreshLive(items.map((p) => p.id.replace(/^(sh-[mw]?)\d+\./, '$1')));
  const out = items.flatMap((p, i) => {
    const s = states[i];
    return s.status === 'ok' && s.url ? [{ ...p, url: s.url, shop: s.shop ?? p.shop, price: s.price }] : [];
  });
  return out.length === items.length ? out : null;
}

/** jedes Teil hat ein gespeichertes Prüf-Ergebnis, und das gezeigte Foto ist genau das freigegebene */
async function allChecked(outfit: Outfit): Promise<boolean> {
  // gleicher Schlüssel wie bei der Foto-Prüfung (nur Channel3-Fotos zählen)
  const keys = outfit.items.map((p) => photoVerdictKey(checkableGallery(p)));
  const stored = await loadVerdicts(keys);
  return outfit.items.every((p, i) => {
    const url = stored.get(keys[i])?.url;
    return typeof url === 'string' && !!p.imageUrl && photoId(url) === photoId(p.imageUrl);
  });
}
