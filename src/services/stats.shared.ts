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

const TRACE_ID = /^r-[a-z0-9]{6,24}$/;
const STEP_NAME = /^[a-z0-9-]{1,20}$/;
const NOTE = /^[A-Za-z0-9 :._-]{1,40}$/;
const num = (v: unknown) =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(Math.round(v), 10_000_000) : undefined;

/** Cent mit drei Stellen; null = Preis unbekannt */
const cents = (v: unknown) =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(Math.round(v * 1000) / 1000, 100_000) : null;

/** nur die erwarteten Felder übernehmen (Zahlen, kurze Schritt-Namen, Fehlercodes) – nie freien Text */
/** Zeitmessung der App (timing.ts) für das Server-Log: */
export function cleanTimings(raw: unknown): Record<string, unknown>[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 5).flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return [];
    const t = entry as Record<string, unknown>;
    if (typeof t.id !== 'string' || !TRACE_ID.test(t.id)) return [];
    const steps: Record<string, unknown> = {};
    if (t.steps && typeof t.steps === 'object') {
      Object.entries(t.steps as Record<string, unknown>)
        .slice(0, 20)
        .forEach(([name, v]) => {
          if (!STEP_NAME.test(name) || !v || typeof v !== 'object') return;
          const e = v as Record<string, unknown>;
          const notes = Array.isArray(e.notes) ? e.notes.filter((n) => typeof n === 'string' && NOTE.test(n)).slice(0, 3) : [];
          steps[name] = {
            n: num(e.n) ?? 0,
            ms: num(e.ms) ?? 0,
            max: num(e.max) ?? 0,
            fail: num(e.fail) ?? 0,
            ...(notes.length ? { notes } : {}),
          };
        });
    }
    const ai: Record<string, unknown> = {};
    if (t.ai && typeof t.ai === 'object') {
      Object.entries(t.ai as Record<string, unknown>)
        .slice(0, 10)
        .forEach(([name, v]) => {
          if (!STEP_NAME.test(name) || !v || typeof v !== 'object') return;
          const e = v as Record<string, unknown>;
          ai[name] = { n: num(e.n) ?? 0, in: num(e.in) ?? 0, out: num(e.out) ?? 0, ct: cents(e.ct) };
        });
    }
    return [
      {
        id: t.id,
        aborted: t.aborted === true || undefined,
        look1: num(t.look1),
        all: num(t.all),
        steps,
        ...(Object.keys(ai).length ? { ai, looks: num(t.looks) } : {}),
      },
    ];
  });
}
