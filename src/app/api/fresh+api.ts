/**
 * POST /api/fresh – aktueller Preis und Verfügbarkeit angezeigter Teile (Davin 21.12.).
 * Body: { ids: ["c3-…", …] } (höchstens 8). Nutzt nur die KOSTENLOSE Produkt-Abfrage von Channel3,
 * keine Suche. Was nicht geprüft werden konnte, kommt als „unknown“ zurück (die App ändert dann nichts).
 */
import { guard } from '@/services/guard.server';
import { channel3Config, FRESH_ID, refreshProducts } from '@/services/products/channel3.server';
import { scoped, timed } from '@/services/requestScope.server';

/** 10 Abrufe je Anfrage bei EAS Hosting: 1 für den Wächter, bis 8 Teile, 1 Reserve */
const MAX_IDS = 8;

/** eigene Zähler je Anfrage (requestScope.server.ts) */
export const POST = scoped(handlePOST);

async function handlePOST(request: Request): Promise<Response> {
  let body: { ids?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: 'bad_request' }, { status: 400 });
  }
  const ids = Array.isArray(body.ids)
    ? [...new Set(body.ids.filter((id): id is string => typeof id === 'string' && FRESH_ID.test(id)))].slice(0, MAX_IDS)
    : [];
  if (!ids.length) return Response.json({ error: 'bad_request' }, { status: 400 });
  const config = channel3Config();
  if (!config) return Response.json({ items: ids.map((id) => ({ id, status: 'unknown' })) });
  const blocked = await guard(request, 'fresh');
  if (blocked) return blocked;
  const items = await timed('fresh', () => refreshProducts(ids, config));
  return Response.json({ items });
}
