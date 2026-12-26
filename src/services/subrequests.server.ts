/**
 * EAS Hosting erlaubt pro Server-Anfrage nur 10 Abrufe nach draußen (gemessen 16.12. mit /api/health?probe)
 * („Too many subrequests“). Darum sucht die App die Teile selbst, je Suche eine eigene Anfrage.
 * Hier zählen wir trotzdem mit: die Produktsuche darf bis SEARCH_LIMIT, der Rest bleibt für Gemini.
 * Gezählt wird pro Anfrage (requestScope.server.ts): gleichzeitige Anfragen setzen sich den Zähler nicht mehr zurück.
 */
import { resetScope, scope } from './requestScope.server';

const TOTAL_LIMIT = 10;
const SEARCH_LIMIT = 6;

/** Abrufe der laufenden Anfrage */
export function subrequestsUsed(): number {
  return scope().subrequests;
}

/** so viele Abrufe darf die laufende Anfrage noch machen */
export function subrequestsLeft(): number {
  return TOTAL_LIMIT - scope().subrequests;
}

/** am Anfang einer Anfrage: Zähler dieser Anfrage auf 0 (außerhalb einer Anfrage, z. B. in Tests: Ersatz-Zähler) */
export function resetSubrequests(): void {
  resetScope();
}

/** true = es darf noch abgerufen werden (und zählt den Abruf mit). lookup = kostenlose Produkt-Abfrage (Preis/Verfügbarkeit) */
export function takeSubrequest(kind: 'search' | 'ai' | 'lookup'): boolean {
  const limit = kind === 'search' ? SEARCH_LIMIT : TOTAL_LIMIT;
  const s = scope();
  if (s.subrequests >= limit) return false;
  s.subrequests += 1;
  return true;
}
