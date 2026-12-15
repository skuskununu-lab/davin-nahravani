/** GET /api/health – sagt der App, ob die echte KI eingerichtet ist. */
import { hasClaudeCredentials } from '@/services/ai/claude-stylist.server';

export function GET(): Response {
  return Response.json({ ok: true, ai: hasClaudeCredentials() ? 'claude' : 'demo' });
}
