/**
 * „Mit Apple anmelden“ auf dem Server prüfen: das identityToken von Apple ist ein JWT,
 * signiert mit Apples öffentlichen Schlüsseln (https://appleid.apple.com/auth/keys).
 * Erlaubte Empfänger (aud): unsere App und – zum Testen – Expo Go.
 */
import { b64url, fromB64url, hasAuthSecret } from './session.server';

const ISSUER = 'https://appleid.apple.com';
const KEYS_URL = 'https://appleid.apple.com/auth/keys';
export const APPLE_AUDIENCES = ['com.outfitbuilder.app', 'host.exp.Exponent'];

/** + die „Services ID“ für Apple-Login auf Android und im Web (APPLE_SERVICES_ID auf expo.dev) */
function appleAudiences(): string[] {
  const web = process.env.APPLE_SERVICES_ID;
  return web ? [...APPLE_AUDIENCES, web] : APPLE_AUDIENCES;
}

/** Apple-Login im Browser-Fenster (Android, Web): braucht APPLE_SERVICES_ID und AUTH_SECRET */
export function hasAppleWebLogin(): boolean {
  return Boolean(process.env.APPLE_SERVICES_ID && hasAuthSecret());
}

export function appleCallbackUrl(request: Request): string {
  return `${new URL(request.url).origin}/api/auth/apple/callback`;
}

export function appleWebAuthUrl(request: Request, state: string): string {
  const q = new URLSearchParams({
    client_id: process.env.APPLE_SERVICES_ID!,
    redirect_uri: appleCallbackUrl(request),
    response_type: 'code id_token',
    response_mode: 'form_post',
    scope: 'name email',
    state,
  });
  return `${ISSUER}/auth/authorize?${q}`;
}

interface Jwk {
  kid: string;
  kty: string;
  alg: string;
  n: string;
  e: string;
}

let keyCache: { at: number; keys: Jwk[] } | null = null;

async function appleKeys(): Promise<Jwk[]> {
  if (keyCache && Date.now() - keyCache.at < 6 * 60 * 60 * 1000) return keyCache.keys;
  const res = await fetch(KEYS_URL);
  if (!res.ok) throw new Error(`apple keys ${res.status}`);
  const keys = ((await res.json()) as { keys: Jwk[] }).keys;
  keyCache = { at: Date.now(), keys };
  return keys;
}

export function resetAppleKeyCache(): void {
  keyCache = null;
}

const decodeJson = (part: string) => JSON.parse(new TextDecoder().decode(fromB64url(part))) as Record<string, unknown>;

/** Apple-Konto-ID (sub) und E-Mail, oder null wenn das Token nicht echt/abgelaufen/für eine fremde App ist */
export async function verifyAppleToken(
  token: string,
  now = Date.now(),
): Promise<{ sub: string; email?: string } | null> {
  const parts = typeof token === 'string' ? token.split('.') : [];
  if (parts.length !== 3) return null;
  let header: Record<string, unknown>;
  let claims: Record<string, unknown>;
  try {
    header = decodeJson(parts[0]);
    claims = decodeJson(parts[1]);
  } catch {
    return null;
  }
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') return null;
  const jwk = (await appleKeys()).find((k) => k.kid === header.kid);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey(
    'jwk',
    { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify'],
  );
  const ok = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    key,
    fromB64url(parts[2]),
    new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
  );
  if (!ok) return null;
  const aud = claims.aud;
  if (claims.iss !== ISSUER || typeof aud !== 'string' || !appleAudiences().includes(aud)) return null;
  if (typeof claims.exp !== 'number' || claims.exp * 1000 < now) return null;
  if (typeof claims.sub !== 'string' || !/^[\w.-]{1,120}$/.test(claims.sub)) return null;
  return { sub: claims.sub, email: typeof claims.email === 'string' ? claims.email : undefined };
}

/**
 * Konto löschen mit Apple (Apple verlangt das „Token widerrufen“): braucht den Schlüssel aus dem
 * Apple-Entwicklerkonto (APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY auf expo.dev).
 * Ohne diese Angaben: false (in Expo Go zum Testen normal).
 */
export function hasAppleRevokeKey(): boolean {
  return Boolean(process.env.APPLE_TEAM_ID && process.env.APPLE_KEY_ID && process.env.APPLE_PRIVATE_KEY);
}

async function appleClientSecret(clientId: string): Promise<string> {
  const pem = process.env.APPLE_PRIVATE_KEY!.replace(/\\n/g, '\n');
  const der = fromB64url(
    pem
      .replace(/-----[^-]+-----/g, '')
      .replace(/\s+/g, '')
      .replace(/\+/g, '-')
      .replace(/\//g, '_'),
  );
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const now = Math.floor(Date.now() / 1000);
  const enc = (o: unknown) => b64url(new TextEncoder().encode(JSON.stringify(o)));
  const head = enc({ alg: 'ES256', kid: process.env.APPLE_KEY_ID });
  const body = enc({ iss: process.env.APPLE_TEAM_ID, iat: now, exp: now + 300, aud: ISSUER, sub: clientId });
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${b64url(sig)}`;
}

/** Autorisierungs-Code (frisch vom Handy) → Token → widerrufen. true = widerrufen. */
export async function revokeAppleAuthorization(code: string, clientId = 'com.outfitbuilder.app'): Promise<boolean> {
  if (!hasAppleRevokeKey() || !code) return false;
  const secret = await appleClientSecret(clientId);
  const tokenRes = await fetch(`${ISSUER}/auth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: clientId, client_secret: secret, code, grant_type: 'authorization_code' }),
  });
  if (!tokenRes.ok) return false;
  const tokens = (await tokenRes.json()) as { refresh_token?: string; access_token?: string };
  const token = tokens.refresh_token ?? tokens.access_token;
  if (!token) return false;
  const res = await fetch(`${ISSUER}/auth/revoke`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: secret,
      token,
      token_type_hint: tokens.refresh_token ? 'refresh_token' : 'access_token',
    }),
  });
  return res.ok;
}
