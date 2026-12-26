/** POST /api/auth/apple – Apple-identityToken prüfen, Anmelde-Ausweis zurückgeben. */
import { verifyAppleToken } from '@/services/account/apple.server';
import { createSession, hasAuthSecret } from '@/services/account/session.server';
import { guard } from '@/services/guard.server';
import { scoped } from '@/services/requestScope.server';
import { resetSubrequests } from '@/services/subrequests.server';

/** eigene Zähler je Anfrage (requestScope.server.ts) */
export const POST = scoped(handlePOST);

async function handlePOST(request: Request): Promise<Response> {
  resetSubrequests();
  const blocked = await guard(request, 'account');
  if (blocked) return blocked;
  if (!hasAuthSecret()) return Response.json({ error: 'not_configured' }, { status: 501 });
  let body: { identityToken?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: 'bad_request' }, { status: 400 });
  }
  try {
    const apple = await verifyAppleToken(String(body.identityToken ?? ''));
    if (!apple) return Response.json({ error: 'invalid' }, { status: 401 });
    const uid = `apple:${apple.sub}`;
    return Response.json({ token: await createSession(uid), uid, email: apple.email });
  } catch (error) {
    console.warn('[auth/apple]', error);
    return Response.json({ error: 'failed' }, { status: 502 });
  }
}
