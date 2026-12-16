/**
 * EAS Hosting (Cloudflare) erlaubt pro Server-Anfrage nur ca. 50 Abrufe nach draußen
 * („Too many subrequests“). Darum zählen wir mit und teilen auf:
 * die Produktsuche darf bis SEARCH_LIMIT, der Rest bleibt für Gemini (Planen + Foto-Prüfung).
 */
const TOTAL_LIMIT = 48;
const SEARCH_LIMIT = 38;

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
