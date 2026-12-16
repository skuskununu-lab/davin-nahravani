/**
 * Dauerhafter Speicher für Foto-Prüfungen (für alle Nutzer): jedes Shop-Foto wird nur EINMAL von Gemini geprüft.
 * Kostenlos über Upstash Redis (500.000 Befehle im Monat frei). Ohne die zwei Einträge auf expo.dev
 * (UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN) ist der Speicher einfach aus – alles läuft wie vorher.
 * Pro Server-Anfrage höchstens 2 Abrufe (1× lesen, 1× schreiben), wegen der Grenze von 10 Abrufen bei EAS Hosting.
 */
import { takeSubrequest } from '@/services/subrequests.server';

const TIMEOUT_MS = 2_000;
/** „kein Foto passt“ wird als leerer Text gespeichert */
const NONE = '';

export function hasPhotoStore(): boolean {
  return Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);
}

async function command<T>(args: string[]): Promise<T | null> {
  if (!hasPhotoStore() || !takeSubrequest('ai')) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(process.env.UPSTASH_REDIS_REST_URL!, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.UPSTASH_REDIS_REST_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { result?: T };
    return data.result ?? null;
  } catch {
    // Speicher langsam oder weg → einfach normal prüfen
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** gespeicherte Ergebnisse: Schlüssel → Foto-URL oder null (kein Foto passt); fehlt ein Schlüssel, ist nichts gespeichert */
export async function loadVerdicts(keys: string[]): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  if (!keys.length) return out;
  const values = await command<(string | null)[]>(['MGET', ...keys.map((k) => `pc:${k}`)]);
  values?.forEach((v, i) => {
    if (typeof v === 'string') out.set(keys[i], v === NONE ? null : v);
  });
  return out;
}

export async function saveVerdicts(entries: [string, string | null][]): Promise<void> {
  if (!entries.length) return;
  await command(['MSET', ...entries.flatMap(([k, v]) => [`pc:${k}`, v ?? NONE])]);
}
