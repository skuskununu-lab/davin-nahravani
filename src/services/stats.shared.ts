/**
 * Anonyme Nutzungsstatistik (Davin 20.12.): nur Tages-Summen je Ereignis („heute 37× Outfits erstellt“).
 * Keine Geräte-Nummer, keine IP, kein Name, keine E-Mail – nichts, was auf eine Person zeigt.
 * Diese Datei läuft auf dem Handy und auf dem Server (keine Abhängigkeiten).
 */
export const STAT_EVENTS = [
  'app_open',
  'outfits_created',
  'outfits_failed',
  'limit_reached',
  'closet_outfits',
  'chat_message',
  'outfit_saved',
  'outfit_liked',
  'budget_raised',
  'outfit_disliked',
  'daily_opened',
  'share_opened',
  'tryon_opened',
  'wish_added',
  'wish_outfits',
  'report_sent',
  'feedback_sent',
  'login_apple',
  'login_google',
  'login_guest',
  'account_deleted',
] as const;
export type StatEvent = (typeof STAT_EVENTS)[number];

export const STAT_PLATFORMS = ['ios', 'android', 'web'] as const;
export const STAT_DAYS_KEPT = 400;
export const STAT_MAX_COUNT = 50;

export const statsKey = (day: string) => `stats:${day}`;
