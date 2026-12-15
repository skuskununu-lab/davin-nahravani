/**
 * So spricht die App mit dem Stylisten.
 * Erst wird der Server gefragt (dort kann die echte KI laufen).
 * Ist der Server nicht erreichbar, rechnet die Demo-KI direkt im Handy.
 */
import { demoStylist } from './demo-stylist';
import type { StylistRequestBody, StylistResponseBody } from './protocol';

export type { StylistRequestBody, StylistResponseBody } from './protocol';

const TIMEOUT_MS = 120_000;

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
    if (!Array.isArray(data.outfits)) throw new Error('bad response');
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

export async function fetchAiMode(): Promise<'claude' | 'demo' | 'offline'> {
  try {
    const res = await fetch('/api/health');
    if (!res.ok) return 'offline';
    const data = (await res.json()) as { ai?: string };
    return data.ai === 'claude' ? 'claude' : 'demo';
  } catch {
    return 'offline';
  }
}
