/**
 * POST /api/fresh – aktueller Preis und Verfügbarkeit angezeigter Teile (Davin 21.12.).
 * Body: { ids: ["sh-…", "c3-…", …] } (höchstens 8). Nutzt nur die KOSTENLOSEN Produkt-Abfragen der Quellen,
 * keine Suche. Was nicht geprüft werden konnte, kommt als „unknown“ zurück (die App ändert dann nichts).
 */
import { guard, readJson } from '@/services/guard.server';
import { knownId, refreshLive } from '@/services/products/sources.server';
import { scoped, timed } from '@/services/requestScope.server';

/** 10 Abrufe je Anfrage bei EAS Hosting: 1 für den Wächter, bis 8 Teile, 1 Reserve */
const MAX_IDS = 8;

/** eigene Zähler je Anfrage (requestScope.server.ts) */
export const POST = scoped(handlePOST);

async function handlePOST(request: Request): Promise<Response> {
  const blocked = await guard(request, 'fresh');
  if (blocked) return blocked;
  const body = await readJson<{ ids?: unknown }>(request, 10_000);
  if (body instanceof Response) return body;
  const ids = Array.isArray(body.ids)
    ? [...new Set(body.ids.filter(knownId))].slice(0, MAX_IDS)
    : [];
  if (!ids.length) return Response.json({ error: 'bad_request' }, { status: 400 });
  const items = await timed('fresh', () => refreshLive(ids));
  return Response.json({ items });
}
