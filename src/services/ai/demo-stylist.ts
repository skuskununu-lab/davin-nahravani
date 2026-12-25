/**
 * Demo-Stylist: antwortet ohne echte KI. Läuft in der App und auf dem Server.
 */
import { GARMENTS } from '@/data/garments';
import { cutOfFit } from '@/services/ownPieces';
import { budgetMiss } from '@/services/products/budget';
import { fulfillPlans } from '@/services/products/fulfill';
import { ProductSourceError, type ProductProvider } from '@/services/products/types';
import { normalizeRequest, type Locale, type Outfit, type OutfitRequest, type Product } from '@/services/types';

import { applyChatMessage, generateOutfits } from './engine';
import { demoPlan, trendPlan, withWardrobe, type OutfitPlan } from './plan';
import type { OwnItemPayload, StylistRequestBody, StylistResponseBody } from './protocol';
import { chatWishes, meets, wishesOf, withWishes, type Wish } from './wishes';

/** Eigene Teile aus der Anfrage in Produkte umwandeln (ohne Foto-Daten). */
export function ownProducts(items?: OwnItemPayload[]): Product[] {
  return (items ?? []).map(({ imageBase64: _img, fit, note: _note, ...p }) => ({
    ...p,
    seen: [...(p.seen ?? []), ...cutOfFit(fit)],
    source: 'own' as const,
  }));
}

/** Wünsche aus Formular + Chat-Nachricht. Der Chat gewinnt immer. */
export function resolveRequest(body: StylistRequestBody): {
  request: OutfitRequest;
  understood: string[];
} {
  const base = normalizeRequest(body.request);
  if (!body.message?.trim()) return { request: base, understood: [] };
  const result = applyChatMessage(base, body.message, body.locale ?? 'de');
  return { request: result.request, understood: result.understood };
}

export function askFirstReply(locale: Locale, own: Product[]): { reply: string; suggestions: string[] } {
  const names = own.map((p) => p.name[locale] || GARMENTS[p.type].name[locale]).join(', ');
  if (locale === 'en') {
    return {
      reply: `Nice piece${own.length > 1 ? 's' : ''}${names ? ` (${names})` : ''}! A few quick questions so the outfit really fits:\n1. Where do you want to wear it?\n2. What's the weather like?\n3. How much do you want to spend on the other pieces?\n4. Rather casual or dressed up?`,
      suggestions: ['Everyday, ~15 °C, up to €200', 'Office, €300 for the outfit', 'Evening date, dressy', 'Just start'],
    };
  }
  return {
    reply: `Schönes Teil${names ? ` (${names})` : ''}! Ein paar kurze Fragen, damit das Outfit wirklich passt:\n1. Wofür willst du es tragen?\n2. Wie ist das Wetter?\n3. Wie viel willst du für die restlichen Teile ausgeben?\n4. Eher lässig oder schick?`,
    suggestions: ['Alltag, ca. 15 °C, bis 200 €', 'Büro, 300 € fürs Outfit', 'Date am Abend, eher schick', 'Einfach loslegen'],
  };
}

export function budgetNote(outfits: Outfit[], request: OutfitRequest, locale: Locale, wishes: Wish[] = []): string {
  // „mit „schwarze Lederjacke““: so weiß die Person, woran es liegt
  const wished = wishes.length ? `${locale === 'de' ? ' mit' : ' with'} ${quoted(wishes, locale)}` : '';
  const missed = outfits.filter((o) => o.budget && !o.budget.ok);
  if (!outfits.length) {
    if (request.maxBudget || request.maxItemPrice) {
      return locale === 'de'
        ? ` Mit diesem Budget habe ich leider keine vollständigen Outfits${wished} gefunden – probier ein etwas höheres Budget.`
        : ` I couldn't find complete outfits${wished} within this budget – try a slightly higher one.`;
    }
    return locale === 'de'
      ? ` Ich habe leider nichts Passendes${wished} gefunden.`
      : ` I couldn't find anything that fits${wished}.`;
  }
  const miss = budgetMiss(outfits, request.maxBudget);
  if (miss) {
    const c = miss.cheapest ? Math.round(miss.cheapest) : null;
    return locale === 'de'
      ? ` Ein ganzes Outfit${wished} für ${miss.max} € gibt es leider nicht.${c ? ` Das günstigste, das ich finden konnte, kostet ${c} €.` : ''}`
      : ` There is no complete outfit${wished} for €${miss.max}.${c ? ` The cheapest one I found costs €${c}.` : ''}`;
  }
  if (missed.length && request.maxBudget) {
    return locale === 'de'
      ? ` Achtung: ${missed.length === 1 ? 'Ein Outfit liegt' : `${missed.length} Outfits liegen`} über ${request.maxBudget} €.`
      : ` Note: ${missed.length} outfit(s) are above €${request.maxBudget}.`;
  }
  return '';
}

const quoted = (wishes: Wish[], locale: Locale) =>
  wishes.map((w) => (locale === 'de' ? `„${w.said}“` : `“${w.said}”`)).join(locale === 'de' ? ' und ' : ' and ');

/** Ein verlangtes Teil gab es gerade nicht genau so (s. fulfillOrNext): das steht ehrlich dabei, Kunstleder heißt auch so */
export function wishNote(outfits: Outfit[], wishes: Wish[], locale: Locale): string {
  const inLooks = (w: Wish) => outfits.map((o) => o.items.find((p) => p.slot === w.slot));
  const missed = wishes.filter((w) => inLooks(w).some((p) => p && p.source !== 'own' && !meets(p, w)));
  if (!missed.length) return '';
  const faux = missed.some(
    (w) => !w.fabrics.includes('fauxleather') && inLooks(w).some((p) => p?.fabrics.includes('fauxleather')),
  );
  return locale === 'de'
    ? ` Genau so habe ich ${quoted(missed, locale)} gerade nicht gefunden. Ich zeige dir, was am nächsten kommt${faux ? ' (Kunstleder, kein echtes Leder)' : ''}.`
    : ` I couldn't find ${quoted(missed, locale)} exactly like that. This is the closest match${faux ? ' (faux leather, not real leather)' : ''}.`;
}

export function demoReply(
  body: StylistRequestBody,
  understood: string[],
  outfits: Outfit[],
  request: OutfitRequest,
  plans: OutfitPlan[] = [],
): string {
  const locale: Locale = body.locale ?? 'de';
  const n = outfits.length;
  const wishes = wishesOf(plans);
  if (!n) return budgetNote(outfits, request, locale, wishes).trim();
  const hasImages = (body.images?.length ?? 0) > 0;
  let reply: string;
  if (locale === 'de') {
    reply = body.message?.trim()
      ? understood.length
        ? `Alles klar – ${understood.join(', ')}. Hier sind ${n} Vorschläge.`
        : `Ich habe ${n} neue Varianten für dich zusammengestellt.`
      : `Hier sind ${n} Outfits zu deinen Angaben.`;
    if (hasImages) reply += ' (Fotos ansehen kann nur die echte KI – die Demo-KI liest nur deinen Text.)';
  } else {
    reply = body.message?.trim()
      ? understood.length
        ? `Got it – ${understood.join(', ')}. Here are ${n} ideas.`
        : `Here are ${n} new variations for you.`
      : `Here are ${n} outfits based on your choices.`;
    if (hasImages) reply += ' (Only the real AI can look at photos – the demo AI reads your text.)';
  }
  return reply + wishNote(outfits, wishes, locale) + budgetNote(outfits, request, locale, wishes);
}

/** Antwort der echten KI + Budget-Hinweis */
export function aiReply(
  base: string,
  outfits: Outfit[],
  request: OutfitRequest,
  locale: Locale,
  plans: OutfitPlan[] = [],
): string {
  const wishes = wishesOf(plans);
  const budget = budgetNote(outfits, request, locale, wishes);
  return outfits.length ? base + wishNote(outfits, wishes, locale) + budget : budget.trim();
}

export function demoStylist(body: StylistRequestBody): StylistResponseBody {
  const locale: Locale = body.locale ?? 'de';
  const { request, understood } = resolveRequest(body);
  const own = ownProducts(body.ownItems);

  if (body.askFirst) {
    const { reply, suggestions } = askFirstReply(locale, own);
    return {
      mode: 'demo',
      products: 'demo',
      reply,
      request,
      outfits: [],
      suggestions,
    };
  }

  const outfits = generateOutfits(request, {
    locale,
    taste: body.taste,
    seed: body.seed,
    ownItems: own,
  });
  return {
    mode: 'demo',
    products: 'demo',
    reply: demoReply(body, understood, outfits, request),
    request,
    outfits,
  };
}

/**
 * Ohne Claude, aber mit echter Produkt-Quelle (z. B. Channel3):
 * die Demo-Logik plant die Outfits, die Quelle liefert echte Teile.
 */
export async function demoStylistWithProvider(
  body: StylistRequestBody,
  provider: ProductProvider,
  /** Server: fehlgeschlagene Suchen dieser Anfrage hier sammeln */
  searchErrors?: string[],
): Promise<StylistResponseBody> {
  const locale: Locale = body.locale ?? 'de';
  const { request, understood } = resolveRequest(body);
  const own = ownProducts(body.ownItems);
  if (body.askFirst) {
    const { reply, suggestions } = askFirstReply(locale, own);
    return {
      mode: 'demo',
      products: provider.id,
      reply,
      request,
      outfits: [],
      suggestions,
    };
  }
  // Echte Produktsuche: Teile aus dem Stilwissen (immer andere, aktuelle Produkte).
  // Nur Demo-Katalog: aus dem Katalog planen.
  const live = provider.id !== 'demo';
  const wardrobe = ownProducts(body.wardrobe);
  const planned = live
    ? trendPlan(request, { locale, seed: body.seed, ownItems: own })
    : demoPlan(request, { locale, taste: body.taste, seed: body.seed, ownItems: own });
  const plans = withWishes(withWardrobe(planned, wardrobe, request, true), chatWishes(body, request), request, wardrobe);
  if (provider.defer) {
    return {
      mode: 'demo',
      products: provider.id,
      reply: '',
      request,
      outfits: [],
      deferred: { plans, usePlanText: live, understood },
    };
  }
  const outfits = await fulfillPlans(plans, {
    request,
    provider,
    ownItems: own,
    wardrobe,
    locale,
    generatedBy: 'demo',
    usePlanText: live,
    searchErrors,
  });
  return {
    mode: 'demo',
    products: provider.id,
    reply: demoReply(body, understood, outfits, request, plans),
    request,
    outfits,
  };
}

export function productSourceNotice(error: unknown, locale: Locale): string {
  const reason = error instanceof ProductSourceError ? error.reason : 'network';
  const de: Record<string, string> = {
    auth: 'Der Schlüssel der Produktsuche ist ungültig – deine letzten Outfits bleiben stehen.',
    credits: 'Das Gratis-Guthaben der Produktsuche ist diesen Monat aufgebraucht – deine letzten Outfits bleiben stehen.',
    rate: 'Die Produktsuche ist gerade ausgelastet – deine letzten Outfits bleiben stehen. Bitte gleich nochmal versuchen.',
    network:
      'Die Produktsuche ist gerade nicht erreichbar – deine letzten Outfits bleiben stehen. Bitte gleich nochmal versuchen.',
    http: 'Die Produktsuche hatte einen Fehler – deine letzten Outfits bleiben stehen. Bitte gleich nochmal versuchen.',
  };
  const en: Record<string, string> = {
    auth: 'The product search key is invalid – your last outfits stay.',
    credits: "The product search's free credits are used up this month – your last outfits stay.",
    rate: 'The product search is busy – your last outfits stay. Please try again in a moment.',
    network: 'The product search is not reachable – your last outfits stay. Please try again in a moment.',
    http: 'The product search had an error – your last outfits stay. Please try again in a moment.',
  };
  return (locale === 'de' ? de : en)[reason] ?? de.network;
}
