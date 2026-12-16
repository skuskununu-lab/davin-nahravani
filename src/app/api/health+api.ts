/** GET /api/health – sagt der App, ob die echte KI und echte Produkte eingerichtet sind. */
import { hasClaudeCredentials } from '@/services/ai/claude-stylist.server';
import { hasGeminiKey } from '@/services/ai/gemini-stylist.server';
import { hasChannel3Key } from '@/services/products/channel3.server';
import { hasTryOnKey } from '@/services/tryon/tryon.server';

// Zum Nachprüfen, welche Server-Version wirklich online ist (bei jeder Server-Änderung hochzählen)
const BUILD = '2026-12-16-photo-url';

export function GET(): Response {
  return Response.json({
    ok: true,
    build: BUILD,
    ai: hasClaudeCredentials() ? 'claude' : hasGeminiKey() ? 'gemini' : 'demo',
    products: hasChannel3Key() ? 'channel3' : 'demo',
    tryon: hasTryOnKey(),
  });
}
