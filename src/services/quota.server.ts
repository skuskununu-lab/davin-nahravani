/**
 * Nutzungslimits auf dem Server (Davin 21.12.): zählt KI-Anfragen pro Person und Tag.
 * Die Zahlen stehen zentral in limits.ts.
 *
 * Wer ist „eine Person“?
 *  - angemeldet (Apple/Google): das Konto – Neu-Installieren hilft nicht
 *  - immer zusätzlich: die Geräte-Nummer (auch für Gäste)
 *  - Rückhalt gegen Tricks (App neu installieren = neue Geräte-Nummer): die Internet-Adresse (IP) mit mehr Spielraum
 * Gezählt wird in Upstash (gemeinsam für alle Server). Ohne Upstash zählt jeder Server für sich.
 */
import { sessionFrom } from '@/services/account/session.server';
import { isAdmin, noLimit } from '@/services/admin.server';
import { DEVICE_HEADER, DEVICE_ID_PATTERN } from '@/services/appAccess';
import {
  adminState,
  EMPTY_REFUNDS,
  QUOTA_IP_FACTOR,
  quotaDay,
  quotaState,
  USAGE_LIMITS,
  type Plan,
  type QuotaKind,
  type QuotaMap,
  type QuotaState,
} from '@/services/limits';
import { takeSubrequest } from '@/services/subrequests.server';

const TIMEOUT_MS = 1_500;
const TWO_DAYS = String(2 * 24 * 60 * 60);
const KINDS: QuotaKind[] = ['outfits', 'model'];

/** Zähler ohne Upstash (nur dieser Server, bis Tageswechsel) */
const memory = { day: '', counts: new Map<string, number>() };

export function resetQuotaMemory(): void {
  memory.day = '';
  memory.counts.clear();
}

function clientIp(request: Request): string {
  const h = request.headers;
  const ip = h.get('cf-connecting-ip') ?? h.get('x-forwarded-for')?.split(',')[0] ?? h.get('x-real-ip') ?? '';
  return ip.trim().slice(0, 64) || 'unknown';
}

/**
 * Bezahlte Version: hier später nachsehen, ob das Konto bezahlt hat (z. B. App-Store-Abo im Konto-Speicher).
 * Bis dahin sind alle kostenlos.
 */
async function planFor(_uid: string | null): Promise<Plan> {
  return 'free';
}

interface Who {
  /** Konto und/oder Gerät – das höhere Zählerergebnis zählt */
  ids: string[];
  ip: string;
  plan: Plan;
}

async function who(request: Request): Promise<Who> {
  const device = request.headers.get(DEVICE_HEADER) ?? '';
  const uid = await sessionFrom(request).catch(() => null);
  const ids = [DEVICE_ID_PATTERN.test(device) ? `d:${device}` : 'd:unknown'];
  if (uid) ids.push(`u:${uid}`);
  return { ids, ip: clientIp(request), plan: await planFor(uid) };
}

const keysFor = (kind: QuotaKind | 'refund', day: string, w: Who) => [
  ...w.ids.map((id) => `q:${kind}:${day}:${id}`),
  `q:${kind}:${day}:ip:${w.ip}`,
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

function memoryFor(day: string) {
  if (memory.day !== day) {
    memory.day = day;
    memory.counts.clear();
  }
  return memory.counts;
}

async function add(keys: string[], by: 1 | -1, day: string): Promise<number[]> {
  const op = by > 0 ? 'INCR' : 'DECR';
  const res = await upstash(keys.flatMap((k) => [[op, k], ['EXPIRE', k, TWO_DAYS]]));
  const counts = res && keys.map((_, i) => Number(res[i * 2]));
  if (counts && counts.every(Number.isFinite)) return counts;
  const m = memoryFor(day);
  return keys.map((k) => {
    const n = Math.max(0, (m.get(k) ?? 0) + by);
    m.set(k, n);
    return n;
  });
}

async function read(keys: string[], day: string): Promise<number[]> {
  const res = await upstash([['MGET', ...keys]]);
  const values = Array.isArray(res?.[0]) ? (res[0] as unknown[]) : null;
  if (values) return keys.map((_, i) => Number(values[i] ?? 0) || 0);
  const m = memoryFor(day);
  return keys.map((k) => m.get(k) ?? 0);
}

function stateFrom(kind: QuotaKind, w: Who, counts: number[]): { state: QuotaState; over: boolean } {
  const limit = USAGE_LIMITS[w.plan][kind];
  const person = Math.max(...counts.slice(0, w.ids.length));
  const ip = counts[counts.length - 1];
  const over = person > limit || ip > limit * QUOTA_IP_FACTOR;
  return { state: quotaState(kind, w.plan, ip > limit * QUOTA_IP_FACTOR ? limit : person), over };
}

export interface QuotaTicket {
  ok: boolean;
  state: QuotaState;
  /** Anfrage ist schiefgegangen (keine echte KI-Antwort) → wieder gutschreiben */
  refund(): Promise<QuotaState>;
}

/** Zählt eine Nutzung. ok=false: Limit erreicht – dann nichts Teures mehr machen. */
export async function takeQuota(request: Request, kind: QuotaKind, now = new Date()): Promise<QuotaTicket> {
  if (noLimit(request, kind)) return { ok: true, state: adminState(kind), refund: async () => adminState(kind) };
  const day = quotaDay(now);
  const w = await who(request);
  const keys = keysFor(kind, day, w);
  const counts = await add(keys, 1, day);
  const { state, over } = stateFrom(kind, w, counts);
  const refund = async () => {
    const back = await add(keys, -1, day);
    return stateFrom(kind, w, back).state;
  };
  if (over) {
    // abgelehnte Versuche zählen nicht weiter
    await add(keys, -1, day);
    return { ok: false, state: { ...state, used: state.limit, remaining: 0 }, refund: async () => state };
  }
  return { ok: true, state, refund };
}

/** Eine Runde hat kein einziges Outfit gebracht (meldet die App): wieder gutschreiben, höchstens EMPTY_REFUNDS mal am Tag */
export async function refundEmptyRound(request: Request, now = new Date()): Promise<QuotaState> {
  if (noLimit(request, 'outfits')) return adminState('outfits');
  const day = quotaDay(now);
  const w = await who(request);
  const keys = keysFor('outfits', day, w);
  const counts = await read(keys, day);
  const { state } = stateFrom('outfits', w, counts);
  // nichts gezählt (z. B. war die Runde vor Mitternacht)
  if (counts.some((n) => n < 1)) return state;
  const refunds = await add(keysFor('refund', day, w), 1, day);
  const ip = refunds.pop()!;
  if (Math.max(...refunds) > EMPTY_REFUNDS || ip > EMPTY_REFUNDS * QUOTA_IP_FACTOR) return state;
  return stateFrom('outfits', w, await add(keys, -1, day)).state;
}

/** Nur nachsehen (für die Anzeige „noch X übrig“), zählt nichts */
export async function peekQuota(request: Request, now = new Date()): Promise<QuotaMap> {
  if (isAdmin(request)) return { outfits: adminState('outfits'), model: adminState('model') };
  const day = quotaDay(now);
  const w = await who(request);
  const keys = KINDS.flatMap((k) => keysFor(k, day, w));
  const counts = await read(keys, day);
  const per = keys.length / KINDS.length;
  const map = {} as QuotaMap;
  KINDS.forEach((k, i) => {
    map[k] = noLimit(request, k) ? adminState(k) : stateFrom(k, w, counts.slice(i * per, (i + 1) * per)).state;
  });
  return map;
}

/** Antwort, wenn das Tageslimit erreicht ist (die App zeigt dann eine freundliche Meldung) */
export function quotaReached(state: QuotaState): Response {
  return Response.json({ error: { reason: 'quota', message: 'daily quota reached' }, quota: state }, { status: 429 });
}
