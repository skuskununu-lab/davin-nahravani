/**
 * /api/daily-pool – gemeinsamer Vorrat für „Outfit des Tages“ (Davin 20.12., spart Kosten):
 * GET ?gender=women&bucket=cool → bis zu 30 fertige Outfits · POST { gender, bucket, outfit } → einstellen.
 * Ohne Upstash: GET liefert eine leere Liste, POST tut nichts (jedes Handy baut dann selbst).
 */
import { pipeline } from '@/services/inbox.server';
import { POOL_MAX, POOL_TTL_DAYS, poolKey, shareableOutfit, validPoolKey } from '@/services/dailyPool.shared';
import { guard } from '@/services/guard.server';
import { scoped } from '@/services/requestScope.server';
import { resetSubrequests } from '@/services/subrequests.server';
import type { Outfit } from '@/services/types';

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
  let body: { gender?: unknown; bucket?: unknown; outfit?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: 'bad_request' }, { status: 400 });
  }
  if (!validPoolKey(body.gender, body.bucket)) return Response.json({ error: 'bad_request' }, { status: 400 });
  let outfit: Outfit | null = null;
  try {
    outfit = shareableOutfit(body.outfit as Outfit);
  } catch {
    outfit = null;
  }
  if (!outfit || outfit.request.gender !== body.gender) return Response.json({ error: 'bad_request' }, { status: 400 });
  const key = poolKey(body.gender as string, body.bucket as string);
  const stored = await pipeline([
    ['LPUSH', key, JSON.stringify(outfit)],
    ['LTRIM', key, '0', String(POOL_MAX - 1)],
    ['EXPIRE', key, String(POOL_TTL_DAYS * 24 * 60 * 60)],
  ]);
  return Response.json({ ok: true, stored: stored !== null });
}
