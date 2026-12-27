/**
 * Echte KI (Claude) – läuft NUR auf dem Server (API-Route), nie in der App.
 * Der API-Schlüssel steht in der Datei `.env` (siehe README) und gelangt
 * so nie aufs Handy.
 *
 * Ablauf:
 *  1. Claude bekommt Wünsche, Chat, Referenzfotos, eigene Teile (mit Foto)
 *     und den gelernten Geschmack.
 *  2. Claude plant 3 Outfits: pro Teil einen genauen Suchtext + Höchstpreis.
 *  3. Die Produkt-Quelle (Channel3 oder Demo-Katalog) sucht echte Teile dazu.
 *  4. Der Server prüft streng: Damen/Herren, Preis pro Teil, Gesamtbudget.
 *     So kann die KI nie Produkte erfinden oder Regeln brechen.
 */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';

import { ageProfile } from '@/data/age';
import { COLORS } from '@/data/catalog';
import { FABRICS, fabricsForSlot, fabricsInText, type FabricId } from '@/data/fabrics';
import { GARMENTS, GARMENT_TYPES } from '@/data/garments';
import { STYLE_GUIDE } from '@/data/styleGuide';
import { chipsNamed, researchedStyle, styleGuideFor, STYLE_NAMES, styleNamesIn, stylesNamed } from '@/data/styleLibrary';
import { hintFor, hintFromNote, lookOf, photosIn, withNote } from '@/data/styleReading';
import { budgetFloor, budgetSplit, CLOTHES_MAX } from '@/services/products/budget';
import { watchAllowed, watchHint, withBigPiece } from '@/services/products/watches';
import { fulfillPlans } from '@/services/products/fulfill';
import type { ProductProvider } from '@/services/products/types';
import { closedSlots, withoutExcluded } from '@/services/exclude';
import { NICHES, type NicheId } from '@/services/niches';
import { smallTalk } from '@/services/smallTalk';
import { topPreferences } from '@/services/taste';
import { MAX_REF_PHOTOS, normalizeRequest, type GarmentType, type Locale, type OutfitRequest, type Slot } from '@/services/types';

import { aiReply, ownProducts } from './demo-stylist';
import { scope } from '@/services/requestScope.server';
import { neededSlots } from './engine';
import { detectAudience, parseAge, parseBudget, parseSize } from './intent';
import { withJacket, withWardrobe, type OutfitPlan } from './plan';
import type { StylistRequestBody, StylistResponseBody } from './protocol';
import { cachedResearch, researchKey, type StyleResearch } from './research';
import { scanWords } from '@/services/ownPieces';
import { isShownRef, shownPieces, shownText, withShown } from './shown';
import { chatWishes, wishText, withWishes } from './wishes';

const MODEL = 'claude-opus-5-5';

/** ab diesem Budget fürs ganze Outfit nennt der Auftrag an die KI die großen Luxus-Häuser */
const LUXURY_BUDGET = 10_000;

const StyleEnum = z.enum(['oldmoney', 'minimal', 'streetwear', 'smartcasual', 'sporty', 'classic', 'boho', 'avantgarde']);
const OccasionEnum = z.enum(['everyday', 'office', 'date', 'party', 'wedding', 'sport', 'travel', 'interview']);
const TierEnum = z.enum(['budget', 'mid', 'premium', 'luxury']);
const GarmentEnum = z.enum(GARMENT_TYPES as [GarmentType, ...GarmentType[]]);
const ColorEnum = z.enum(Object.keys(COLORS) as [string, ...string[]]);

export const StylistPlan = z.object({
  reply: z.string().describe('Short, friendly answer to the user (1-3 sentences), or your questions when you ask first.'),
  suggestions: z
    .array(z.string())
    .describe('2-4 short tap-to-answer replies the user might send next (each max 6 words). Empty if not useful.'),
  updatedRequest: z.object({
    gender: z.enum(['women', 'men']),
    age: z.number().nullable().describe("The user's age in years, or null if unknown"),
    size: z.enum(['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL']).nullable().describe('Clothing size, or null'),
    occasion: OccasionEnum.nullable(),
    styles: z.array(StyleEnum),
    priceLevel: TierEnum.nullable(),
    maxBudget: z.number().nullable().describe('Hard max in EUR for the whole outfit, or null'),
    maxItemPrice: z.number().nullable().describe('Hard max in EUR per single piece, or null'),
    temperature: z.number().nullable(),
    rain: z.boolean(),
    fabrics: z.array(z.string()).describe('Fabrics the user wants, English words, e.g. "wool", "tweed"'),
    colors: z.array(ColorEnum),
  }),
  outfits: z
    .array(
      z.object({
        title: z.string().describe('Catchy outfit name, max 4 words'),
        description: z.string().describe('One or two sentences why it works'),
        pieces: z.array(
          z.object({
            type: GarmentEnum,
            query: z.string().describe('Precise shop search text for exactly this piece'),
            maxPrice: z.number().nullable().describe('Max price in EUR for this piece'),
          }),
        ),
      }),
    )
    .describe('Exactly 3 different outfits – or an empty list when you ask first or only answer a question'),
});

export type StylistPlanOutput = z.infer<typeof StylistPlan>;

/**
 * Nur das Formular ausgefüllt (keine Nachricht, keine Fotos, keine Rückfrage): die Wünsche stehen
 * genau dort und eine Chat-Antwort zeigt niemand an → die KI schreibt nur die Outfits (Davin 22.12., Tempo).
 */
export const OutfitsPlan = StylistPlan.pick({ outfits: true });
/**
 * Mit Referenzfotos schreibt die KI zuerst auf, was sie sieht, und plant erst danach (Davin 24.12.: „die ist irgendwie
 * nicht schlau“). Nur Fotos aus dem Formular: die Wünsche stehen dort genau, also auch hier nur die Outfits.
 */
const seen = z
  .string()
  .describe(
    'Look at the reference photos first and write down only what you can really see. One part per photo, separated by " | ". Each part: the main style (add "with" and a second style only when typical pieces of that style are clearly on the photo; most photos show one style; does no name fit? describe the look in 2-4 words, never force a known name), then ":" and the pieces with colour, cut, material and pattern, shoes and accessories, then silhouette, colour mood, matte or shiny, plain or loud. English keywords, about 25 words per photo; with 4 or 5 photos about 20 each, with more about 12 each',
  );
export const PhotoPlan = z.object({ style: seen, outfits: StylistPlan.shape.outfits });
/** Stil in eigenen Worten, den die Sammlung nicht kennt: seine Merkmale zählen dann auch beim Aussuchen der Teile */
export const WordsPlan = z.object({
  style: z
    .string()
    .describe(
      'The named style in English keywords, max 45 words: "STYLE: name; key pieces, cuts, materials, patterns, shoes, jewellery; avoid: what never belongs to it"',
    ),
  outfits: StylistPlan.shape.outfits,
});
export const PhotoChatPlan = z.object({ style: seen, ...StylistPlan.shape });
export type AnyPlan = z.infer<typeof OutfitsPlan> & Partial<StylistPlanOutput> & { style?: string };
export function formOnly(body: StylistRequestBody): boolean {
  return (
    !body.askFirst && !body.message?.trim() && !body.images?.length && !body.history?.length
  );
}

/** nur Fotos und Formular, keine Nachricht */
export function photosOnly(body: StylistRequestBody): boolean {
  return !!body.images?.length && formOnly({ ...body, images: [] });
}

/** Stil-Wissen für Fotos und genannte Stile (nur die passenden Stile, s. styleLibrary.ts); null = allgemeines Wissen */
export function guideFor(body: StylistRequestBody, request: OutfitRequest, research?: string): string | null {
  if (body.askFirst || (formOnly(body) && !request.styleText)) return null;
  const photos = !!body.images?.length;
  // die Recherche hat Fotos und Worte schon zu einem Stil-Namen gemacht; ohne sie zählen die Worte
  const words = researchedStyle(research) || request.styleText || (photos ? '' : styleMessage(body));
  return styleGuideFor(words ?? '', photos, !!research, ownStyleName(request, research));
}

/** der ausdrücklich genannte Stil: von der Recherche („STYLE: …“, außer „open“) oder aus dem Formular */
function ownStyleName(request: OutfitRequest, research = ''): string {
  const named = /^\W*STYLE/i.test(research) ? researchedStyle(research) : '';
  return (/^open\b/i.test(named) ? '' : named) || (request.styleText ?? '');
}

/** Stil aus dem Formular, den die Sammlung nicht kennt: dann schreibt die KI kurz auf, was ihn ausmacht (s. WordsPlan) */
export const isUnknownStyle = (request: OutfitRequest): boolean =>
  !!request.styleText && !stylesNamed(request.styleText).length;

/** was die Person zu dieser Anfrage selbst geschrieben hat: „Weitere Wünsche“ im Formular und die Nachricht */
const wordsOf = (body: StylistRequestBody, request: OutfitRequest) =>
  [request.extra, body.message].filter(Boolean).join('\n');

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function hasClaudeCredentials(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
}

const GARMENT_LIST = GARMENT_TYPES.map(
  (t) => `${t} (${GARMENTS[t].slot}${GARMENTS[t].audiences.length === 1 ? ', women only' : ''})`,
).join(', ');

const STYLE_RULE = `5. Reference photos ("looks I like") are the strongest style signal – stronger than the style chips in the form. Read the clothing style from them: the scene or subculture (e.g. German rap streetwear, Russian/Eastern-European street style, old money, gorpcore), typical pieces, silhouette and fit, colours, materials, brands or logos you can see. Judge only the clothes, never who the person is. All 3 outfits must clearly be in that style (variations of it, not something else), and the search texts must name the typical pieces of that style (e.g. "men's vintage track jacket black", "men's baggy jeans", "men's frame sunglasses"). Say in one short sentence which style you see and what you take from it. If the user names a style, artist or scene in words, use that too.`;
/** dieselbe Regel, wenn der Stil bekannt ist: näher am Foto, auch ausgefallen */
const PHOTO_RULE = `5. The style of the reference photos ("looks I like") or of the user's own words is the most important thing – stronger than the form, the learned taste and the user's age. Read it from the clothes only, never judge who the person is. The search texts name the typical pieces of that style with colour, cut, material and special details exactly as you see or know them, e.g. "men's black studded leather biker jacket", "women's orange corduroy flared trousers", "men's vintage track jacket with side stripes"; a plain basic version of such a piece is wrong. Someone who knows the scene must recognise it in every outfit at first glance. If you write a reply, say in one short sentence which style you see.`;

/** guide = Stil-Wissen aus guideFor() */
export function buildSystemPrompt(locale: Locale, guide: string | null = null): string {
  const lang = locale === 'de' ? 'German (simple, warm, casual "du")' : 'English';
  return `You are the personal stylist inside the app "Outfitbuilder".
You plan outfits; a shop search then finds real, buyable products for every piece you plan. You never name concrete products, prices or links yourself.

How you plan an outfit:
- One piece per body area. Always top, bottom and shoes. Add outerwear when it is cool (below ~17 °C), raining, or the occasion is formal; below 15 °C no outfit goes without it, unless the user does not want any. Below 8 °C it has to keep warm: a wool coat, a down, padded or quilted jacket, a parka, shearling or lined leather. A blazer, denim jacket, overshirt or cardigan is too thin then, unless the user asks for it or the occasion is formal. Add headwear or one accessory (see ACCESSORY) only when it adds something.
- For each piece give its garment type (one of: ${GARMENT_LIST}), a precise search text and a max price.
- The search text is always in English (most shops describe their items in English): start with "men's" or "women's", then colour, material and cut, e.g. "men's dark green merino turtleneck sweater" or "women's long camel wool coat". Be specific so the photos of the 3 outfits look coherent.
- Match the weather (temperature in the form is what it feels like in °C, wind included): warm fabrics in the cold, light ones in the heat, in rain no suede or canvas shoes and an outer layer that can take it. If the newest message names other weather or a season ("for the winter"), put a fitting temperature into updatedRequest, otherwise keep the one from the form. Keep formality consistent, ${
    guide ? 'and let the style decide the colours, prints and volume' : 'build on neutrals with at most one accent colour'
  }.
- Garment type "watch" only if the request contains a line starting with "Watch:"; otherwise never plan one.
- The 3 outfits are three deliberate readings of the same wish, never one outfit in three colours: outfit 1 its classic, most typical form; outfit 2 more modern and a little more relaxed; outfit 3 another silhouette (other volume, length or layering) with its own key piece. ${
    guide
      ? 'All of them stay fully in the style and mood of this request; if the style allows only one of these readings, vary the key pieces instead'
      : 'Each has its own main pieces and colour story'
  }.
- Before you write an outfit down, look at it as a whole: one clear idea, balanced volume, materials that belong together, plain and loud pieces in the right proportion for the style, shoes that finish it. Replace every piece that looks random.
- Shoes are chosen for each outfit on their own: they must fit that outfit's style, occasion and weather (and the user's liked/never-wear shoes). Each of the 3 outfits gets different shoes (another kind of shoe where the style has more than one, e.g. loafers, boots and sneakers, otherwise another model, colour or material – not 3 times the same search). Name the exact shoe in the search text, e.g. "men's brown suede Chelsea boots", "men's grey green suede retro sneakers", "women's black leather platform loafers" – never just "men's black sneakers".
- Dress the person for their age (if known): use the age hint you get, unless the user explicitly asks for a different vibe. Never make someone look older or younger than they want.
- If a clothing size is known, mention it naturally only when useful (e.g. "in M"); do not put sizes into the search text.
- Every piece must be buyable right now in the user's size (Davin's rule): prefer current, widely stocked items; never plan limited drops, pre-orders or pieces that are usually sold out.

Strict rules – never break them:
1. The newest user message always wins over the form values and over earlier messages. If the user asks for a men's outfit, plan only men's pieces even if the form says women (and the other way round). Set updatedRequest.gender accordingly.
2. Budgets in EUR are hard limits. maxItemPrice: every piece's maxPrice ≤ it. maxBudget: the maxPrices of all pieces of one outfit add up to at most maxBudget (the user's own pieces cost nothing). A price level like "luxury" is only a style hint and never allows going over a EUR limit. If the user names an amount ("300 €", "max 500"), put it into maxBudget (or maxItemPrice when they say "per piece").
   Use the budget (the user's wish): with a maxBudget the outfit total should land just below it (you get the target range), not far cheaper. The higher the budget, the better the pieces: finer fabrics (cashmere, merino, silk, fine leather, suede) and brands of that price level that fit the style. From about 1,500 € per outfit choose premium and niche luxury brands that fit the style (e.g. Moorer, Loro Piana, Brunello Cucinelli, Zegna, Herno, Kiton, Our Legacy, The Row, Khaite, Totême, Max Mara, Bottega Veneta) and write the brand into the search text. Without a budget (maxBudget null) price does not matter.
3. Women-only garment types (heels, skirt) never appear in a men's outfit.
4. If the user has own pieces, they are part of every outfit – do not plan another piece for their body area; plan the rest around them (colour, fit, occasion).
${guide ? PHOTO_RULE : STYLE_RULE}
6. excludedPieces in the form: garment types the user does not want or need. Never plan one of them, unless the newest message asks for it. Is every type of a body area excluded, leave that area out completely, also outerwear, shoes, top or bottom; otherwise plan another type for it.

If you get a "Style research" note, it describes the style of the photos and what is popular in it right now – follow it closely (palette, cuts, fit, materials, how the pieces are combined).
If brands were seen on the photos, put a seen brand into the search text of the matching piece (e.g. "men's Stone Island olive overshirt"), and use the similar cheaper brands for other pieces or when the budget is tight – the EUR budget always wins over a brand.

When asked to ask first: return no outfits; instead ask 2-4 short questions in "reply" (occasion, weather, budget, vibe – skip what you already know, mention what you see on the photo of their piece) and give tap-to-answer suggestions.

Write "reply", "suggestions", "title" and "description" in ${lang}.${
    locale === 'de'
      ? ' The "title" too must be German (a common fashion word like "Look" or "Casual" is fine), e.g. "Weicher Strick-Look in Camel" – never an English title like "Tailored Oxford Chic".'
      : ''
  }

${guide ?? STYLE_GUIDE}`;
}

/** Gewählte Stoffe als feste Vorgabe; manche gibt es nur für bestimmte Teile (Spitze als Oberteil, Tweed als Jacke) */
function fabricRule(fabrics: FabricId[]): string {
  if (!fabrics?.length) return '';
  const names = (slot: Slot) =>
    fabricsForSlot(fabrics, slot)
      .map((f) => FABRICS[f].name.en.toLowerCase())
      .join(' or ');
  const [top, bottom, outer] = [names('top'), names('bottom'), names('outer')];
  if (top === bottom && bottom === outer)
    return `Fabrics are binding: tops, bottoms and outerwear must be made of ${top}; write the fabric into each of these search texts.`;
  const parts = [top && `tops: ${top}`, bottom && `bottoms: ${bottom}`, outer && `outerwear: ${outer}`].filter(Boolean);
  return `Fabrics are binding (${parts.join('; ')}); write the fabric into each of these search texts. Every outfit needs at least one piece in a chosen fabric.`;
}

/** im Chat verlangte Teile (Davin 25.12.): die KI plant das Outfit um sie herum, withWishes stellt sicher, dass sie drin sind */
function wishRule(body: StylistRequestBody, request: OutfitRequest): string {
  const wishes = body.askFirst ? [] : chatWishes(body, request);
  if (!wishes.length) return '';
  return `Pieces the user asked for in this chat: ${wishes
    .map((w) => `${wishText(w, request.gender)} (${w.slot})`)
    .join('; ')}. Hard rule: every one of the 3 outfits contains each of them, exactly this kind, material and colour, named in its search text, also when the budget is small (never a cheaper material instead). Vary cut and details, and build the other pieces around them.`;
}

/** „Günstiger“, „Etwas wärmer bitte“ sagt nichts über den Stil */
const ONLY_ADJUST =
  /^(?:(?:bitte|etwas|mach(?:e)? es|please|make it|a bit)\s+)*(?:wärmer|günstiger|billiger|warmer|cheaper)(?:\s+(?:bitte|please))?[.!]*$/i;

/**
 * Nachricht, aus der die Recherche den Stil liest. Bei „Günstiger“ ist es die davor: gleiche Worte wie eben, also gilt
 * die Recherche von eben weiter. Vorher sollte die KI den Stil aus dem Wort „Günstiger“ lesen und hat einen erfunden.
 */
export function styleMessage(body: Pick<StylistRequestBody, 'message' | 'history'>): string | undefined {
  const message = body.message?.trim();
  if (!message || !ONLY_ADJUST.test(message)) return message;
  return (body.history ?? [])
    .filter((m) => m.role === 'user')
    .map((m) => m.text.trim())
    .filter((text) => !ONLY_ADJUST.test(text) && !smallTalk(text))
    .at(-1);
}

/** Worte für die Stil-Recherche: die Nachricht und der gewählte Stil (mit Fotos zählt nur deren Stil) */
export const researchWords = (message: string | undefined, request: OutfitRequest, photos = false): string =>
  [
    message?.trim(),
    request.styleText
      ? `Style: ${request.styleText}`
      : !photos &&
        request.styles.length > 0 &&
        `Style chosen before (unless these words name another one): ${request.styles.join(', ')}`,
  ]
    .filter(Boolean)
    .join('. ');

export function buildUserText(body: StylistRequestBody, request: OutfitRequest): string {
  const prefs = body.taste ? topPreferences(body.taste) : null;
  // Mit Style-Fotos zählt nur deren Style – Style-Chips und gelernte Styles würden ihn verwässern
  const photoStyle = (body.images?.length ?? 0) > 0;
  const wardrobe = body.askFirst ? [] : (body.wardrobe ?? []);
  // Stil in eigenen Worten (Davin 22.12.) zählt genauso: Chips und gelernte Stile würden ihn verwässern
  const ownStyle = photoStyle ? 'reference photos' : request.styleText ? "user's own style words" : null;
  // auf Fotos erkannte Stile zuerst, zusammen höchstens drei Namen wie bisher
  const niches = (prefs ? [...prefs.looks.slice(0, 2), ...prefs.niches.map((n) => NICHES[n as NicheId]?.en ?? n)] : [])
    .filter((n, i, all) => all.findIndex((m) => m.toLowerCase() === n.toLowerCase()) === i)
    .slice(0, 3);
  // … auch gelernte Farben, Marken und Arten von Teilen ziehen sonst vom Foto weg (Davin 25.12.: „leicht anderer Stil“)
  const tasteText = ownStyle
    ? ''
    : prefs && body.taste!.events > 0
      ? `Learned taste – likes styles: ${prefs.styles.join(', ') || '–'}; niche styles: ${
          niches.join(', ') || '–'
        }; cuts, materials and patterns: ${prefs.traits.join(', ') || '–'}; colours: ${prefs.colors.map((c) => COLORS[c]?.name.en ?? c).join(', ') || '–'}; garment types: ${
          prefs.types.join(', ') || '–'
        }; brands: ${prefs.brands.join(', ') || '–'}; price levels: ${prefs.tiers.join(', ') || '–'}; dislikes colours: ${
          prefs.avoidColors.map((c) => COLORS[c]?.name.en ?? c).join(', ') || '–'
        }
Learned taste is only a soft default (learned from saved outfits, swaps, wishlist and chat). What the user chose now always wins: the newest message, the occasion, the style chips, colours and reference photos. If they point somewhere else, follow them fully and leave the learned taste out – never force the user into one style. When nothing is chosen, let the outfits lean into the learned style and niche (e.g. one outfit clearly in that niche), and prefer the liked colours and brands when they fit.`
      : 'Learned taste: nothing yet.';
  const history = (body.history ?? [])
    .slice(-8)
    .map((m) => `${m.role === 'user' ? 'User' : 'Stylist'}: ${m.text}`)
    .join('\n');
  const own = (body.ownItems ?? [])
    .map(
      (p, i) =>
        `- Own piece ${i + 1} (${p.id}): ${p.name.en || p.name.de} – type ${p.type} (${p.slot}), colour ${p.colorName.en}${
          p.fit ? `, fit ${p.fit}` : ''
        }${scanWords(p) && `, ${scanWords(p)}`}${p.occasions?.length ? `, worn for ${p.occasions.join('/')}` : ''}${p.note ? `, note: "${p.note}"` : ''}${
          p.imageBase64 ? ' – photo attached' : ''
        }`,
    )
    .join('\n');
  const form = {
    gender: request.gender,
    age: request.age ?? null,
    size: request.size ?? null,
    occasion: request.occasion,
    styles: ownStyle ? `ignored – use only the style of the ${ownStyle}` : request.styles,
    priceLevel: request.budget,
    maxBudget: request.maxBudget,
    maxItemPrice: request.maxItemPrice,
    temperature: request.temperature,
    rain: request.rain,
    fabrics: request.fabrics.map((f) => FABRICS[f]?.name.en.toLowerCase() ?? f),
    colors: request.colors ?? [],
    excludedPieces: request.exclude?.filter((t) => GARMENTS[t].audiences.includes(request.gender)),
  };
  // Nah am Budget, nie darüber (Davin 22.12. abends) – für jedes Budget
  const max = body.askFirst ? null : request.maxBudget;
  const target = max ? `Target: each outfit costs between ${budgetFloor(max)} € and ${max} € in total, never more.` : '';
  const luxury = !(max && max > LUXURY_BUDGET)
    ? ''
    : ownStyle
      ? ` Stay exactly in the style of the ${ownStyle}, only in luxury quality: the finest version of its typical pieces, from luxury houses that really make them (loud and dark styles e.g. Saint Laurent, Balmain, Dolce & Gabbana, Versace, Gucci, Balenciaga, Rick Owens, Amiri, Alexander McQueen; calm styles e.g. Loro Piana, Brunello Cucinelli, The Row, Zegna, Brioni), and write the brand into the search text.`
      : ' Plan a tasteful, calm luxury outfit around fit, fabric and craftsmanship: the finest materials (cashmere, vicuña, silk, fine leather, suede) from luxury houses that fit the style (e.g. Loro Piana, Brunello Cucinelli, Hermès, Kiton, Brioni, Zegna, Tom Ford, The Row, Saint Laurent, Bottega Veneta, Max Mara, Khaite, Berluti, John Lobb, Edward Green), and write the brand into the search text. Mix the houses so the pieces belong together, no logo show.';
  const accessory = body.askFirst ? '' : watchHint(request, wordsOf(body, request));
  // ohne Uhr und Schmuck trägt der Mantel das Budget (Davin 25.12.: „15.000 bis 30.000 €, auch ohne Schmuck“)
  const coat =
    max && !accessory && !closedSlots(request).includes('outer')
      ? ` No expensive accessory here, so the coat or jacket carries the budget: plan one in every outfit, a light one on warm days, for about ${budgetSplit(['outer', 'top', 'bottom', 'shoes'], max).outer} €. Only rare materials and handwork cost that much: fur, shearling, python, vicuña, embroidery (never one the user avoids), from houses that really make them (e.g. Fendi, Louis Vuitton, Prada, Dolce & Gabbana, Saint Laurent, Burberry, Givenchy, Kiton, Loro Piana, Brioni, Tom Ford; women also Max Mara, Alaïa, Chanel). Name material and house in its search text. Shoes and trousers cost at most about 2500 €, tops up to 5000 €.`
      : '';
  const split = !max
    ? ''
    : max > CLOTHES_MAX
      ? `${target}${luxury}${coat} Set maxPrice to null for clothes and shoes.`
      : `${target}${luxury} Suggested split of the ${max} € outfit budget: ${JSON.stringify(
          budgetSplit(
            neededSlots(request).filter((s) => !(body.ownItems ?? []).some((o) => o.slot === s)),
            max,
          ),
        )}`;
  const age = ageProfile(request.age);
  return [
    `Current wishes from the form and earlier chat (defaults – the newest message wins): ${JSON.stringify(form)}`,
    photoStyle
      ? `STYLE = the reference photos. Understand what makes them work: silhouette, colour mood, materials, how plain and loud pieces are balanced, the kind of shoes. All 3 outfits speak exactly this language, so someone who loves the photos loves them too, but never rebuild a photographed outfit piece by piece. What repeats across the photos is the core; what appears once is only an accent. In a mixed style the main style leads and the influences show in one or two pieces. If the photos show clearly different styles, give each photo its own outfit instead of a compromise. Each title names the style. Do not mix in other styles.`
      : '',
    request.styleText
      ? `STYLE in the user's own words: ${JSON.stringify(request.styleText)}. ${
          photoStyle
            ? 'Follow these words together with the photos: they strengthen, weaken or rule out what the photos show, and where they disagree the words win.'
            : 'Every outfit must clearly be in this style, also when it is unusual or niche.'
        } Name its typical pieces, cuts, materials and colours in the search texts. Only the newest message can change this style.`
      : '',
    age
      ? ownStyle
        ? `Age: ${request.age} years – use it only for a flattering fit, the style stays that of the ${ownStyle}.`
        : `Age hint (${request.age} years): ${age.hint}`
      : '',
    request.preferences
      ? `Personal preferences from the user's settings (always respect them unless the newest message says otherwise): ${JSON.stringify({ ...request.preferences, brandSizes: undefined })}`
      : '',
    request.preferences?.avoidColors?.length
      ? `NO-GO colours (hard rule, beats learned taste and photos): ${request.preferences.avoidColors
          .map((c) => COLORS[c]?.name.en ?? c)
          .join(
            ', ',
          )}. Never plan a piece in these colours – not as main colour, not as a second colour of a multicolour piece. Never write them into a search text.`
      : '',
    request.trip
      ? `The outfits are for a trip to ${request.trip.place} ${
          request.trip.month ? `in ${MONTHS[request.trip.month - 1]}` : 'in the next days'
        }; temperature and rain in the form are the weather there. Think of the place and of walking a lot, but the style stays the one chosen.`
      : '',
    request.extra
      ? `Further wishes from the form in the user's own words (follow them in all 3 outfits; budget, excluded pieces and no-go colours still win): ${JSON.stringify(request.extra)}`
      : '',
    fabricRule(request.fabrics),
    split,
    accessory,
    tasteText,
    own ? `The user's own pieces (must be in every outfit):\n${own}` : '',
    wardrobe.length
      ? `The user's wardrobe (optional pieces; the other pieces are bought to go with them). Use up to 2 of them in an outfit, only where one truly fits its style, colours, cut and weather, and each in one outfit only; an outfit without any is fine. For such a piece the search text is only its number, e.g. "w3", and maxPrice is null. Never plan to buy what they already own (same kind in the same colour), use theirs instead or plan something else.\n${wardrobe
          .map(
            (p, i) =>
              `w${i + 1}: ${(p.name.en || p.name.de).slice(0, 60)} | ${p.type} | ${p.colorName.en}${p.fabrics.length ? ` | ${p.fabrics.join('/')}` : ''}${p.fit && p.fit !== 'regular' ? ` | ${p.fit}` : ''}${scanWords(p) && ` | ${scanWords(p)}`}`,
          )
          .join('\n')}`
      : '',
    history ? `Conversation so far:\n${history}` : '',
    body.askFirst ? '' : shownText(body.shown),
    wishRule(body, request),
    body.message?.trim()
      ? `Newest message from the user: ${body.message.trim()}${
          photoStyle ? '\n(It adjusts the style of the photos: more, less or none of something they show.)' : ''
        }`
      : 'The user tapped "create outfits".',
    body.askFirst
      ? 'Ask first: do not plan outfits yet, ask your questions.'
      : body.shown?.length
        ? 'Plan exactly 3 outfits now (none for a mere question about what they see).'
        : 'Plan exactly 3 outfits now.',
  ]
    .filter(Boolean)
    .join('\n\n');
}

let client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!client) client = new Anthropic();
  return client;
}

type ImageType = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';
const IMAGE_TYPES: ImageType[] = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

export const RESEARCH_PROMPT = `You are a fashion researcher for a styling app. Look at the reference photos (clothes only – never identify people) and the user's words.
1. The first line is always "STYLE: " and the most precise style name. Name a second style only when typical pieces of both are really there, the main style first ("STYLE: Goth with streetwear"). Any style in the world is allowed; these names are only examples: ${STYLE_NAMES}. Fits none of them? Never force one: use the precise name you know (scene, subculture, era, country) or describe the look in 2-4 words. Judge by the special pieces, materials, shoes and jewellery; never call it streetwear, casual or minimal when the clothes show more than that. If the photos show clearly different styles, name each one ("STYLE: Goth; Western"). No photos and no style in the words: "STYLE: open".
2. Use web search (1-2 searches) to check what is popular in exactly this style right now: key pieces, cuts, colours, materials, typical brands – and what is out.
3. Read the photos like a stylist: colour palette (name the exact colours and whether tonal, neutral or with one accent), fit and proportions (where the volume sits, cropped/long, tucked or not), cuts, materials and textures, how the pieces are combined, the exact shoe type, layering and small details (cuffed hems, socks, jewellery, bag) that make the look.
4. Brands: name every brand you can recognise on the photos (logo, label, signature design) – only if you are fairly sure – plus 2-3 similar brands that are usually cheaper.
5. If several photos show one style, what repeats across them counts most; if they show different styles, describe each one. Describe only what you can really see on the photos.
6. Answer in English, max 180 words, as a compact brief: style name; palette; silhouette and fit; must-have pieces (with cut/colour/material); shoes; brands seen; similar cheaper brands; avoid. No links, no intro.`;

/** Style aus Fotos und Nachricht erkennen und im Netz nachsehen, was darin gerade angesagt ist. */
async function researchStyle(
  content: Anthropic.Beta.BetaContentBlockParam[],
  gender: OutfitRequest['gender'],
  message: string,
): Promise<string> {
  const messages: Anthropic.Beta.BetaMessageParam[] = [
    {
      role: 'user',
      content: [
        ...content.filter((c) => c.type === 'image' || (c.type === 'text' && c.text.startsWith('Reference photo'))),
        { type: 'text', text: `For: ${gender}. User's words: ${message || '–'}` },
      ],
    },
  ];
  const ask = () =>
    getClient().beta.messages.create({
      model: MODEL,
      max_tokens: 4000,
      system: RESEARCH_PROMPT,
      output_config: { effort: 'low' },
      tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: 2 }],
      messages,
    });
  let response = await ask();
  // lange Suche: der Server pausiert → weitermachen lassen
  for (let i = 0; i < 2 && response.stop_reason === 'pause_turn'; i++) {
    messages.push({ role: 'assistant', content: response.content as Anthropic.Beta.BetaContentBlockParam[] });
    response = await ask();
  }
  if (response.stop_reason === 'refusal') return '';
  return response.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('')
    .trim();
}

export async function claudeStylist(body: StylistRequestBody, provider: ProductProvider): Promise<StylistResponseBody> {
  const locale = body.locale ?? 'de';
  const baseRequest = normalizeRequest(body.request);

  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  (body.images ?? []).slice(0, MAX_REF_PHOTOS).forEach((img, i) => {
    if (!img?.base64) return;
    const mediaType = (IMAGE_TYPES.includes(img.mimeType as ImageType) ? img.mimeType : 'image/jpeg') as ImageType;
    content.push({ type: 'text', text: `Reference photo ${i + 1}:` });
    content.push({
      type: 'image',
      source: { type: 'base64', media_type: mediaType, data: img.base64 },
    });
  });
  (body.ownItems ?? []).slice(0, 3).forEach((p, i) => {
    if (!p.imageBase64) return;
    content.push({
      type: 'text',
      text: `Photo of own piece ${i + 1} (${p.id}):`,
    });
    content.push({
      type: 'image',
      source: { type: 'base64', media_type: 'image/jpeg', data: p.imageBase64 },
    });
  });
  content.push({ type: 'text', text: buildUserText(body, baseRequest) });

  // Schritt 1: Style aus Fotos / Nachricht verstehen und kurz recherchieren, was darin angesagt ist
  let research: StyleResearch | null = null;
  const said = styleMessage(body);
  if (body.images?.length || said) {
    const message = researchWords(said, baseRequest, !!body.images?.length);
    // gleiche Fotos/Worte wie eben: Recherche vom Handy nehmen (spart Zeit und Geld)
    const key = await researchKey(baseRequest.gender, message, body.images?.slice(0, MAX_REF_PHOTOS) ?? []);
    research = await cachedResearch(body.research, key, () =>
      researchStyle(content, baseRequest.gender, message).catch((error) => {
        console.warn('[stylist] style research failed', error);
        return '';
      }),
    );
    // vor die Wünsche stellen, damit die Wünsche als Letztes kommen
    if (research)
      content.splice(-1, 0, { type: 'text', text: `Style research for these photos/wishes (use it):\n${research.text}` });
  }

  // Schritt 2: Outfits planen (feste Antwort-Form)
  const response = await getClient().beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: buildSystemPrompt(locale, guideFor(body, baseRequest, research?.text)),
    output_config: {
      effort: 'medium',
      format: betaZodOutputFormat(StylistPlan),
    },
    messages: [{ role: 'user', content }],
  });

  if (response.stop_reason === 'refusal' || !response.parsed_output) {
    throw new Error(`Claude returned no usable answer (stop_reason: ${response.stop_reason})`);
  }
  const result = await finishPlan(response.parsed_output, body, baseRequest, provider, 'claude');
  return research ? { ...result, research } : result;
}

/**
 * Gemeinsamer Schluss für Claude und Gemini: Wünsche übernehmen, feste Regeln aus der
 * neuesten Nachricht erzwingen, echte Teile suchen und alles streng prüfen.
 */
export async function finishPlan(
  out: AnyPlan,
  body: StylistRequestBody,
  baseRequest: OutfitRequest,
  provider: ProductProvider,
  mode: 'claude' | 'gemini',
  /** Notiz der Stil-Recherche: hilft, wenn die Sammlung den genannten Stil nicht kennt */
  research = '',
): Promise<StylistResponseBody> {
  const locale = body.locale ?? 'de';
  const u = out.updatedRequest;
  // nur Fotos: die Style-Chips aus dem erkannten Stil ablesen (für alles, was ohne KI rechnet)
  const seen = body.images?.length ? (out.style ?? '') : '';
  const styleNames = photosIn(seen).map((p) => p.name).join(', ');
  const chips = u ? [] : chipsNamed(styleNames);
  const request: OutfitRequest = normalizeRequest({
    ...baseRequest,
    ...(chips.length && { styles: chips }),
    ...(u && {
      gender: u.gender,
      age: u.age ?? baseRequest.age,
      size: u.size ?? baseRequest.size,
      occasion: u.occasion,
      styles: u.styles,
      budget: u.priceLevel,
      maxBudget: u.maxBudget,
      maxItemPrice: u.maxItemPrice,
      temperature: u.temperature ?? baseRequest.temperature,
      rain: u.rain,
      // ohne Nachricht gilt genau die Auswahl aus dem Formular
      fabrics: body.message?.trim() ? fabricsInText(u.fabrics.join(' ')) : baseRequest.fabrics,
      colors: u.colors,
    }),
    note: body.message ?? baseRequest.note,
  });

  // Feste Regeln aus der neuesten Nachricht gelten immer – egal was die KI meint.
  const message = body.message ?? '';
  const words = wordsOf(body, request);
  const audience = detectAudience(message);
  if (audience) request.gender = audience;
  const statedAge = parseAge(message);
  if (statedAge) request.age = statedAge;
  const statedSize = parseSize(message);
  if (statedSize) request.size = statedSize;
  const budget = parseBudget(message);
  if (budget?.kind === 'clear') {
    request.maxBudget = null;
    request.maxItemPrice = null;
  } else if (budget) {
    if (budget.perItem) request.maxItemPrice = budget.amount;
    else request.maxBudget = budget.amount;
  }

  const reply = out.reply ?? '';
  const suggestions = (out.suggestions ?? []).filter((s) => s.trim()).slice(0, 4);
  if (body.askFirst) {
    return {
      mode,
      products: provider.id,
      reply,
      request,
      outfits: [],
      suggestions,
    };
  }

  // der Stil dieser Anfrage auch für die Auswahl der Teile: aus Fotos, eigenen Worten oder den Knöpfen
  const sources = {
    seen,
    words: request.styleText,
    message: styleMessage(body),
    // (die Knöpfe zählen nicht, wenn Fotos oder eigene Worte den Stil sagen, auch wenn die Sammlung ihn nicht kennt)
    buttons: body.images?.length || request.styleText ? '' : request.styles.join(' '),
  };
  const note = hintFromNote(research || (seen ? '' : (out.style ?? '')));
  const styleOf = (title: string) => withNote(hintFor({ ...sources, title }), isUnknownStyle(request) ? note : undefined) ?? note;
  const wishes = chatWishes(body, request);
  // im Chat ausdrücklich verlangt: dann gilt der Ausschluss aus dem Formular dafür nicht mehr
  request.exclude = request.exclude?.filter(
    (t) => !wishes.some((w) => (w.type ? w.type === t : w.slot === GARMENTS[t].slot)),
  );
  // „Lederjacke“ heißt nicht, dass auch Hose und Oberteil aus Leder sein müssen
  request.fabrics = request.fabrics.filter((f) => baseRequest.fabrics.includes(f) || !wishes.some((w) => w.fabrics.includes(f)));
  const planned: OutfitPlan[] = out.outfits.map((o) => {
    const style = styleOf(o.title);
    return {
      title: o.title,
      description: o.description,
      // Uhr nur, wenn sie für diese Anfrage erlaubt ist (egal was die KI meint)
      pieces: o.pieces
        .filter(
          (p) =>
            p.type !== 'watch' || watchAllowed(request, words) || wishes.some((w) => w.type === 'watch') || isShownRef(p.query),
        )
        .map((p) => ({
          slot: GARMENTS[p.type].slot,
          type: p.type,
          query: p.query,
          maxPrice: p.maxPrice,
        })),
      ...(style && { style }),
    };
  });
  const said = [
    request.preferences?.notes,
    request.styleText,
    ...(body.history ?? []).filter((m) => m.role === 'user').map((m) => m.text),
  ];
  const wardrobe = ownProducts(body.wardrobe);
  const kept = withShown(planned, body.shown, request);
  const allowed = withoutExcluded(withWardrobe(kept, wardrobe, request), request);
  const all = [...said, words].filter(Boolean).join('\n');
  const complete = withBigPiece(withJacket(allowed, request, all, shownPieces(body.shown)), request, all);
  const plans = withWishes(complete, wishes, request, wardrobe, shownPieces(body.shown));
  if (provider.defer) {
    // je Foto höchstens ein Stil: weitere Namen im Text beschreiben meist nur einzelne Teile
    const seenStyles = styleNamesIn(styleNames, body.images?.length ?? 0);
    const seenLook = lookOf(seen);
    return {
      mode,
      products: provider.id,
      reply,
      request,
      outfits: [],
      suggestions,
      ...(seenStyles.length && { seenStyles }),
      ...(seenLook && { seenLook }),
      deferred: { plans, usePlanText: true, replyBase: reply },
    };
  }
  const outfits = await fulfillPlans(plans, {
    request,
    provider,
    ownItems: ownProducts(body.ownItems),
    wardrobe,
    locale,
    generatedBy: mode,
    usePlanText: true,
    searchErrors: scope().searchErrors,
  });

  return {
    mode,
    products: provider.id,
    reply: aiReply(reply, outfits, request, locale, plans),
    request,
    outfits,
    suggestions,
  };
}
