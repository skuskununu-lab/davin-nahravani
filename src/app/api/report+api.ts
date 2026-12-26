/** POST /api/report – ein KI-Bild („Am Model“) melden. Landet im Posteingang (inbox.server.ts). */
import { guard } from '@/services/guard.server';
import { addToInbox } from '@/services/inbox.server';
import { REPORT_NOTE_MAX, REPORT_REASONS, type ReportReason } from '@/services/reportReasons';
import { scoped } from '@/services/requestScope.server';
import { resetSubrequests } from '@/services/subrequests.server';

/** ~2 MB Text: ein „Am Model“-Foto ist ca. 0,5–1,5 MB */
const MAX_IMAGE = 2_800_000;

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : undefined);

/** eigene Zähler je Anfrage (requestScope.server.ts) */
export const POST = scoped(handlePOST);

async function handlePOST(request: Request): Promise<Response> {
  resetSubrequests();
  const blocked = await guard(request, 'report');
  if (blocked) return blocked;
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: 'bad_request' }, { status: 400 });
  }
  const reason = body.reason as ReportReason;
  const image = typeof body.image === 'string' ? body.image : '';
  const imageOk =
    image.length < MAX_IMAGE && (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image) || /^https:\/\/\S+$/.test(image));
  if (!REPORT_REASONS.includes(reason) || !imageOk) return Response.json({ error: 'bad_request' }, { status: 400 });
  const items = (Array.isArray(body.items) ? body.items : []).slice(0, 8).map((i) => {
    const item = (i ?? {}) as Record<string, unknown>;
    const url = text(item.url, 500);
    return { name: text(item.name, 120) ?? '', brand: text(item.brand, 60), url: url?.startsWith('https://') ? url : undefined };
  });
  const stored = await addToInbox('report', {
    at: new Date().toISOString(),
    kind: 'tryon',
    reason,
    note: text(body.note, REPORT_NOTE_MAX),
    gender: body.gender === 'men' ? 'men' : 'women',
    items,
    image,
  });
  return Response.json({ ok: true, stored });
}
