/**
 * POST /api/search – eine einzige Produktsuche (Quellen: sources.server.ts) für die App.
 * Die App ruft das pro Teil einzeln auf: EAS Hosting erlaubt pro Server-Anfrage nur 10 Abrufe nach draußen.
 */
import { liveProducts } from '@/services/products/sources.server';
import { ProductSourceError, type ProductQuery } from '@/services/products/types';
import { guard } from '@/services/guard.server';
import { scoped, timed } from '@/services/requestScope.server';
import { resetSubrequests } from '@/services/subrequests.server';

/** eigene Zähler je Anfrage (requestScope.server.ts) */
export const POST = scoped(handlePOST);

async function handlePOST(request: Request): Promise<Response> {
  let body: { query?: ProductQuery };
  try {
    body = (await request.json()) as { query?: ProductQuery };
  } catch {
    return Response.json({ error: { reason: 'http', message: 'invalid json' } }, { status: 400 });
  }
  const live = liveProducts();
  if (!live) return Response.json({ error: { reason: 'auth', message: 'no product source' } }, { status: 503 });
  if (!body.query?.gender || !body.query.slot) {
    return Response.json({ error: { reason: 'http', message: 'missing query' } }, { status: 400 });
  }
  resetSubrequests();
  const blocked = await guard(request, 'search');
  if (blocked) return blocked;
  try {
    const query = { ...body.query, limit: Math.min(body.query.limit ?? 30, 30) };
    return Response.json({ products: await timed('products', () => live.search(query)) });
  } catch (error) {
    const reason = error instanceof ProductSourceError ? error.reason : 'network';
    const message = (error instanceof Error ? error.message : String(error)).slice(0, 300);
    return Response.json({ error: { reason, message } }, { status: 502 });
  }
}
