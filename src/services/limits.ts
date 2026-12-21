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

/** Mehrere Handys im selben WLAN teilen sich eine Internet-Adresse → dort so viel mal mehr erlaubt */
export const QUOTA_IP_FACTOR = 4;

/** Was der Server über das Limit sagt */
export interface QuotaState {
  kind: QuotaKind;
  plan: Plan;
  limit: number;
  used: number;
  remaining: number;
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

export function quotaState(kind: QuotaKind, plan: Plan, used: number): QuotaState {
  const limit = USAGE_LIMITS[plan][kind];
  const shown = Math.max(0, Math.min(used, limit));
  return { kind, plan, limit, used: shown, remaining: limit - shown };
}
