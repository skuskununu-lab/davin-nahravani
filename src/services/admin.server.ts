/**
 * Admin ohne Limits (Davin 22.12.): In der Entwicklungs- und Testphase darf der Administrator unbegrenzt Outfits und
 * Model-Bilder machen. Das ist KEINE allgemeine Nutzerregel – für alle anderen gelten die Zahlen aus limits.ts.
 *
 * Der Admin-Code steht nur auf expo.dev (ADMIN_CODE) und in Davins Test-Version der App (EXPO_PUBLIC_ADMIN_CODE beim
 * Hochladen auf den Kanal „preview“). In die Store-Version und auf die Web-Seite kommt er nie.
 * Ohne ADMIN_CODE auf dem Server gibt es keinen Admin.
 */
import { ADMIN_HEADER } from '@/services/appAccess';

const MIN_LENGTH = 32;

export function isAdmin(request: Request): boolean {
  const code = process.env.ADMIN_CODE ?? '';
  const sent = request.headers.get(ADMIN_HEADER) ?? '';
  if (code.length < MIN_LENGTH || sent.length !== code.length) return false;
  // immer alle Zeichen vergleichen (verrät nicht über die Dauer, wie viel gestimmt hat)
  let diff = 0;
  for (let i = 0; i < code.length; i++) diff |= code.charCodeAt(i) ^ sent.charCodeAt(i);
  return diff === 0;
}
