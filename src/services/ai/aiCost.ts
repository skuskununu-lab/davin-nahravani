/**
 * Geschätzte KI-Kosten einer Outfit-Anfrage (Davin 22.12.: Kosten je Schritt mitschreiben, nichts erfinden).
 * Tokens sind echte Zahlen aus Googles Antwort, die Cent sind daraus gerechnet: Listenpreise von
 * ai.google.dev/gemini-api/docs/pricing, geprüft am 22.12.2026, in $ je 1 Mio. Tokens [Eingabe, Ausgabe].
 */
const PRICES: Record<string, [number, number]> = {
  'gemini-3.8-flash': [0.75, 3.75],
  'gemini-3-flash-preview': [0.5, 3],
  'gemini-3.5-flash-lite': [0.3, 2.5],
  // Foto-Prüfung, Antworten sind kostenlos (geprüft am 23.12.2026)
  'gemini-decision-2': [0.1, 0],
};
/** ab 1.1.2027 laut Google doppelt so teuer */
const PRICES_2027: Record<string, [number, number]> = { 'gemini-3.8-flash': [1.5, 7.5] };

export interface AiTokens {
  model: string;
  in: number;
  out: number;
}

/** US-Cent für diese Aufrufe; null, wenn für ein Modell kein Preis hinterlegt ist */
export function centsFor(calls: AiTokens[], at: Date = new Date()): number | null {
  let cents = 0;
  for (const c of calls) {
    const price = (at.getUTCFullYear() >= 2027 && PRICES_2027[c.model]) || PRICES[c.model];
    if (!price) return null;
    cents += (c.in * price[0] + c.out * price[1]) / 10_000;
  }
  return cents;
}
