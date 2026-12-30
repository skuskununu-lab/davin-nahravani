/** POST /api/closet – KI stellt Outfits aus dem eigenen Schrank zusammen. Nur Text, keine Fotos. */
import { closetPlanGemini } from '@/services/ai/closet.server';
import { hasGeminiKey } from '@/services/ai/gemini-stylist.server';
import type { ClosetAiBody } from '@/services/closet';
import { guard, readJson } from '@/services/guard.server';
import { quotaReached, takeQuota } from '@/services/quota.server';
import { scoped } from '@/services/requestScope.server';
import { resetSubrequests } from '@/services/subrequests.server';

const MAX_ITEMS = 150;
/** nur Text: ein Teil braucht etwa 300 Zeichen */
const MAX_BODY = 200_000;

/** eigene Zähler je Anfrage (requestScope.server.ts) */
export const POST = scoped(handlePOST);

async function handlePOST(request: Request): Promise<Response> {
  if (!hasGeminiKey()) return Response.json({ available: false });
  resetSubrequests();
  const blocked = await guard(request, 'closet');
  if (blocked) return blocked;
  const body = await readJson<ClosetAiBody>(request, MAX_BODY);
  if (body instanceof Response) return body;
  if (!Array.isArray(body?.items) || !body.items.length || !body.request?.gender) {
    return Response.json({ error: 'missing items' }, { status: 400 });
  }
  // Schrank-Outfits sind auch eine KI-Runde (limits.ts)
  const ticket = await takeQuota(request, 'outfits');
  if (!ticket.ok) return quotaReached(ticket.state);
  try {
    const outfits = await closetPlanGemini({
      items: body.items.slice(0, MAX_ITEMS),
      request: { ...body.request, styles: Array.isArray(body.request.styles) ? body.request.styles : [] },
      locale: body.locale === 'en' ? 'en' : 'de',
      taste: body.taste && typeof body.taste === 'object' ? body.taste : undefined,
      avoid: Array.isArray(body.avoid) ? body.avoid.slice(0, 12) : [],
    });
    return Response.json({ available: true, outfits, quota: ticket.state });
  } catch (error) {
    console.warn('[closet] failed', error);
    return Response.json({ available: true, error: 'failed', quota: await ticket.refund() });
  }
}
