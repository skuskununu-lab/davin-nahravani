/**
 * Admin ohne Limits (Davin 22.12.): In der Entwicklungs- und Testphase darf der Administrator unbegrenzt Outfits und
 * Model-Bilder machen. Das ist KEINE allgemeine Nutzerregel – für alle anderen gelten die Zahlen aus limits.ts.
 *
 * Der Admin-Code steht nur auf expo.dev (ADMIN_CODE). Davin tippt ihn einmal in seiner App ein (admin.ts); im App-Code
 * steht er nie. Ohne ADMIN_CODE auf dem Server gibt es keinen Admin.
 */
import { ADMIN_HEADER, normalizeAdminCode } from '@/services/appAccess';
import { LIMITS } from '@/services/limits';

const MIN_LENGTH = 16;

export function isAdmin(request: Request): boolean {
  const code = normalizeAdminCode(process.env.ADMIN_CODE ?? '');
  const sent = normalizeAdminCode(request.headers.get(ADMIN_HEADER) ?? '');
  if (code.length < MIN_LENGTH || sent.length !== code.length) return false;
  // immer alle Zeichen vergleichen (verrät nicht über die Dauer, wie viel gestimmt hat)
  let diff = 0;
  for (let i = 0; i < code.length; i++) diff |= code.charCodeAt(i) ^ sent.charCodeAt(i);
  return diff === 0;
}

/**
 * Browser nennen sich immer „Mozilla/…“, die Handy-App nie. Fehlt der Name, zählt es als App. „Origin“ taugt dafür nicht:
 * auf EAS Hosting galt damit auch eine Anfrage ohne diese Kopfzeile als Webseite (26.12.).
 */
const fromWebsite = ({ headers }: Request) => /^\s*mozilla\//i.test(headers.get('user-agent') ?? '');

/**
 * Keine Tageslimits: immer beim Admin, vor dem Release (LIMITS) auch in der Handy-App. Die öffentliche Webseite behält sie,
 * damit nicht jeder Besucher unbegrenzt KI-Kosten auslöst. Kein echter Schutz: ein Programm kann sich als App ausgeben,
 * dann bremst die Grenze je IP (guard.server.ts).
 */
export const noLimit = (request: Request): boolean => isAdmin(request) || (!LIMITS.on && !fromWebsite(request));
