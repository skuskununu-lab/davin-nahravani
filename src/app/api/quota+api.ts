/**
 * GET /api/quota – wie viele KI-Anfragen diesen Monat noch übrig sind (Anzeige in der App). Zählt nichts.
 * POST /api/quota – die letzte Runde hat kein einziges Outfit gebracht: gutschreiben (höchstens EMPTY_REFUNDS im Monat).
 */
import { guard } from '@/services/guard.server';
import { peekQuota, refundEmptyRound } from '@/services/quota.server';
import { scoped } from '@/services/requestScope.server';
import { resetSubrequests } from '@/services/subrequests.server';

/** eigene Zähler je Anfrage (requestScope.server.ts) */
export const GET = scoped(handleGET);
export const POST = scoped(handlePOST);

async function handleGET(request: Request): Promise<Response> {
  resetSubrequests();
  const blocked = await guard(request, 'quota');
  if (blocked) return blocked;
  return Response.json({ quota: await peekQuota(request) });
}

async function handlePOST(request: Request): Promise<Response> {
  resetSubrequests();
  const blocked = await guard(request, 'quota');
  if (blocked) return blocked;
  return Response.json({ quota: await refundEmptyRound(request) });
}
