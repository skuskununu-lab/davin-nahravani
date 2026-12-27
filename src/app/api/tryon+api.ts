/** POST /api/tryon – Outfit "am Model": FASHN (falls Schlüssel da), sonst Googles Bild-KI mit dem Gemini-Schlüssel. */
import { hasGeminiKey } from '@/services/ai/gemini-stylist.server';
import { guard, readJson } from '@/services/guard.server';
import { quotaReached, takeQuota } from '@/services/quota.server';
import { scoped } from '@/services/requestScope.server';
import { resetSubrequests } from '@/services/subrequests.server';
import { geminiTryOn } from '@/services/tryon/geminiTryOn.server';
import { hasTryOnKey, tryOn, type TryOnPart } from '@/services/tryon/tryon.server';
import type { Slot } from '@/services/types';

/** nur echte Bereiche: der Name geht in den Auftrag an die Bild-KI */
const SLOTS: Record<Slot, true> = { head: true, outer: true, top: true, bottom: true, shoes: true, accessory: true };

/** eigene Zähler je Anfrage (requestScope.server.ts) */
export const POST = scoped(handlePOST);

async function handlePOST(request: Request): Promise<Response> {
  if (!hasTryOnKey() && !hasGeminiKey()) return Response.json({ error: 'not_configured' }, { status: 501 });
  resetSubrequests();
  const blocked = await guard(request, 'tryon');
  if (blocked) return blocked;
  const body = await readJson<{
    items?: (TryOnPart & { type?: string; label?: string })[];
    gender?: string;
    age?: number | null;
  }>(request, 20_000_000);
  if (body instanceof Response) return body;
  const items = (body.items ?? [])
    // Shop-Fotos (https) oder eigene Kleiderschrank-Fotos (kleines JPEG als data:-Adresse, max. ~2 MB)
    .filter(
      (i) =>
        typeof i?.src === 'string' &&
        (/^https:\/\//.test(i.src) || (/^data:image\/(jpeg|png|webp);base64,/.test(i.src) && i.src.length < 2_800_000)) &&
        Object.hasOwn(SLOTS, i.slot),
    )
    .map((i) => ({
      src: i.src,
      slot: i.slot,
      type: typeof i.type === 'string' ? i.type.slice(0, 20) : undefined,
      label: typeof i.label === 'string' ? i.label.slice(0, 120) : undefined,
    }))
    .slice(0, 6);
  if (!items.length) return Response.json({ error: 'bad_request' }, { status: 400 });
  const gender = body.gender === 'men' ? 'men' : 'women';
  // Tageslimit „Am Model“ (limits.ts) – erst zählen, dann das teure Bild
  const ticket = await takeQuota(request, 'model');
  if (!ticket.ok) return quotaReached(ticket.state);
  try {
    const image = hasTryOnKey()
      ? await tryOn(items, gender)
      : await geminiTryOn(items, gender, typeof body.age === 'number' ? body.age : null);
    return Response.json({ image, quota: ticket.state });
  } catch (error) {
    console.warn('[tryon]', error);
    return Response.json({ error: 'failed', quota: await ticket.refund() }, { status: 502 });
  }
}
