/** GET /api/quota – wie viele KI-Anfragen heute noch übrig sind (Anzeige in der App). Zählt nichts. */
import { guard } from '@/services/guard.server';
import { peekQuota } from '@/services/quota.server';
import { scoped } from '@/services/requestScope.server';
import { resetSubrequests } from '@/services/subrequests.server';

/** eigene Zähler je Anfrage (requestScope.server.ts) */
export const GET = scoped(handleGET);

async function handleGET(request: Request): Promise<Response> {
  resetSubrequests();
  const blocked = await guard(request, 'quota');
  if (blocked) return blocked;
  return Response.json({ quota: await peekQuota(request) });
}
