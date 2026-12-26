/** GET /api/auth/google/callback – Google schickt hierher zurück; wir geben der App den Anmelde-Ausweis. */
import { allowedReturn, exchangeGoogleCode, hasGoogleLogin } from '@/services/account/google.server';
import { authRedirect, createSession, verifyPayload } from '@/services/account/session.server';
import { scoped } from '@/services/requestScope.server';
import { resetSubrequests } from '@/services/subrequests.server';

/** eigene Zähler je Anfrage (requestScope.server.ts) */
export const GET = scoped(handleGET);

async function handleGET(request: Request): Promise<Response> {
  resetSubrequests();
  const q = new URL(request.url).searchParams;
  const state = await verifyPayload<{ r: string; exp: number }>(q.get('state') ?? '');
  if (!state || !allowedReturn(state.r)) return new Response('Anmeldung abgelaufen. Bitte in der App nochmal versuchen.', { status: 400 });
  const back = (fields: Record<string, string | undefined>) => authRedirect(state.r, fields);
  if (!hasGoogleLogin()) return back({ error: 'not_configured' });
  const code = q.get('code');
  if (!code) return back({ error: q.get('error') === 'access_denied' ? 'cancelled' : 'failed' });
  try {
    const google = await exchangeGoogleCode(request, code);
    if (!google) return back({ error: 'failed' });
    const uid = `google:${google.sub}`;
    return back({ token: await createSession(uid), uid, name: google.name, email: google.email });
  } catch (error) {
    console.warn('[auth/google]', error);
    return back({ error: 'failed' });
  }
}
