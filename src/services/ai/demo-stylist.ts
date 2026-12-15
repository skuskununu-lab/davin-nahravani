/**
 * Demo-Stylist: antwortet ohne echte KI. Läuft in der App und auf dem Server.
 */
import type { Locale } from '@/services/types';

import { applyChatMessage, generateOutfits } from './engine';
import type { StylistRequestBody, StylistResponseBody } from './protocol';

export function demoStylist(body: StylistRequestBody): StylistResponseBody {
  const locale: Locale = body.locale ?? 'de';
  let request = body.request;
  let understood: string[] = [];
  if (body.message?.trim()) {
    const result = applyChatMessage(body.request, body.message, locale);
    request = result.request;
    understood = result.understood;
  }
  const outfits = generateOutfits(request, { locale, taste: body.taste, seed: body.seed });
  const hasImages = (body.images?.length ?? 0) > 0;

  let reply: string;
  if (locale === 'de') {
    reply = body.message?.trim()
      ? understood.length
        ? `Alles klar – ${understood.join(', ')}. Hier sind drei neue Vorschläge.`
        : 'Ich habe drei neue Varianten für dich zusammengestellt.'
      : 'Hier sind drei Outfits zu deinen Angaben.';
    if (hasImages) {
      reply += ' (Die Demo-KI kann Fotos noch nicht ansehen – mit echter KI geht das.)';
    }
  } else {
    reply = body.message?.trim()
      ? understood.length
        ? `Got it – ${understood.join(', ')}. Here are three new ideas.`
        : 'Here are three new variations for you.'
      : 'Here are three outfits based on your choices.';
    if (hasImages) {
      reply += " (The demo AI can't look at photos yet – the real AI can.)";
    }
  }
  return { mode: 'demo', reply, request, outfits };
}
