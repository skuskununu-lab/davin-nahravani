/** POST /api/feedback – Feedback aus der App. Landet im Posteingang (inbox.server.ts). */
import { guard, readJson } from '@/services/guard.server';
import { addToInbox } from '@/services/inbox.server';
import { scoped } from '@/services/requestScope.server';
import { resetSubrequests } from '@/services/subrequests.server';

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** eigene Zähler je Anfrage (requestScope.server.ts) */
export const POST = scoped(handlePOST);

async function handlePOST(request: Request): Promise<Response> {
  resetSubrequests();
  const blocked = await guard(request, 'feedback');
  if (blocked) return blocked;
  const body = await readJson<Record<string, unknown>>(request, 20_000);
  if (body instanceof Response) return body;
  const message = text(body.message, 2000);
  if (message.length < 2) return Response.json({ error: 'bad_request' }, { status: 400 });
  const stored = await addToInbox('feedback', {
    at: new Date().toISOString(),
    message,
    locale: body.locale === 'en' ? 'en' : 'de',
    appVersion: text(body.appVersion, 20),
    os: text(body.os, 40),
    model: text(body.model, 60) || undefined,
  });
  return Response.json({ ok: true, stored });
}
