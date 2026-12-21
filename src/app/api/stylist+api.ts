/**
 * Server-Route: POST /api/stylist
 * Läuft auf dem Entwicklungs-Server (npx expo start) bzw. später auf dem
 * Hosting (z. B. EAS Hosting). Hier – und nur hier – werden die geheimen
 * Schlüssel benutzt (Claude für die KI, Channel3 für echte Produkte).
 *
 *              | ohne Channel3            | mit Channel3
 *  ohne KI     | Demo-KI + Demo-Produkte  | Demo-KI + echte Produkte
 *  mit KI      | KI + Demo-Produkte       | KI + echte Produkte
 *
 * KI: Claude, wenn ANTHROPIC_API_KEY da ist, sonst Gemini (GEMINI_API_KEY, kostenlos).
 */
import Anthropic from '@anthropic-ai/sdk';

import { claudeStylist, hasClaudeCredentials } from '@/services/ai/claude-stylist.server';
import { guard } from '@/services/guard.server';
import { quotaReached, takeQuota } from '@/services/quota.server';
import { resetSubrequests, subrequests } from '@/services/subrequests.server';
import { searchDiag } from '@/services/products/fulfill';
import { photoCheckDiag } from '@/services/ai/photoCheck.server';
import { aiUsage, GeminiError, geminiStylist, hasGeminiKey, resetAiUsage } from '@/services/ai/gemini-stylist.server';
import { demoStylist, demoStylistWithProvider, productSourceNotice } from '@/services/ai/demo-stylist';
import type { StylistRequestBody, StylistResponseBody } from '@/services/ai/protocol';
import { demoProvider } from '@/services/products';
import { channel3FromEnv } from '@/services/products/channel3.server';
import { ProductSourceError, type ProductProvider } from '@/services/products/types';

function notice(locale: 'de' | 'en', de: string, en: string) {
  return locale === 'de' ? de : en;
}

function claudeErrorNotice(error: unknown, locale: 'de' | 'en'): string {
  if (error instanceof GeminiError && error.status === 429) {
    return notice(
      locale,
      'Das kostenlose KI-Kontingent ist für heute aufgebraucht – Demo-KI springt ein.',
      'The free AI quota is used up for today – using the demo AI.',
    );
  }
  if (error instanceof GeminiError && (error.status === 401 || error.status === 403 || error.status === 400)) {
    return notice(
      locale,
      `KI-Fehler (${error.status}) – Demo-KI springt ein.`,
      `AI error (${error.status}) – using the demo AI.`,
    );
  }
  if (error instanceof Anthropic.AuthenticationError) {
    return notice(locale, 'Der KI-Schlüssel ist ungültig – Demo-KI springt ein.', 'The AI key is invalid – using the demo AI.');
  }
  if (error instanceof Anthropic.RateLimitError) {
    return notice(
      locale,
      'Die KI ist gerade ausgelastet – Demo-KI springt ein.',
      'The AI is busy right now – using the demo AI.',
    );
  }
  if (error instanceof Anthropic.APIError) {
    return notice(
      locale,
      `KI-Fehler (${error.status}) – Demo-KI springt ein.`,
      `AI error (${error.status}) – using the demo AI.`,
    );
  }
  return notice(locale, 'Die KI hat nicht geantwortet – Demo-KI springt ein.', 'The AI did not answer – using the demo AI.');
}

// Fehlersuche: Schlüssel-ähnliche Zeichenketten unkenntlich machen
const mask = (text: string) => text.replace(/AIza[0-9A-Za-z_-]{10,}/g, 'AIza…').replace(/sk-[0-9A-Za-z_-]{10,}/g, 'sk-…');

/** Demo-KI, wenn möglich mit echten Produkten; fällt bei Problemen auf Demo-Produkte zurück. */
async function demoAnswer(body: StylistRequestBody, live: ProductProvider | null): Promise<StylistResponseBody> {
  if (!live) return demoStylist(body);
  try {
    return await demoStylistWithProvider(body, live);
  } catch (error) {
    console.warn('[stylist] product source failed, using demo products:', error);
    return {
      ...demoStylist(body),
      notice: productSourceNotice(error, body.locale === 'en' ? 'en' : 'de'),
      productError: mask(error instanceof Error ? `${error.name}: ${error.message}` : String(error)),
    };
  }
}

const photoDiag = () => ({
  subrequests: subrequests.used,
  usage: { tokens: aiUsage.tokens, searches: aiUsage.searches },
  ...(photoCheckDiag.error ? { photoError: mask(photoCheckDiag.error) } : {}),
  ...(searchDiag.errors.length ? { searchErrors: searchDiag.errors.slice(0, 10).map(mask) } : {}),
});

export async function POST(request: Request): Promise<Response> {
  resetAiUsage();
  photoCheckDiag.error = null;
  searchDiag.errors = [];
  resetSubrequests();
  const blocked = await guard(request, 'stylist');
  if (blocked) return blocked;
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
  const source = channel3FromEnv();
  // App sucht die Teile selbst (je Teil eine eigene Anfrage) → hier nur planen
  const live = source && body.deferProducts ? { ...source, defer: true } : source;

  const stylist = hasClaudeCredentials() ? claudeStylist : hasGeminiKey() ? geminiStylist : null;
  if (!stylist) {
    return Response.json(await demoAnswer(body, live));
  }
  // Tageslimit (limits.ts): ist es erreicht, läuft keine KI. Rückfragen („erst fragen“) zählen nicht als Outfit-Runde.
  const ticket = body.askFirst ? null : await takeQuota(request, 'outfits');
  if (ticket && !ticket.ok) return quotaReached(ticket.state);
  const quota = ticket?.state;

  try {
    try {
      return Response.json({ ...(await stylist(body, live ?? demoProvider)), ...photoDiag(), quota });
    } catch (error) {
      // Produktquelle kaputt (Schlüssel/Guthaben)? Dann Claude mit Demo-Produkten.
      if (live && error instanceof ProductSourceError) {
        console.warn('[stylist] product source failed, AI with demo products:', error);
        const result = await stylist(body, demoProvider);
        return Response.json({
          ...result,
          notice: productSourceNotice(error, locale),
          quota,
        } satisfies StylistResponseBody);
      }
      throw error;
    }
  } catch (error) {
    console.warn('[stylist] AI failed, falling back to demo:', error);
    const result = await demoAnswer(body, live);
    // keine echte KI-Antwort → die Runde zählt nicht
    const back = ticket ? await ticket.refund() : undefined;
    return Response.json({
      ...result,
      quota: back,
      notice: result.notice ?? claudeErrorNotice(error, locale),
      aiError: mask(error instanceof Error ? `${error.name}: ${error.message}` : String(error)),
      ...photoDiag(),
    } satisfies StylistResponseBody);
  }
}
