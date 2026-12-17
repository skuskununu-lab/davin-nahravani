/** GET /api/health – sagt der App, ob die echte KI und echte Produkte eingerichtet sind. */
import { hasClaudeCredentials } from '@/services/ai/claude-stylist.server';
import { hasGeminiKey } from '@/services/ai/gemini-stylist.server';
import { hasPhotoStore } from '@/services/photoStore.server';
import { hasChannel3Key } from '@/services/products/channel3.server';
import { hasTryOnKey } from '@/services/tryon/tryon.server';

// Zum Nachprüfen, welche Server-Version wirklich online ist (bei jeder Server-Änderung hochzählen)
const BUILD = '2026-12-17-ausgelegt-reste-2';

/** Fehlersuche: ?probe=N macht N kleine Abrufe nach draußen und meldet, ab wann der Server „Too many subrequests“ sagt. */
async function probe(n: number): Promise<{ ok: number; error: string | null }> {
  for (let i = 0; i < n; i++) {
    try {
      await fetch('https://www.gstatic.com/generate_204');
    } catch (error) {
      return { ok: i, error: error instanceof Error ? error.message : String(error) };
    }
  }
  return { ok: n, error: null };
}

export async function GET(request: Request): Promise<Response> {
  const n = Math.min(Number(new URL(request.url).searchParams.get('probe')) || 0, 60);
  return Response.json({
    ...(n > 0 ? { probe: await probe(n) } : {}),
    ok: true,
    build: BUILD,
    ai: hasClaudeCredentials() ? 'claude' : hasGeminiKey() ? 'gemini' : 'demo',
    products: hasChannel3Key() ? 'channel3' : 'demo',
    tryon: hasTryOnKey() || hasGeminiKey(),
    // dauerhafter Speicher der Foto-Prüfungen (Upstash) eingerichtet?
    photoStore: hasPhotoStore(),
  });
}
