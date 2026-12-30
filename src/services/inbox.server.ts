/**
 * Posteingang für Davin: gemeldete KI-Bilder („Am Model“) und Feedback aus der App (Davin 20.12.).
 * Gespeichert in Upstash (dieselben zwei Einträge wie für die Foto-Prüfungen auf expo.dev),
 * je Art höchstens MAX_ENTRIES, die neuesten. Ansehen: /api/inbox?token=… (INBOX_TOKEN auf expo.dev).
 * Ohne Upstash landet jede Meldung trotzdem im Server-Protokoll (expo.dev → Hosting → Logs), ohne Bild.
 */
import { hasUpstash, upstashResults } from '@/services/upstash.server';

export type InboxKind = 'report' | 'feedback';
/** ein gemeldetes Bild hat bis zu 2,8 MB, der Gratis-Speicher 256 MB: nur so viele behalten, sonst steht alles still */
export const MAX_ENTRIES: Record<InboxKind, number> = { report: 30, feedback: 500 };
const TIMEOUT_MS = 3_000;

export interface InboxEntry {
  at: string;
  [key: string]: unknown;
}

export const hasInboxStore = hasUpstash;

/** mehrere Upstash-Befehle in einem Abruf (auch für den gemeinsamen Outfit-Vorrat); null = hat nicht geklappt */
export const pipeline = (commands: string[][]): Promise<unknown[] | null> => upstashResults(commands, TIMEOUT_MS);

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
    ['LTRIM', key, '0', String(MAX_ENTRIES[kind] - 1)],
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
