/**
 * Schutz der kostenpflichtigen Server-Routen (Davin 17.12., Fehler F1):
 *  1. nur Anfragen mit dem Erkennungszeichen der App (appAccess.ts), sonst 403
 *  2. Tageslimit pro Gerät und pro Internet-Adresse (IP), sonst 429
 * Gezählt wird in Upstash (UPSTASH_REDIS_REST_URL/_TOKEN auf expo.dev), gemeinsam für alle Server.
 * Ohne Upstash zählt jeder Server für sich (schwächer, aber besser als nichts).
 * Ist der Zähler gerade nicht erreichbar, lassen wir die Anfrage durch (die App soll nicht ausfallen).
 */
import { isAdmin, noLimit } from '@/services/admin.server';
import { APP_HEADER, APP_TOKEN, DEVICE_HEADER, DEVICE_ID_PATTERN } from '@/services/appAccess';
import { takeSubrequest } from '@/services/subrequests.server';

export type GuardedRoute =
  | 'stylist'
  | 'search'
  | 'photo-check'
  | 'closet'
  | 'tryon'
  | 'wardrobe-detect'
  | 'report'
  | 'feedback'
  | 'account'
  | 'daily-pool'
  | 'stats'
  | 'quota'
  | 'fresh';

/** Anfragen pro Gerät und Tag. Großzügig: eine Outfit-Anfrage braucht ca. 16 Suchen und 20–25 Foto-Prüfungen (kleine Pakete). */
export const DAILY_LIMITS: Record<GuardedRoute, number> = {
  stylist: 40,
  closet: 40,
  search: 600,
  'photo-check': 700,
  tryon: 15,
  'wardrobe-detect': 60,
  // Meldungen und Feedback: kostenlos, aber gegen Spam begrenzt
  report: 20,
  feedback: 10,
  // Anmelden und Konto-Daten sichern (jede Änderung = 1 Speichern)
  account: 300,
  // gemeinsamer Vorrat für „Outfit des Tages“ (holen + einstellen, ein paar Mal am Tag)
  'daily-pool': 60,
  // anonyme Statistik: höchstens alle 20 s ein Paket
  stats: 300,
  // Anzeige „noch X übrig“ (liest nur, zählt nichts)
  quota: 300,
  // kostenlose Preis-/Verfügbarkeits-Abfrage angezeigter Teile (je Anfrage bis 8 Teile)
  fresh: 300,
};
/** Outfits ohne Tageslimit (noLimit): für diese Routen zählt dann nur die Grenze je IP, geschätzt 140 Runden am Tag */
const OUTFIT_ROUTES: GuardedRoute[] = ['stylist', 'closet', 'search', 'photo-check', 'fresh'];
/** mehrere Handys hinter einem WLAN teilen sich eine IP → mehr erlaubt */
const IP_FACTOR = 5;
const TIMEOUT_MS = 1_500;
const TWO_DAYS = 2 * 24 * 60 * 60;

/** Zähler ohne Upstash (nur dieser Server, bis Tageswechsel) */
const memory = { day: '', counts: new Map<string, number>() };

export function resetGuardMemory(): void {
  memory.day = '';
  memory.counts.clear();
}

function clientIp(request: Request): string {
  const h = request.headers;
  const ip = h.get('cf-connecting-ip') ?? h.get('x-forwarded-for')?.split(',')[0] ?? h.get('x-real-ip') ?? '';
  return ip.trim().slice(0, 64) || 'unknown';
}

async function countUpstash(keys: string[]): Promise<number[] | null> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token || !takeSubrequest('ai')) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${url.replace(/\/$/, '')}/pipeline`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(
        keys.flatMap((k) => [
          ['INCR', k],
          ['EXPIRE', k, String(TWO_DAYS)],
        ]),
      ),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { result?: unknown }[];
    const counts = keys.map((_, i) => Number(data[i * 2]?.result));
    return counts.every(Number.isFinite) ? counts : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function countMemory(keys: string[], day: string): number[] {
  if (memory.day !== day) {
    memory.day = day;
    memory.counts.clear();
  }
  return keys.map((k) => {
    const n = (memory.counts.get(k) ?? 0) + 1;
    memory.counts.set(k, n);
    return n;
  });
}

/** null = Anfrage darf weiter · sonst die Antwort, die der Server sofort zurückgibt */
export async function guard(request: Request, route: GuardedRoute, now = new Date()): Promise<Response | null> {
  const device = request.headers.get(DEVICE_HEADER) ?? '';
  if (request.headers.get(APP_HEADER) !== APP_TOKEN || !DEVICE_ID_PATTERN.test(device)) {
    return Response.json({ error: { reason: 'auth', message: 'forbidden' } }, { status: 403 });
  }
  if (isAdmin(request)) return null;
  const day = now.toISOString().slice(0, 10);
  const keys = [`rl:${route}:${day}:d:${device}`, `rl:${route}:${day}:ip:${clientIp(request)}`];
  const [perDevice, perIp] = (await countUpstash(keys)) ?? countMemory(keys, day);
  const limit = DAILY_LIMITS[route];
  const deviceCounts = !OUTFIT_ROUTES.includes(route) || !noLimit(request, 'outfits');
  if ((deviceCounts && perDevice > limit) || perIp > limit * IP_FACTOR) {
    return Response.json({ error: { reason: 'rate', message: 'daily limit' }, limit: true }, { status: 429 });
  }
  return null;
}
