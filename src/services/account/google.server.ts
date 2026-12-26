/**
 * „Mit Google anmelden“ über unseren Server (funktioniert in Expo Go, im Web und in der Store-App, ohne
 * Google-Bibliothek in der App): App öffnet /api/auth/google/start im Browser-Fenster → Google → zurück zu
 * /api/auth/google/callback → der Server prüft alles und schickt die App mit einem Anmelde-Ausweis zurück.
 * Braucht auf expo.dev: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET (Google Cloud, „Webanwendung“) und AUTH_SECRET.
 */
import { fromB64url, hasAuthSecret } from './session.server';

export { allowedReturn } from './session.server';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';

export function hasGoogleLogin(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && hasAuthSecret());
}

export function callbackUrl(request: Request): string {
  return `${new URL(request.url).origin}/api/auth/google/callback`;
}

export function googleAuthUrl(request: Request, state: string): string {
  const q = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: callbackUrl(request),
    response_type: 'code',
    scope: 'openid email profile',
    state,
    prompt: 'select_account',
  });
  return `${AUTH_URL}?${q}`;
}

/** Code von Google gegen das ID-Token tauschen und prüfen. Rückgabe: Google-Konto-ID, Name, E-Mail. */
export async function exchangeGoogleCode(
  request: Request,
  code: string,
  now = Date.now(),
): Promise<{ sub: string; name?: string; email?: string } | null> {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: callbackUrl(request),
      grant_type: 'authorization_code',
    }),
  });
  if (!res.ok) return null;
  const idToken = ((await res.json()) as { id_token?: string }).id_token;
  const part = idToken?.split('.')[1];
  if (!part) return null;
  // Direkt von Google über HTTPS geholt → der Inhalt ist echt; wir prüfen trotzdem Absender, Empfänger, Ablauf
  let c: Record<string, unknown>;
  try {
    c = JSON.parse(new TextDecoder().decode(fromB64url(part))) as Record<string, unknown>;
  } catch {
    return null;
  }
  const issOk = c.iss === 'https://accounts.google.com' || c.iss === 'accounts.google.com';
  if (!issOk || c.aud !== process.env.GOOGLE_CLIENT_ID || typeof c.exp !== 'number' || c.exp * 1000 < now) return null;
  if (typeof c.sub !== 'string' || !/^[\w.-]{1,120}$/.test(c.sub)) return null;
  return {
    sub: c.sub,
    name: typeof c.given_name === 'string' ? c.given_name : typeof c.name === 'string' ? c.name : undefined,
    email: typeof c.email === 'string' ? c.email : undefined,
  };
}
