/** POST /api/auth/apple/callback – Apple schickt das Formular hierher zurück; wir geben der App den Anmelde-Ausweis. */
import { hasAppleWebLogin, verifyAppleToken } from '@/services/account/apple.server';
import { allowedReturn, authRedirect, createSession, verifyPayload } from '@/services/account/session.server';
import { scoped } from '@/services/requestScope.server';
import { resetSubrequests } from '@/services/subrequests.server';

/** eigene Zähler je Anfrage (requestScope.server.ts) */
export const POST = scoped(handlePOST);

async function handlePOST(request: Request): Promise<Response> {
  resetSubrequests();
  // Apple schickt ein normales Formular (application/x-www-form-urlencoded)
  const text = await request.text().catch(() => '');
  if (text.length > 20_000) return new Response('Bad request', { status: 400 });
  const form = new URLSearchParams(text);
  const field = (k: string) => form.get(k) ?? '';
  const state = await verifyPayload<{ r: string; exp: number }>(field('state'));
  if (!state || !allowedReturn(state.r)) return new Response('Anmeldung abgelaufen. Bitte in der App nochmal versuchen.', { status: 400 });
  const back = (fields: Record<string, string | undefined>) => authRedirect(state.r, fields);
  if (!hasAppleWebLogin()) return back({ error: 'not_configured' });
  if (field('error')) return back({ error: field('error') === 'user_cancelled_authorize' ? 'cancelled' : 'failed' });
  try {
    const apple = await verifyAppleToken(field('id_token'));
    if (!apple) return back({ error: 'failed' });
    // Apple schickt den Namen nur beim allerersten Login mit (Feld „user“)
    let name: string | undefined;
    try {
      const user = JSON.parse(field('user') || '{}') as { name?: { firstName?: string } };
      name = typeof user.name?.firstName === 'string' ? user.name.firstName.slice(0, 60) : undefined;
    } catch {
      name = undefined;
    }
    const uid = `apple:${apple.sub}`;
    return back({ token: await createSession(uid), uid, name, email: apple.email });
  } catch (error) {
    console.warn('[auth/apple/callback]', error);
    return back({ error: 'failed' });
  }
}
