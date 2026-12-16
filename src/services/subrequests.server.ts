/**
 * EAS Hosting erlaubt pro Server-Anfrage nur 10 Abrufe nach draußen (gemessen 16.12. mit /api/health?probe)
 * („Too many subrequests“). Darum sucht die App die Teile selbst, je Suche eine eigene Anfrage.
 * Hier zählen wir trotzdem mit: die Produktsuche darf bis SEARCH_LIMIT, der Rest bleibt für Gemini.
 */
const TOTAL_LIMIT = 10;
const SEARCH_LIMIT = 6;

export const subrequests = { used: 0 };

export function resetSubrequests(): void {
  subrequests.used = 0;
}

/** true = es darf noch abgerufen werden (und zählt den Abruf mit) */
export function takeSubrequest(kind: 'search' | 'ai'): boolean {
  const limit = kind === 'search' ? SEARCH_LIMIT : TOTAL_LIMIT;
  if (subrequests.used >= limit) return false;
  subrequests.used += 1;
  return true;
}
