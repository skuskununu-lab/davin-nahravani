/**
 * Nutzungslimits auf dem Server (Davin 21.12., seit 29.12. pro Monat): zählt KI-Anfragen pro Person.
 * Die Zahlen stehen zentral in limits.ts.
 *
 * Wer ist „eine Person“?
 *  - angemeldet (Apple/Google): das Konto – Neu-Installieren hilft nicht
 *  - immer zusätzlich: die Geräte-Nummer (auch für Gäste)
 *  - Rückhalt gegen Tricks (ein Programm schickt immer neue Geräte-Nummern): der Internet-Anschluss, pro Tag
 * Gezählt wird in Upstash (gemeinsam für alle Server). Ohne Upstash zählt jeder Server für sich.
 */
import { noLimit } from '@/services/admin.server';
import { DEVICE_HEADER, DEVICE_ID_PATTERN } from '@/services/appAccess';
import {
  adminState,
  EMPTY_REFUNDS,
  QUOTA_IP_PER_DAY,
  quotaDay,
  quotaMonth,
  quotaState,
  USAGE_LIMITS,
  type Plan,
  type QuotaKind,
  type QuotaMap,
  type QuotaState,
} from '@/services/limits';
import { clientIp, personOf } from '@/services/person.server';
import { takeSubrequest } from '@/services/subrequests.server';

const TIMEOUT_MS = 1_500;
const DAY_S = 24 * 60 * 60;
/** Zähler je Anschluss gelten einen Tag, die anderen einen Monat */
const ttl = (key: string) => String(DAY_S * (key.includes(':ip:') ? 2 : 35));
const KINDS: QuotaKind[] = ['outfits', 'model'];

/** Zähler ohne Upstash (nur dieser Server, bis zum neuen Monat) */
const memory = { month: '', counts: new Map<string, number>() };

export function resetQuotaMemory(): void {
  memory.month = '';
  memory.counts.clear();
}

interface Who {
  /** Konto und/oder Gerät – das höhere Zählerergebnis zählt */
  ids: string[];
  ip: string;
  plan: Plan;
}

async function who(request: Request): Promise<Who> {
  const device = request.headers.get(DEVICE_HEADER) ?? '';
  const { uid, plan } = await personOf(request);
  const ids = [DEVICE_ID_PATTERN.test(device) ? `d:${device}` : 'd:unknown'];
  if (uid) ids.push(`u:${uid}`);
  return { ids, ip: clientIp(request), plan };
}

/** Gerät und Konto pro Monat, der Anschluss (immer zuletzt) pro Tag */
const keysFor = (kind: QuotaKind | 'refund', now: Date, w: Who) => [
  ...w.ids.map((id) => `q:${kind}:${quotaMonth(now)}:${id}`),
  `q:${kind}:${quotaDay(now)}:ip:${w.ip}`,
];

async function upstash(commands: string[][]): Promise<unknown[] | null> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token || !takeSubrequest('ai')) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${url.replace(/\/$/, '')}/pipeline`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(commands),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { result?: unknown }[];
    return data.map((d) => d?.result ?? null);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function memoryFor(now: Date) {
  const month = quotaMonth(now);
  if (memory.month !== month) {
    memory.month = month;
    memory.counts.clear();
  }
  return memory.counts;
}

async function add(keys: string[], by: 1 | -1, now: Date): Promise<number[]> {
  const op = by > 0 ? 'INCR' : 'DECR';
  const res = await upstash(keys.flatMap((k) => [[op, k], ['EXPIRE', k, ttl(k)]]));
  const counts = res && keys.map((_, i) => Number(res[i * 2]));
  if (counts && counts.every(Number.isFinite)) return counts;
  const m = memoryFor(now);
  return keys.map((k) => {
    const n = Math.max(0, (m.get(k) ?? 0) + by);
    m.set(k, n);
    return n;
  });
}

async function read(keys: string[], now: Date): Promise<number[]> {
  const res = await upstash([['MGET', ...keys]]);
  const values = Array.isArray(res?.[0]) ? (res[0] as unknown[]) : null;
  if (values) return keys.map((_, i) => Number(values[i] ?? 0) || 0);
  const m = memoryFor(now);
  return keys.map((k) => m.get(k) ?? 0);
}

function stateFrom(kind: QuotaKind, w: Who, counts: number[]): { state: QuotaState; over: boolean } {
  const person = Math.max(...counts.slice(0, w.ids.length));
  const ip = counts[counts.length - 1];
  const over = person > USAGE_LIMITS[w.plan][kind] || (w.plan === 'free' && ip > QUOTA_IP_PER_DAY[kind]);
  return { state: quotaState(kind, w.plan, person), over };
}

export interface QuotaTicket {
  ok: boolean;
  state: QuotaState;
  /** Anfrage ist schiefgegangen (keine echte KI-Antwort) → wieder gutschreiben */
  refund(): Promise<QuotaState>;
}

/** Zählt eine Nutzung. ok=false: Limit erreicht – dann nichts Teures mehr machen. */
export async function takeQuota(request: Request, kind: QuotaKind, now = new Date()): Promise<QuotaTicket> {
  if (noLimit(request)) return { ok: true, state: adminState(kind), refund: async () => adminState(kind) };
  const w = await who(request);
  const keys = keysFor(kind, now, w);
  const counts = await add(keys, 1, now);
  const { state, over } = stateFrom(kind, w, counts);
  const refund = async () => {
    const back = await add(keys, -1, now);
    return stateFrom(kind, w, back).state;
  };
  if (over) {
    // abgelehnte Versuche zählen nicht weiter
    const before = await refund();
    return { ok: false, state: state.remaining > 0 ? before : state, refund: async () => before };
  }
  return { ok: true, state, refund };
}

/** Eine Runde hat kein einziges Outfit gebracht (meldet die App): wieder gutschreiben, höchstens EMPTY_REFUNDS mal im Monat */
export async function refundEmptyRound(request: Request, now = new Date()): Promise<QuotaState> {
  if (noLimit(request)) return adminState('outfits');
  const w = await who(request);
  const keys = keysFor('outfits', now, w);
  const counts = await read(keys, now);
  const { state } = stateFrom('outfits', w, counts);
  // nichts gezählt (z. B. war die Runde vor Mitternacht)
  if (counts.some((n) => n < 1)) return state;
  const refunds = await add(keysFor('refund', now, w), 1, now);
  const ip = refunds.pop()!;
  // über einen Anschluss am Tag nur so viele, wie zwei Gratis-Geräte im Monat haben
  if (Math.max(...refunds) > EMPTY_REFUNDS[w.plan] || (w.plan === 'free' && ip > EMPTY_REFUNDS.free * 2)) return state;
  return stateFrom('outfits', w, await add(keys, -1, now)).state;
}

/** Nur nachsehen (für die Anzeige „noch X übrig“), zählt nichts */
export async function peekQuota(request: Request, now = new Date()): Promise<QuotaMap> {
  if (noLimit(request)) return { outfits: adminState('outfits'), model: adminState('model') };
  const w = await who(request);
  const keys = KINDS.flatMap((k) => keysFor(k, now, w));
  const counts = await read(keys, now);
  const per = keys.length / KINDS.length;
  const map = {} as QuotaMap;
  KINDS.forEach((k, i) => {
    map[k] = stateFrom(k, w, counts.slice(i * per, (i + 1) * per)).state;
  });
  return map;
}

/** Antwort, wenn das Limit erreicht ist (die App zeigt dann eine freundliche Meldung) */
export function quotaReached(state: QuotaState): Response {
  // selbst noch etwas übrig: der Internet-Anschluss ist für heute voll, morgen geht es weiter
  if (state.remaining > 0) return dayLimitReached();
  return Response.json({ error: { reason: 'quota', message: 'quota reached' }, quota: state }, { status: 429 });
}

export function dayLimitReached(): Response {
  return Response.json({ error: { reason: 'rate', message: 'daily limit' }, limit: true }, { status: 429 });
}
