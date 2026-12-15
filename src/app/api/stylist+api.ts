/**
 * Server-Route: POST /api/stylist
 * Läuft auf dem Entwicklungs-Server (npx expo start) bzw. später auf dem
 * Hosting (z. B. EAS Hosting). Hier – und nur hier – wird die echte KI benutzt.
 */
import Anthropic from '@anthropic-ai/sdk';

import { claudeStylist, hasClaudeCredentials } from '@/services/ai/claude-stylist.server';
import { demoStylist } from '@/services/ai/demo-stylist';
import type { StylistRequestBody, StylistResponseBody } from '@/services/ai/protocol';

function notice(locale: 'de' | 'en', de: string, en: string) {
  return locale === 'de' ? de : en;
}

export async function POST(request: Request): Promise<Response> {
  let body: StylistRequestBody;
  try {
    body = (await request.json()) as StylistRequestBody;
  } catch {
    return Response.json({ error: 'invalid json' }, { status: 400 });
  }
  if (!body?.request) {
    return Response.json({ error: 'missing request' }, { status: 400 });
  }
  const locale = body.locale === 'en' ? 'en' : 'de';

  if (!hasClaudeCredentials()) {
    return Response.json(demoStylist(body) satisfies StylistResponseBody);
  }

  try {
    return Response.json(await claudeStylist(body));
  } catch (error) {
    let text: string;
    if (error instanceof Anthropic.AuthenticationError) {
      text = notice(locale, 'Der KI-Schlüssel ist ungültig – Demo-KI springt ein.', 'The AI key is invalid – using the demo AI.');
    } else if (error instanceof Anthropic.RateLimitError) {
      text = notice(locale, 'Die KI ist gerade ausgelastet – Demo-KI springt ein.', 'The AI is busy right now – using the demo AI.');
    } else if (error instanceof Anthropic.APIError) {
      text = notice(locale, `KI-Fehler (${error.status}) – Demo-KI springt ein.`, `AI error (${error.status}) – using the demo AI.`);
    } else {
      text = notice(locale, 'Die KI hat nicht geantwortet – Demo-KI springt ein.', 'The AI did not answer – using the demo AI.');
    }
    console.warn('[stylist] Claude failed, falling back to demo:', error);
    return Response.json({ ...demoStylist(body), notice: text } satisfies StylistResponseBody);
  }
}
