/**
 * Konto-Daten in der Cloud (Davin 20.12., Karte „Wo sollen Konten gesichert werden?“):
 * ein Eintrag pro Konto in Upstash (`acct:<konto-id>`): gespeicherte Outfits, Merkliste, Vorlieben, Formular.
 * Schrank-Fotos bleiben auf dem Handy. Löschen entfernt den Eintrag sofort.
 */
import { takeSubrequest } from '@/services/subrequests.server';

export const MAX_ACCOUNT_BYTES = 2_000_000;
const TIMEOUT_MS = 4_000;

export function hasAccountStore(): boolean {
  return Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);
}

async function command<T>(args: string[]): Promise<{ ok: boolean; result: T | null }> {
  if (!hasAccountStore() || !takeSubrequest('ai')) return { ok: false, result: null };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(process.env.UPSTASH_REDIS_REST_URL!, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.UPSTASH_REDIS_REST_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
      signal: controller.signal,
    });
    if (!res.ok) return { ok: false, result: null };
    return { ok: true, result: ((await res.json()) as { result?: T }).result ?? null };
  } catch {
    return { ok: false, result: null };
  } finally {
    clearTimeout(timer);
  }
}

const key = (uid: string) => `acct:${uid}`;

export async function loadAccount(uid: string): Promise<{ ok: boolean; data: string | null }> {
  const r = await command<string>(['GET', key(uid)]);
  return { ok: r.ok, data: r.result };
}

export async function saveAccount(uid: string, data: string): Promise<boolean> {
  return (await command(['SET', key(uid), data])).ok;
}

export async function deleteAccount(uid: string): Promise<boolean> {
  return (await command(['DEL', key(uid)])).ok;
}
