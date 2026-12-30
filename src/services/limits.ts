/**
 * NUTZUNGSLIMITS – hier zentral einstellen (Davin 21.12.).
 *
 * Wie viele KI-Anfragen jemand pro Monat machen darf (Davin 29.12.). Der Server zählt mit (quota.server.ts) und lehnt ab,
 * wenn das Limit erreicht ist – das Handy kann das nicht umgehen. Die App zeigt nur an, was der Server sagt.
 *
 *  outfits = eine Runde mit 3 Outfits (Formular, Anlass-Kachel, „Neu mischen“, Chat-Nachricht, Schrank-Outfits).
 *            Kostet geschätzt 1,5 US-Cent, ab 1.1.2027 etwa 2.
 *  model   = ein Bild „Am Model“, geschätzt 4 bis 5,5 US-Cent.
 *
 * Kostenlos ohne Limit: Outfit des Tages, gespeicherte Outfits ansehen, Teile tauschen, Teilen, Wunschliste, Schrank-Scan
 * und Fragen im Chat, bei denen keine neuen Outfits kommen. Gegen Missbrauch gilt für alles zusammen AI_PERSON_CENTS.
 * Neuer Monat = am 1. um Mitternacht deutscher Zeit. Was wirklich anfällt, zeigt der Posteingang (costs.server.ts).
 */
export type Plan = 'free' | 'premium';
export type QuotaKind = 'outfits' | 'model';

export const USAGE_LIMITS: Record<Plan, Record<QuotaKind, number>> = {
  free: { outfits: 12, model: 4 },
  // für später (9,99 € im Monat) – noch nicht verkauft, nur vorbereitet (planFor in person.server.ts)
  premium: { outfits: 60, model: 15 },
};

/**
 * Vor dem Release gibt es in der Handy-App keine Limits (Davin 26.12.), auf der Webseite gelten sie weiter
 * (admin.server.ts). ZUM RELEASE auf true stellen und den Server hochladen.
 */
export const LIMITS = { on: false };

/**
 * Rückhalt gegen immer neue Geräte-Nummern: so viel geht für Gratis-Nutzer am TAG über einen Internet-Anschluss.
 * Nicht pro Monat, weil sich in Büros, Schulen und Mobilfunknetzen viele Leute einen Anschluss teilen.
 */
export const QUOTA_IP_PER_DAY: Record<QuotaKind, number> = { outfits: 24, model: 12 };

/**
 * Runde ohne ein einziges Outfit: wird gutgeschrieben (Davin 24.12.), höchstens so oft im Monat. Ohne Grenze könnte
 * jemand das Limit umgehen: das Handy meldet die leere Runde, der Server sieht die fertigen Outfits nicht.
 */
export const EMPTY_REFUNDS: Record<Plan, number> = { free: 4, premium: 20 };

/**
 * Kostendeckel je Person (angemeldet das Konto, sonst das Gerät) und Monat in US-Cent, für alles zusammen (Runden,
 * Bilder, Scans, Chat, Tauschen, Neuversuche).
 * Wer die Limits oben ganz ausnutzt, kommt geschätzt auf 58 bzw. 221: normale Nutzung stößt nie daran.
 */
export const AI_PERSON_CENTS: Record<Plan, number> = { free: 80, premium: 350 };

/**
 * Notbremse gegen eine hohe Rechnung: mehr US-Cent geben alle zusammen am Tag nicht aus (etwa 150 Runden), danach ist bis
 * Mitternacht Pause. Gilt auch vor dem Release. ZUM RELEASE erhöhen: etwa 300 je 100 aktive Nutzer.
 */
export const AI_DAY_CENTS = 300;
/** so viel dürfen Suche und Foto-Prüfung über die Notbremse: eine angefangene Runde wird noch fertig (Davin 30.12.) */
export const LAST_ROUND_DAY_CENTS = 10;
/** Upstash antwortet nicht, der gemeinsame Zähler fehlt: so viel darf jeder Server noch ausgeben (dazu LAST_ROUND_DAY_CENTS) */
export const OUTAGE_CENTS = 20;

/**
 * So viel US-Cent merkt der Server je Anfrage vor, bevor die KI läuft (danach zählt der echte Betrag): geschätzt etwas mehr,
 * als eine Anfrage kostet. Ohne Angabe von Google bleibt es bei diesem Betrag. Teurere Modelle: hier erhöhen.
 */
export const RESERVE_CENTS: Record<string, number> = {
  tryon: 6,
  stylist: 3,
  closet: 2,
  'photo-check': 0.5,
  'wardrobe-detect': 0.3,
};

/** Was der Server über das Limit sagt */
export interface QuotaState {
  kind: QuotaKind;
  plan: Plan;
  limit: number;
  used: number;
  remaining: number;
  /** Admin (admin.server.ts) oder Limits aus (LIMITS): kein Limit */
  unlimited?: true;
}

export type QuotaMap = Record<QuotaKind, QuotaState>;

/** Tag in deutscher Zeit (JJJJ-MM-TT) */
export function quotaDay(now = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Berlin',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

/** Monat in deutscher Zeit (JJJJ-MM) – am 1. gibt es neue Anfragen */
export const quotaMonth = (now = new Date()): string => quotaDay(now).slice(0, 7);

/** Stand für den Admin oder bei ausgeschalteten Limits: wird nicht gezählt und nie abgelehnt */
export function adminState(kind: QuotaKind): QuotaState {
  return { kind, plan: 'free', limit: ADMIN_LEFT, used: 0, remaining: ADMIN_LEFT, unlimited: true };
}
/** eine normale Zahl (kein Infinity – das geht in der Server-Antwort verloren) */
const ADMIN_LEFT = 1_000_000;

export function quotaState(kind: QuotaKind, plan: Plan, used: number): QuotaState {
  const limit = USAGE_LIMITS[plan][kind];
  const shown = Math.max(0, Math.min(used, limit));
  return { kind, plan, limit, used: shown, remaining: limit - shown };
}
