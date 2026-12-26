/**
 * NUTZUNGSLIMITS – hier zentral einstellen (Davin 21.12.).
 *
 * Wie viele KI-Anfragen jemand pro Tag machen darf. Der Server zählt mit (quota.server.ts) und lehnt ab,
 * wenn das Limit erreicht ist – das Handy kann das nicht umgehen. Die App zeigt nur an, was der Server sagt.
 *
 *  outfits = eine Runde mit 3 Outfits (Formular, Anlass-Kachel, „Neu mischen“, Chat-Nachricht, Schrank-Outfits).
 *            Kostet heute ca. 8 Cent (ab 1.1.2027 bis ca. 25 Cent), vor allem die Foto-Prüfung.
 *  model   = ein Bild „Am Model“ (ca. 3,4 Cent).
 *
 * Kostenlos ohne Limit: Outfit des Tages, gespeicherte Outfits ansehen, Teile tauschen, Teilen, Wunschliste.
 * Neuer Tag = Mitternacht deutscher Zeit.
 */
export type Plan = 'free' | 'premium';
export type QuotaKind = 'outfits' | 'model';

export const USAGE_LIMITS: Record<Plan, Record<QuotaKind, number>> = {
  // kostenlos: reicht für normales Stöbern (die meisten machen 1–3 Runden am Tag)
  free: { outfits: 6, model: 3 },
  // für später (kostenpflichtige Version) – noch nicht verkauft, nur vorbereitet
  premium: { outfits: 40, model: 20 },
};

/**
 * Welche Tageslimits gelten. Vor dem Release sind Outfits in der Handy-App ohne Limit (Davin 26.12.), auf der Webseite
 * gilt es weiter (admin.server.ts). ZUM RELEASE outfits wieder auf true stellen und den Server hochladen.
 */
export const LIMITS_ON: Record<QuotaKind, boolean> = { outfits: false, model: true };

/** Mehrere Handys im selben WLAN teilen sich eine Internet-Adresse → dort so viel mal mehr erlaubt */
export const QUOTA_IP_FACTOR = 4;

/**
 * Runde ohne ein einziges Outfit: wird gutgeschrieben (Davin 24.12.), höchstens so oft am Tag. Ohne Grenze könnte
 * jemand das Tageslimit umgehen: das Handy meldet die leere Runde, der Server sieht die fertigen Outfits nicht.
 */
export const EMPTY_REFUNDS = 2;

/** Was der Server über das Limit sagt */
export interface QuotaState {
  kind: QuotaKind;
  plan: Plan;
  limit: number;
  used: number;
  remaining: number;
  /** Admin (admin.server.ts) oder Limit aus (LIMITS_ON): kein Tageslimit */
  unlimited?: true;
}

export type QuotaMap = Record<QuotaKind, QuotaState>;

/** Tag in deutscher Zeit (JJJJ-MM-TT) – um Mitternacht gibt es neue Anfragen */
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

/** Stand für den Admin oder bei ausgeschaltetem Limit: wird nicht gezählt und nie abgelehnt */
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
