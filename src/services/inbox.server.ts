/**
 * Posteingang für Davin: gemeldete KI-Bilder („Am Model“) und Feedback aus der App (Davin 20.12.).
 * Gespeichert in Upstash (dieselben zwei Einträge wie für die Foto-Prüfungen auf expo.dev),
 * je Art die neuesten MAX_ENTRIES. Ansehen: /api/inbox?token=… (INBOX_TOKEN auf expo.dev).
 * Ohne Upstash landet jede Meldung trotzdem im Server-Protokoll (expo.dev → Hosting → Logs), ohne Bild.
 */
import { takeSubrequest } from '@/services/subrequests.server';

export type InboxKind = 'report' | 'feedback';
export const MAX_ENTRIES = 500;
const TIMEOUT_MS = 3_000;

export interface InboxEntry {
  at: string;
  [key: string]: unknown;
}

export function hasInboxStore(): boolean {
  return Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);
}

/** mehrere Upstash-Befehle in einem Abruf (auch für den gemeinsamen Outfit-Vorrat) */
export async function pipeline(commands: string[][]): Promise<unknown[] | null> {
  if (!hasInboxStore() || !takeSubrequest('ai')) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${process.env.UPSTASH_REDIS_REST_URL!.replace(/\/$/, '')}/pipeline`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.UPSTASH_REDIS_REST_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(commands),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { result?: unknown }[];
    return data.map((d) => d.result);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Antwort auf HGETALL: Upstash schickt Feld und Wert abwechselnd in einer Liste */
export function hashOf(result: unknown): Record<string, string> {
  const list = Array.isArray(result) ? (result as string[]) : [];
  const map: Record<string, string> = {};
  for (let i = 0; i + 1 < list.length; i += 2) map[list[i]] = list[i + 1];
  return map;
}

/** true = dauerhaft gespeichert · false = nur im Server-Protokoll */
export async function addToInbox(kind: InboxKind, entry: InboxEntry): Promise<boolean> {
  const { image, ...rest } = entry as InboxEntry & { image?: unknown };
  console.log(`[inbox:${kind}]`, JSON.stringify({ ...rest, image: image ? 'ja' : 'nein' }));
  const key = `inbox:${kind}`;
  const result = await pipeline([
    ['LPUSH', key, JSON.stringify(entry)],
    ['LTRIM', key, '0', String(MAX_ENTRIES - 1)],
  ]);
  return result !== null;
}

export async function listInbox(kind: InboxKind, count = 100): Promise<InboxEntry[] | null> {
  const result = await pipeline([['LRANGE', `inbox:${kind}`, '0', String(Math.max(0, count - 1))]]);
  if (!result || !Array.isArray(result[0])) return null;
  return (result[0] as string[]).flatMap((raw) => {
    try {
      return [JSON.parse(raw) as InboxEntry];
    } catch {
      return [];
    }
  });
}
