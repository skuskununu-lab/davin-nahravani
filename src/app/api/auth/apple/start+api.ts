/** GET /api/auth/apple/start?return=<App-Adresse> – Apple-Login im Browser-Fenster (Android, Web). */
import { appleWebAuthUrl, hasAppleWebLogin } from '@/services/account/apple.server';
import { allowedReturn, authRedirect, signPayload } from '@/services/account/session.server';

export async function GET(request: Request): Promise<Response> {
  const back = new URL(request.url).searchParams.get('return');
  if (!allowedReturn(back)) return new Response('Bad request', { status: 400 });
  if (!hasAppleWebLogin()) return authRedirect(back, { error: 'not_configured' });
  const state = await signPayload({
    r: back,
    n: crypto.randomUUID(),
    exp: Math.floor(Date.now() / 1000) + 10 * 60,
  });
  return Response.redirect(appleWebAuthUrl(request, state), 302);
}
