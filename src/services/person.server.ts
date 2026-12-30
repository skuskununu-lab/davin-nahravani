/** Wer fragt an? Internet-Anschluss, Konto und Plan (für guard.server.ts und quota.server.ts). */
import { sessionFrom } from '@/services/account/session.server';
import type { Plan } from '@/services/limits';

/**
 * Internet-Adresse des Anschlusses. Bei IPv6 gehören einem Anschluss sehr viele Adressen mit demselben Anfang (/64):
 * nur der zählt, sonst käme man mit immer neuen Adressen an jeder Grenze vorbei.
 */
export function clientIp(request: Request): string {
  const h = request.headers;
  // x-real-ip nennt Expo in der Hosting-Anleitung, der Anfang von x-forwarded-for kann vom Absender stammen (Davin 30.12.)
  const ip = (h.get('x-real-ip') ?? h.get('cf-connecting-ip') ?? h.get('x-forwarded-for')?.split(',')[0] ?? '')
    .trim()
    .slice(0, 64);
  if (!ip.includes(':') || ip.includes('.')) return ip || 'unknown';
  const [start, end] = ip.toLowerCase().split('::');
  const left = start ? start.split(':') : [];
  const right = end ? end.split(':') : [];
  // „::“ steht für so viele Nullen, dass es zusammen acht Blöcke sind
  if (end !== undefined) while (left.length + right.length < 8) left.push('0');
  return [...left, ...right]
    .slice(0, 4)
    .map((part) => part.replace(/^0+(?=.)/, ''))
    .join(':');
}

/**
 * Bezahlte Version: hier später nachsehen, ob das Konto bezahlt hat (z. B. App-Store-Abo im Konto-Speicher).
 * Bis dahin sind alle kostenlos.
 */
async function planFor(_uid: string | null): Promise<Plan> {
  return 'free';
}

export async function personOf(request: Request): Promise<{ uid: string | null; plan: Plan }> {
  const uid = await sessionFrom(request).catch(() => null);
  return { uid, plan: await planFor(uid) };
}
