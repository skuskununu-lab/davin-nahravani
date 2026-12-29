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

import { claudeStylist, formOnly, hasClaudeCredentials, photosOnly } from '@/services/ai/claude-stylist.server';
import { guard, publicError as mask, readJson } from '@/services/guard.server';
import { quotaReached, takeQuota } from '@/services/quota.server';
import { scope, scoped, streamed, usageReport } from '@/services/requestScope.server';
import { GeminiError, geminiStylist, hasGeminiKey } from '@/services/ai/gemini-stylist.server';
import { demoStylist, demoStylistWithProvider, productSourceNotice } from '@/services/ai/demo-stylist';
import type { PlannedLook, StylistRequestBody, StylistResponseBody } from '@/services/ai/protocol';
import { demoProvider } from '@/services/products';
import { liveProducts } from '@/services/products/sources.server';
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

/** Demo-KI, wenn möglich mit echten Produkten; fällt bei Problemen auf Demo-Produkte zurück. */
async function demoAnswer(body: StylistRequestBody, live: ProductProvider | null): Promise<StylistResponseBody> {
  if (!live) return demoStylist(body);
  try {
    return await demoStylistWithProvider(body, live, scope().searchErrors);
  } catch (error) {
    console.warn('[stylist] product source failed, using demo products:', error);
    return {
      ...demoStylist(body),
      notice: productSourceNotice(error, body.locale === 'en' ? 'en' : 'de'),
      productError: mask(error instanceof Error ? `${error.name}: ${error.message}` : String(error)),
    };
  }
}

/** Messwerte NUR dieser Anfrage (gleichzeitige Anfragen anderer Nutzer zählen nicht mit) */
const photoDiag = () => {
  const s = scope();
  const usage = usageReport(s);
  return {
    subrequests: usage.subrequests,
    usage,
    ...(s.photo.error ? { photoError: mask(s.photo.error) } : {}),
    ...(s.searchErrors.length ? { searchErrors: s.searchErrors.slice(0, 10).map(mask) } : {}),
  };
};

/** bis zu 10 Stilfotos und 3 eigene Teile */
const MAX_BODY = 20_000_000;
/** alles ohne Fotos: Wünsche, Chat und Schrank. Jeder Buchstabe kostet KI-Geld */
const MAX_TEXT = 300_000;
/** eine Chat-Nachricht */
const MAX_WORDS = 4_000;

const textLength = ({ images: _photos, ...body }: StylistRequestBody) =>
  JSON.stringify({ ...body, ownItems: body.ownItems?.map(({ imageBase64: _photo, ...item }) => item) }).length;

/** jede Anfrage mit eigenen Zählern */
export const POST = scoped(handlePost);

async function handlePost(request: Request): Promise<Response> {
  const blocked = await guard(request, 'stylist');
  if (blocked) return blocked;
  const body = await readJson<StylistRequestBody>(request, MAX_BODY);
  if (body instanceof Response) return body;
  if (!body.request) {
    return Response.json({ error: 'missing request' }, { status: 400 });
  }
  if (textLength(body) > MAX_TEXT) return Response.json({ error: 'too_large' }, { status: 413 });
  body.message = body.message?.slice(0, MAX_WORDS);
  body.history = body.history?.map((h) => ({ ...h, text: h.text.slice(0, MAX_WORDS) }));
  const locale = body.locale === 'en' ? 'en' : 'de';
  const source = liveProducts();
  // App sucht die Teile selbst (je Teil eine eigene Anfrage) → hier nur planen
  const live = source && body.deferProducts ? { ...source, defer: true } : source;

  const stylist = hasClaudeCredentials() ? claudeStylist : hasGeminiKey() ? geminiStylist : null;
  if (!stylist) {
    return Response.json(await demoAnswer(body, live));
  }
  // Limit (limits.ts): ist es erreicht, läuft keine KI. Rückfragen („erst fragen“) zählen nicht als Outfit-Runde.
  const ticket = body.askFirst ? null : await takeQuota(request, 'outfits');
  if (ticket && !ticket.ok) return quotaReached(ticket.state);
  const quota = ticket?.state;
  const answer = async (onLook?: (planned: PlannedLook) => void): Promise<StylistResponseBody> => {
    const ask = (from: ProductProvider) =>
      stylist === geminiStylist ? geminiStylist(body, from, onLook) : stylist(body, from);
    try {
      try {
        const result = await ask(live ?? demoProvider);
        // nur eine Frage zum gezeigten Outfit, es kommen keine neuen: zählt auch nicht
        const onlyTalk = !!ticket && !result.outfits.length && result.deferred?.plans.length === 0;
        return { ...result, ...photoDiag(), quota: onlyTalk ? await ticket.refund() : quota };
      } catch (error) {
        // Produktquelle kaputt (Schlüssel/Guthaben)? Dann Claude mit Demo-Produkten.
        if (live && error instanceof ProductSourceError) {
          console.warn('[stylist] product source failed, AI with demo products:', error);
          const result = await ask(demoProvider);
          return { ...result, notice: productSourceNotice(error, locale), quota };
        }
        throw error;
      }
    } catch (error) {
      console.warn('[stylist] AI failed, falling back to demo:', error);
      const result = await demoAnswer(body, live);
      // keine echte KI-Antwort → die Runde zählt nicht
      const back = ticket ? await ticket.refund() : undefined;
      return {
        ...result,
        quota: back,
        notice: result.notice ?? claudeErrorNotice(error, locale),
        aiError: mask(error instanceof Error ? `${error.name}: ${error.message}` : String(error)),
        ...photoDiag(),
      };
    }
  };
  // ohne Worte: jedes fertig geplante Outfit sofort schicken, die App sucht seine Teile dann schon
  if (body.stream && stylist === geminiStylist && live?.defer && (formOnly(body) || photosOnly(body))) return streamed(answer);
  return Response.json(await answer());
}
