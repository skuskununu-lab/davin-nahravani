/**
 * Anmelde-Ausweis (Session) für Konten: eigener, signierter Text statt fremdem Login-Dienst (Davin 20.12.).
 * Inhalt: Konto-ID + Ablaufdatum, signiert mit AUTH_SECRET (nur auf expo.dev). Kein Name, keine E-Mail.
 */
const enc = new TextEncoder();
const DAY = 24 * 60 * 60;
export const SESSION_DAYS = 180;

export function hasAuthSecret(): boolean {
  return (process.env.AUTH_SECRET ?? '').length >= 32;
}

export function b64url(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (const b of arr) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromB64url(text: string): Uint8Array<ArrayBuffer> {
  const s = atob(text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4));
  const out = new Uint8Array(new ArrayBuffer(s.length));
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

async function hmac(data: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(process.env.AUTH_SECRET!), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ]);
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}

function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** beliebige kleine Daten signieren (Session, Google-„state“) */
export async function signPayload(payload: Record<string, unknown>): Promise<string> {
  const body = b64url(enc.encode(JSON.stringify(payload)));
  return `${body}.${await hmac(body)}`;
}

export async function verifyPayload<T extends { exp: number }>(token: string, now = Date.now()): Promise<T | null> {
  if (!hasAuthSecret() || typeof token !== 'string') return null;
  const [body, sig, extra] = token.split('.');
  if (!body || !sig || extra !== undefined || !same(sig, await hmac(body))) return null;
  try {
    const data = JSON.parse(new TextDecoder().decode(fromB64url(body))) as T;
    return typeof data.exp === 'number' && data.exp * 1000 > now ? data : null;
  } catch {
    return null;
  }
}

export interface Session {
  uid: string;
  exp: number;
}

export async function createSession(uid: string, now = Date.now()): Promise<string> {
  return signPayload({ uid, exp: Math.floor(now / 1000) + SESSION_DAYS * DAY });
}

/** Konto-ID aus „Authorization: Bearer …“ oder null */
export async function sessionFrom(request: Request): Promise<string | null> {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  const s = await verifyPayload<Session>(token);
  return s && typeof s.uid === 'string' && /^(apple|google):[\w.-]{1,120}$/.test(s.uid) ? s.uid : null;
}

/**
 * Expo Go öffnet jede Expo-App. Erlaubt sind nur unser Projekt (Nummer aus app.json) und ein Rechner im eigenen Netz:
 * sonst könnte ein präparierter Link den Anmelde-Ausweis an die App von jemand anderem schicken (Davin 27.12.).
 */
const EXPO_GO =
  /^exps?:\/\/(?:u\.expo\.dev\/f4788c33-d822-4381-9f3a-54a63e999d00|(?:localhost|127\.0\.0\.1|10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2})(?::\d{2,5})?)(?:[/?][^\s#]*)?$/;

/** Nur zurück in unsere App (Expo Go oder Store-App) oder unsere Web-Seite – nie zu fremden Seiten */
export function allowedReturn(url: unknown): url is string {
  if (typeof url !== 'string' || url.length > 300) return false;
  return (
    /^outfitbuilder:\/\/[^\s#]*$/.test(url) ||
    EXPO_GO.test(url) ||
    /^https:\/\/outfitbuilder\.expo\.app\/[^\s#]*$/.test(url) ||
    /^http:\/\/localhost:\d{2,5}\/[^\s#]*$/.test(url)
  );
}

/** Zurück in die App mit Ergebnis im „#…“-Teil der Adresse (der wird nie an einen Server geschickt) */
export function authRedirect(back: string, fields: Record<string, string | undefined>): Response {
  const hash = new URLSearchParams(Object.entries(fields).filter((e): e is [string, string] => !!e[1]));
  return Response.redirect(`${back}#${hash}`, 302);
}
