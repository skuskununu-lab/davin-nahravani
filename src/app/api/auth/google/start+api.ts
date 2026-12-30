/** GET /api/auth/google/start?return=<App-Adresse> – leitet zu Google weiter (im Browser-Fenster der App). */
import { allowedReturn, googleAuthUrl, hasGoogleLogin } from '@/services/account/google.server';
import { signPayload } from '@/services/account/session.server';

export async function GET(request: Request): Promise<Response> {
  const back = new URL(request.url).searchParams.get('return');
  if (!allowedReturn(back)) return new Response('Bad request', { status: 400 });
  if (!hasGoogleLogin()) return Response.redirect(`${back}#error=not_configured`, 302);
  const state = await signPayload({
    r: back,
    n: crypto.randomUUID(),
    exp: Math.floor(Date.now() / 1000) + 10 * 60,
  });
  return Response.redirect(googleAuthUrl(request, state), 302);
}
