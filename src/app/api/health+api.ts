/** GET /api/health – sagt der App, ob die echte KI und echte Produkte eingerichtet sind. */
import { hasAppleWebLogin } from '@/services/account/apple.server';
import { hasGoogleLogin } from '@/services/account/google.server';
import { hasAuthSecret } from '@/services/account/session.server';
import { hasAccountStore } from '@/services/account/store.server';
import { hasClaudeCredentials } from '@/services/ai/claude-stylist.server';
import { hasGeminiKey } from '@/services/ai/gemini-stylist.server';
import { hasPhotoStore, pingStore } from '@/services/photoStore.server';
import { scoped } from '@/services/requestScope.server';
import { activeSources } from '@/services/products/sources.server';
import { hasTryOnKey } from '@/services/tryon/tryon.server';

// Zum Nachprüfen, welche Server-Version wirklich online ist (bei jeder Server-Änderung hochzählen)
const BUILD = '2026-12-26-shopify-3';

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

/** eigene Zähler je Anfrage (requestScope.server.ts) */
export const GET = scoped(handleGET);

async function handleGET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const n = Math.min(Number(params.get('probe')) || 0, 60);
  return Response.json({
    ...(n > 0 ? { probe: await probe(n) } : {}),
    // ?store=1: antwortet Upstash wirklich? (nach dem Eintragen der zwei Werte auf expo.dev)
    ...(params.get('store') && hasPhotoStore() ? { storeReachable: await pingStore() } : {}),
    ok: true,
    build: BUILD,
    ai: hasClaudeCredentials() ? 'claude' : hasGeminiKey() ? 'gemini' : 'demo',
    products: activeSources().length ? 'channel3' : 'demo',
    // eingerichtete Produktquellen, die erste wird zuerst gefragt
    sources: activeSources(),
    tryon: hasTryOnKey() || hasGeminiKey(),
    // dauerhafter Speicher der Foto-Prüfungen (Upstash) eingerichtet?
    photoStore: hasPhotoStore(),
    // Konten (Davin 20.12.): was ist auf expo.dev eingerichtet? (nur ja/nein, nie die Werte)
    login: {
      session: hasAuthSecret(),
      accounts: hasAccountStore(),
      google: hasGoogleLogin(),
      appleWeb: hasAppleWebLogin(),
    },
  });
}
