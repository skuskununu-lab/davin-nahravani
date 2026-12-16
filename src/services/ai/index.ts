/**
 * So spricht die App mit dem Stylisten.
 * Erst wird der Server gefragt (dort können die echte KI und echte Produkte laufen).
 * Ist der Server nicht erreichbar, rechnet die Demo-KI direkt im Handy.
 */
import { demoStylist } from './demo-stylist';
import type { StylistRequestBody, StylistResponseBody } from './protocol';

export type { OwnItemPayload, StylistRequestBody, StylistResponseBody } from './protocol';

const TIMEOUT_MS = 150_000;

export async function askStylist(body: StylistRequestBody): Promise<StylistResponseBody> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch('/api/stylist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as StylistResponseBody;
    if (!Array.isArray(data.outfits) || typeof data.reply !== 'string') throw new Error('bad response');
    return data;
  } catch (error) {
    console.warn('[stylist] server not reachable, using on-device demo:', error);
    const result = demoStylist(body);
    return {
      ...result,
      notice:
        body.locale === 'en'
          ? 'Server not reachable – the demo AI on your phone answered.'
          : 'Server nicht erreichbar – die Demo-KI auf dem Handy hat geantwortet.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export interface ServerStatus {
  ai: 'claude' | 'gemini' | 'demo' | 'offline';
  products: 'channel3' | 'demo';
  /** "Am Model"-Foto möglich (FASHN-Schlüssel auf dem Server) */
  tryon: boolean;
}

export async function fetchServerStatus(): Promise<ServerStatus> {
  try {
    const res = await fetch('/api/health');
    if (!res.ok) return { ai: 'offline', products: 'demo', tryon: false };
    const data = (await res.json()) as { ai?: string; products?: string; tryon?: boolean };
    return {
      ai: data.ai === 'claude' || data.ai === 'gemini' ? data.ai : 'demo',
      products: data.products === 'channel3' ? 'channel3' : 'demo',
      tryon: data.tryon === true,
    };
  } catch {
    return { ai: 'offline', products: 'demo', tryon: false };
  }
}

/** Fragt beim Server ein Foto "am Model" an. Gibt die Bild-Adresse zurück oder null. */
export async function requestTryOn(items: { src: string; slot: string }[], gender: 'women' | 'men'): Promise<string | null> {
  try {
    const res = await fetch('/api/tryon', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items, gender }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { image?: string };
    return data.image ?? null;
  } catch {
    return null;
  }
}
