/** GET /api/health – sagt der App, ob die echte KI und echte Produkte eingerichtet sind. */
import { hasClaudeCredentials } from '@/services/ai/claude-stylist.server';
import { hasGeminiKey } from '@/services/ai/gemini-stylist.server';
import { hasChannel3Key } from '@/services/products/channel3.server';
import { hasTryOnKey } from '@/services/tryon/tryon.server';

export function GET(): Response {
  return Response.json({
    ok: true,
    ai: hasClaudeCredentials() ? 'claude' : hasGeminiKey() ? 'gemini' : 'demo',
    products: hasChannel3Key() ? 'channel3' : 'demo',
    tryon: hasTryOnKey(),
  });
}
