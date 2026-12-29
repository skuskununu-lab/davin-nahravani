/**
 * Echte KI-Kosten mitschreiben (Davin 29.12.): gerechnet aus den Tokens in Googles Antworten (aiCost.ts).
 *  cost:<Tag>                 je Weg (Outfits planen, Fotos prüfen …) die Kosten, dazu Anzahl und Google-Suchen.
 *                             Steht als Tabelle im Posteingang (inbox+api.ts), ohne Personendaten.
 *  cost:<Monat>:d:<Gerät>     Kosten dieses Geräts im Monat, nur für den Kostendeckel (limits.ts)
 * Einheit: Tausendstel US-Cent (ganze Zahlen). Ohne Upstash zählt jeder Server für sich.
 */
import { centsFor } from '@/services/ai/aiCost';
import { hashOf, hasInboxStore, pipeline } from '@/services/inbox.server';
import { quotaMonth } from '@/services/limits';
import type { RequestScope } from '@/services/requestScope.server';
import { STAT_DAYS_KEPT } from '@/services/stats.shared';

const DAY_S = 24 * 60 * 60;

export const costDayKey = (now: Date) => `cost:${now.toISOString().slice(0, 10)}`;
const deviceKey = (device: string, now: Date) => `cost:${quotaMonth(now)}:d:${device}`;

/** noch nicht in Upstash gespeichert (ohne Upstash: alles, was dieser Server gesehen hat): „Schlüssel Feld“ → Summe */
const waiting = new Map<string, number>();
const add = (id: string, n: number) => waiting.set(id, (waiting.get(id) ?? 0) + n);

export function resetCostMemory(): void {
  waiting.clear();
}

/** nach der Antwort: Kosten dieser Anfrage dazuzählen */
export async function saveCosts(s: RequestScope, route: string, device: string, now = new Date()): Promise<void> {
  if (!s.calls.length) return;
  let cents = 0;
  s.calls.forEach((call) => {
    const ct = centsFor([call], now);
    if (ct === null) console.warn(`[kosten] kein Preis für ${call.model} hinterlegt (aiCost.ts)`);
    cents += ct ?? 0;
  });
  const amount = Math.round(cents * 1000);
  const day = costDayKey(now);
  add(`${day} ${route}`, amount);
  // eine Outfit-Runde braucht viele Foto-Pakete: deren Anzahl sagt nichts
  if (route !== 'photo-check') add(`${day} ${route}:n`, 1);
  if (s.searches) add(`${day} google:n`, s.searches);
  add(deviceKey(device, now), amount);
  if (hasInboxStore()) await flush();
  // vergangene Monate braucht hier niemand mehr
  else waiting.forEach((_, id) => id.startsWith(`cost:${quotaMonth(now)}`) || waiting.delete(id));
}

async function flush(): Promise<void> {
  const batch = [...waiting];
  waiting.clear();
  const keys = new Set<string>();
  const commands = batch.map(([id, n]) => {
    const [key, field] = id.split(' ');
    keys.add(key);
    return field ? ['HINCRBY', key, field, String(n)] : ['INCRBY', key, String(n)];
  });
  keys.forEach((key) => commands.push(['EXPIRE', key, String(DAY_S * (key.includes(':d:') ? 35 : STAT_DAYS_KEPT))]));
  // nicht gespeichert → beim nächsten Mal mit
  if (!(await pipeline(commands))) batch.forEach(([id, n]) => add(id, n));
}

/** Kosten eines Tages in Cent (ohne Google-Suchen), aus den Feldern von cost:<Tag> */
export const dayCents = (fields: Record<string, string | number>): number =>
  Object.entries(fields).reduce((sum, [name, n]) => sum + (name.endsWith(':n') ? 0 : Number(n) || 0), 0) / 1000;

/** Befehle, die guard() mitschickt … */
export const costReads = (device: string, now: Date): string[][] => [
  ['HGETALL', costDayKey(now)],
  ['GET', deviceKey(device, now)],
];

/** … und was sie sagen: bisherige Cent, heute alle zusammen und diesen Monat dieses Gerät */
export function costSoFar([day, own]: unknown[], device: string, now: Date): { day: number; device: number } {
  const today: Record<string, number> = {};
  const start = `${costDayKey(now)} `;
  waiting.forEach((n, id) => {
    if (id.startsWith(start)) today[id.slice(start.length)] = n;
  });
  return {
    day: dayCents(hashOf(day)) + dayCents(today),
    device: ((Number(own) || 0) + (waiting.get(deviceKey(device, now)) ?? 0)) / 1000,
  };
}
