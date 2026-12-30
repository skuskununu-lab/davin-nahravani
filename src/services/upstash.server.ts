/**
 * Mehrere Upstash-Befehle in einem Abruf, für alle Zähler auf dem Server (Limits, Kosten, Posteingang).
 * Ist das Gratis-Kontingent leer oder der Speicher voll, meldet Upstash den Fehler je Befehl in einer sonst normalen
 * Antwort (Status 200). Darum hat jede Antwort hier `result` oder `error` (Davin 30.12.).
 */
import { takeSubrequest } from '@/services/subrequests.server';

export interface UpstashAnswer {
  result?: unknown;
  /** dieser Befehl wurde sicher nicht ausgeführt */
  error?: string;
}

export const hasUpstash = (): boolean => Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);

/** null = nicht eingerichtet oder keine Antwort (dann ist offen, ob die Befehle ausgeführt wurden) */
export async function upstash(commands: string[][], timeoutMs: number): Promise<UpstashAnswer[] | null> {
  if (!hasUpstash() || !commands.length) return null;
  const refused = (error: string) => commands.map(() => ({ error }));
  if (!takeSubrequest('ai')) return refused('subrequests');
  try {
    const res = await fetch(`${process.env.UPSTASH_REDIS_REST_URL!.replace(/\/$/, '')}/pipeline`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.UPSTASH_REDIS_REST_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(commands),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.status >= 400 && res.status < 500) return refused(`HTTP ${res.status}`);
    if (!res.ok) return null;
    const answers = (await res.json()) as UpstashAnswer[];
    const problem = answers.find((a) => a.error)?.error;
    if (problem) console.error('[upstash]', problem.slice(0, 200));
    commands.forEach(([cmd, key], i) => {
      if (cmd === 'EXPIRE' && answers[i]?.result === 1 && expiring.has(key)) expiring.set(key, true);
    });
    return answers;
  } catch {
    return null;
  }
}

/** wie upstash(), aber nur die Ergebnisse; null, sobald ein Befehl nicht geklappt hat */
export async function upstashResults(commands: string[][], timeoutMs: number): Promise<unknown[] | null> {
  const answers = await upstash(commands, timeoutMs);
  return answers?.every((a) => a.error === undefined) ? answers.map((a) => a.result ?? null) : null;
}

/** gemeinsame Schlüssel (je Tag oder Monat) → hat dieser Server das Ablaufdatum schon gesetzt? */
const expiring = new Map<string, boolean>();

/** Ablaufdatum für einen gemeinsamen Schlüssel: spart Befehle, jeder Server schickt es mit, bis es einmal geklappt hat */
export function expireOnce(key: string, seconds: number): string[][] {
  if (expiring.get(key)) return [];
  if (expiring.size > 20) expiring.clear();
  expiring.set(key, false);
  return [['EXPIRE', key, String(seconds)]];
}

export const resetUpstash = (): void => expiring.clear();
