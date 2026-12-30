/**
 * Geschätzte KI-Kosten einer Outfit-Anfrage (Davin 22.12.: Kosten je Schritt mitschreiben, nichts erfinden).
 * Tokens sind echte Zahlen aus Googles Antwort, die Cent sind daraus gerechnet: Listenpreise von
 * ai.google.dev/gemini-api/docs/pricing, geprüft am 30.12.2026, in $ je 1 Mio. Tokens [Eingabe, Ausgabe, Bild].
 */
const PRICES: Record<string, [number, number, number?]> = {
  'gemini-3.8-flash': [0.75, 3.75],
  'gemini-3-flash-preview': [0.5, 3],
  // Ersatz der Foto-Prüfung (photoCheck.server.ts)
  'gemini-3.6-flash': [0.75, 3.75],
  'gemini-3.1-flash-lite': [0.25, 1.5],
  'gemini-3.5-flash-lite': [0.3, 2.5],
  // Foto-Prüfung, Antworten sind kostenlos (geprüft am 23.12.2026)
  'gemini-decision-2': [0.1, 0],
  // „Am Model“: ein Bild in 1K sind 1.120 Bild-Tokens (3,36 Cent), dazu kommen Eingabefotos und Nachdenken
  'gemini-nano-banana-3': [1.5, 7.5, 30],
};
/** ab 1.1.2027 laut Google doppelt so teuer */
const PRICES_2027: Record<string, [number, number]> = { 'gemini-3.8-flash': [1.5, 7.5], 'gemini-3.6-flash': [1.5, 7.5] };

/** was Google von der Eingabe schon kannte, kostet nur ein Zehntel */
const CACHED_SHARE = 0.1;

/** Google-Suche der Stil-Recherche: 5.000 im Monat frei, danach 14 $ je 1.000 (alle Nutzer zusammen) */
export const SEARCHES_FREE = 5_000;
export const SEARCH_CENTS = 1.4;
/** Channel3, die Reserve der Produktsuche: 1.000 im Monat frei, danach 7 $ je 1.000 */
export const CHANNEL3_FREE = 1_000;
export const CHANNEL3_CENTS = 0.7;

export interface AiTokens {
  model: string;
  in: number;
  out: number;
  /** davon Eingabe, die Google schon kannte (Zwischenspeicher) */
  cached?: number;
  /** Bild-Tokens, extra zu `out` (nur „Am Model“) */
  img?: number;
}

/** US-Cent für diese Aufrufe; null, wenn für ein Modell kein Preis hinterlegt ist */
export function centsFor(calls: AiTokens[], at: Date = new Date()): number | null {
  let cents = 0;
  for (const c of calls) {
    const price = (at.getUTCFullYear() >= 2027 && PRICES_2027[c.model]) || PRICES[c.model];
    if (!price) return null;
    const input = c.in - (c.cached ?? 0) * (1 - CACHED_SHARE);
    cents += (input * price[0] + c.out * price[1] + (c.img ?? 0) * (price[2] ?? 0)) / 10_000;
  }
  return cents;
}
