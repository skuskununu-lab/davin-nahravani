/**
 * Schutz der kostenpflichtigen Server-Routen (Davin 17.12., Fehler F1):
 *  1. nur Anfragen mit dem Erkennungszeichen der App (appAccess.ts), sonst 403
 *  2. Tageslimit pro Gerät und pro Internet-Anschluss (IP), sonst 429
 *  3. bei KI-Routen: Notbremse für alle zusammen und Kostendeckel je Gerät (limits.ts), gerechnet aus den echten Kosten
 * Gezählt wird in Upstash (UPSTASH_REDIS_REST_URL/_TOKEN auf expo.dev), gemeinsam für alle Server.
 * Ohne Upstash zählt jeder Server für sich (schwächer, aber besser als nichts).
 * Ist der Zähler gerade nicht erreichbar, lassen wir die Anfrage durch (die App soll nicht ausfallen).
 */
import { isAdmin, noLimit } from '@/services/admin.server';
import { APP_HEADER, APP_TOKEN, DEVICE_HEADER, DEVICE_ID_PATTERN } from '@/services/appAccess';
import { costReads, costSoFar, saveCosts } from '@/services/costs.server';
import { AI_DAY_CENTS, AI_PERSON_CENTS, quotaState, USAGE_LIMITS } from '@/services/limits';
import { clientIp, personOf } from '@/services/person.server';
import { dayLimitReached, quotaReached } from '@/services/quota.server';
import { scope } from '@/services/requestScope.server';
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
/**
 * mehrere Handys hinter einem WLAN teilen sich eine IP → mehr erlaubt. Ohne Tageslimits (noLimit) zählt nur diese Grenze:
 * geschätzt 140 Outfit-Runden, 75 Model-Bilder und 300 Scans am Tag
 */
const IP_FACTOR = 5;
/** hier läuft bezahlte KI */
const AI_ROUTES: GuardedRoute[] = ['stylist', 'closet', 'photo-check', 'tryon', 'wardrobe-detect'];
/** so viele Cent darf die Foto-Prüfung über den Deckel: eine angefangene Runde wird noch fertig */
const LAST_ROUND_CENTS = 5;
const TIMEOUT_MS = 1_500;
const TWO_DAYS = 2 * 24 * 60 * 60;

/** Zähler ohne Upstash (nur dieser Server, bis Tageswechsel) */
const memory = { day: '', counts: new Map<string, number>() };

export function resetGuardMemory(): void {
  memory.day = '';
  memory.counts.clear();
}

/** zählt mit; reads = Befehle, die im selben Abruf nur nachsehen */
async function countUpstash(keys: string[], reads: string[][]): Promise<{ counts: number[]; seen: unknown[] } | null> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token || !takeSubrequest('ai')) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${url.replace(/\/$/, '')}/pipeline`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify([
        ...keys.flatMap((k) => [
          ['INCR', k],
          ['EXPIRE', k, String(TWO_DAYS)],
        ]),
        ...reads,
      ]),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { result?: unknown }[];
    const counts = keys.map((_, i) => Number(data[i * 2]?.result));
    if (!counts.every(Number.isFinite)) return null;
    return { counts, seen: data.slice(keys.length * 2).map((d) => d?.result) };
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
  const ai = AI_ROUTES.includes(route);
  if (ai) scope().after = (s) => saveCosts(s, route, device);
  if (isAdmin(request)) return null;
  const day = now.toISOString().slice(0, 10);
  const keys = [`rl:${route}:${day}:d:${device}`, `rl:${route}:${day}:ip:${clientIp(request)}`];
  const answer = await countUpstash(keys, ai ? costReads(device, now) : []);
  const [perDevice, perIp] = answer?.counts ?? countMemory(keys, day);
  const limit = DAILY_LIMITS[route];
  const free = noLimit(request);
  if ((perDevice > limit && !free) || perIp > limit * IP_FACTOR) return dayLimitReached();
  if (!ai) return null;
  const spent = costSoFar(answer?.seen ?? [], device, now);
  if (spent.day > AI_DAY_CENTS) {
    console.error(`[kosten] Notbremse: heute schon ${Math.round(spent.day)} US-Cent, bis Mitternacht (UTC) keine KI mehr`);
    return dayLimitReached();
  }
  if (free) return null;
  const { plan } = await personOf(request);
  if (spent.device <= AI_PERSON_CENTS[plan] + (route === 'photo-check' ? LAST_ROUND_CENTS : 0)) return null;
  const kind = route === 'tryon' ? 'model' : 'outfits';
  return quotaReached(quotaState(kind, plan, USAGE_LIMITS[plan][kind]));
}

/**
 * Fehlertext, den die App bekommen darf: ohne die Antwort des Anbieters (darin stehen z. B. Projekt-Nummern) und ohne alles,
 * was wie ein Schlüssel aussieht. Der volle Text steht nur im Server-Log.
 */
export const publicError = (text: string): string =>
  text
    .replace(/(HTTP \d{3}):[^|]*/g, '$1 ')
    .replace(/key=[^&\s]+/g, 'key=***')
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, 'AIza…')
    .replace(/sk-[0-9A-Za-z_-]{10,}/g, 'sk-…')
    .slice(0, 300);

/**
 * Inhalt einer Anfrage lesen, höchstens `max` Zeichen (Sicherheit, Davin 27.12.): ohne Grenze könnte ein fremdes Programm
 * mit riesigen Paketen den Server lahmlegen oder KI-Kosten verursachen. Erst nach guard() aufrufen.
 * Kommt eine Response zurück, geht genau diese Antwort hinaus.
 */
export async function readJson<T extends object>(request: Request, max: number): Promise<T | Response> {
  const tooLarge = () => Response.json({ error: 'too_large' }, { status: 413 });
  if (Number(request.headers.get('content-length')) > max) return tooLarge();
  try {
    const text = await request.text();
    if (text.length > max) return tooLarge();
    const data = JSON.parse(text) as unknown;
    if (data && typeof data === 'object' && !Array.isArray(data)) return data as T;
  } catch {
    // kein lesbares JSON
  }
  return Response.json({ error: 'bad_request' }, { status: 400 });
}
