/**
 * Dauerhafter Speicher für Foto-Prüfungen (für alle Nutzer): jedes Shop-Foto wird nur EINMAL von Gemini geprüft.
 * Kostenlos über Upstash Redis (500.000 Befehle im Monat frei). Ohne die zwei Einträge auf expo.dev
 * (UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN) ist der Speicher einfach aus – alles läuft wie vorher.
 * Pro Server-Anfrage höchstens 2 Abrufe (1× lesen, 1× schreiben), wegen der Grenze von 10 Abrufen bei EAS Hosting.
 */
import { takeSubrequest } from '@/services/subrequests.server';

const TIMEOUT_MS = 2_000;

/** Ein gespeichertes Prüf-Ergebnis: nur Ergebnis und Eckdaten, nie das Bild selbst und nichts über Personen */
export interface StoredVerdict {
  /** das freigegebene Foto · null = kein Foto passt */
  url: string | null;
  /** welches KI-Modell geprüft hat */
  model: string;
  /** wann geprüft wurde (Millisekunden) */
  at: number;
  /** Fingerabdruck (SHA-256) der angesehenen Fotos, nach ihrem Platz in der Galerie */
  prints: Record<number, string>;
}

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

/** Verbindung prüfen (nach dem Eintragen auf expo.dev): 1 Befehl, true = Upstash antwortet */
export async function pingStore(): Promise<boolean> {
  return (await command<string>(['PING'])) === 'PONG';
}

/** gespeicherte Ergebnisse je Schlüssel; fehlt ein Schlüssel oder ist der Eintrag unlesbar, ist nichts gespeichert */
export async function loadVerdicts(keys: string[]): Promise<Map<string, StoredVerdict>> {
  const out = new Map<string, StoredVerdict>();
  if (!keys.length) return out;
  const values = await command<(string | null)[]>(['MGET', ...keys.map((k) => `pc:${k}`)]);
  values?.forEach((v, i) => {
    try {
      const entry = JSON.parse(v ?? 'null') as StoredVerdict | null;
      if (entry?.model && entry.prints) out.set(keys[i], entry);
    } catch {
      // unlesbar → neu prüfen
    }
  });
  return out;
}

/** Foto-Prüfungen gelten 30 Tage (Davin 21.12.), dann wird neu geprüft (Shops ändern Fotos, Teile verschwinden) */
export const VERDICT_TTL_S = 30 * 24 * 60 * 60;

export async function saveVerdicts(entries: [string, StoredVerdict][]): Promise<void> {
  if (!entries.length) return;
  // mehrere SET … EX in EINEM Abruf (Upstash „pipeline“), wegen der Grenze von 10 Abrufen
  await pipeline(entries.map(([k, v]) => ['SET', `pc:${k}`, JSON.stringify(v), 'EX', String(VERDICT_TTL_S)]));
}

async function pipeline(commands: string[][]): Promise<void> {
  if (!commands.length || !hasPhotoStore() || !takeSubrequest('ai')) return;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    await fetch(`${process.env.UPSTASH_REDIS_REST_URL!.replace(/\/$/, '')}/pipeline`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.UPSTASH_REDIS_REST_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(commands),
      signal: controller.signal,
    });
  } catch {
    // Speicher weg → nächstes Mal wird eben neu geprüft
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Gemeinsamer Such-Speicher (Davin 21.12.: Channel3-Suchen für alle Nutzer wiederverwenden, 3 h).
 * Nur fertige Treffer-Listen, keine Personendaten. Ohne Upstash: null (es wird normal gesucht).
 */
export async function loadCached<T>(key: string): Promise<T | null> {
  const raw = await command<string>(['GET', key]);
  if (typeof raw !== 'string') return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function saveCached(key: string, value: unknown, ttlSeconds: number): Promise<void> {
  await pipeline([['SET', key, JSON.stringify(value), 'EX', String(ttlSeconds)]]);
}
