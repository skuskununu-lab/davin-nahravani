/**
 * „Outfits aus meinem Schrank“: Gemini stellt aus den eigenen Teilen 3 sinnvolle Outfits zusammen und schlägt pro
 * Outfit 2–3 Teile zum Kaufen vor. Nur Text (Art, Farbe, Stoff, Wärme, Formalität), keine Fotos → ca. 0,1–0,3 ct.
 * Die App prüft die Antwort (nur echte Teile, jeder Bereich einmal) und ersetzt Unbrauchbares durch ihre eigene Logik.
 */
import { z } from 'zod';

import { COLORS } from '@/data/catalog';
import { GARMENT_TYPES } from '@/data/garments';
import { STYLE_GUIDE } from '@/data/styleGuide';
import type { ClosetAiBody, ClosetAiOutfit } from '@/services/closet';
import type { GarmentType, Slot } from '@/services/types';

import { generate, thinking } from './gemini-stylist.server';

const MODEL = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
const FALLBACK_MODEL = process.env.GEMINI_FALLBACK_MODEL || 'gemini-3.5-flash-lite';
const TIMEOUT_MS = 20_000;
const SLOTS = ['head', 'outer', 'top', 'bottom', 'shoes', 'accessory'] as [Slot, ...Slot[]];

const ClosetPlan = z.object({
  outfits: z
    .array(
      z.object({
        itemIds: z.array(z.string()).describe('ids of the wardrobe items in this outfit'),
        title: z.string().describe('short outfit name, max 5 words, in the user language'),
        why: z.string().describe('one short sentence why it works, in the user language'),
        buy: z
          .array(
            z.object({
              slot: z.enum(SLOTS),
              type: z.enum(GARMENT_TYPES as [GarmentType, ...GarmentType[]]),
              color: z.enum(Object.keys(COLORS) as [string, ...string[]]),
              search: z.string().describe('shop search text in English, 3-6 words, e.g. "men\'s brown suede Chelsea boots"'),
              why: z.string().describe('why it completes this outfit, one short sentence, in the user language'),
            }),
          )
          .describe('2-3 pieces to buy that complete this outfit'),
      }),
    )
    .describe('exactly 3 different outfits'),
});

function schema(): unknown {
  const strip = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(strip);
    if (node && typeof node === 'object') {
      const out: Record<string, unknown> = {};
      Object.entries(node).forEach(([k, v]) => {
        if (k === '$schema' || k === 'additionalProperties') return;
        out[k] = strip(v);
      });
      return out;
    }
    return node;
  };
  return strip(z.toJSONSchema(ClosetPlan));
}

/** nur der Teil des Style-Wissens, der fürs Kombinieren zählt (Farben, Proportionen, Schuhe, Trends) */
const STYLIST_RULES = STYLE_GUIDE.slice(Math.max(0, STYLE_GUIDE.indexOf('HOW A PROFESSIONAL STYLIST')));

export function closetPrompt(body: ClosetAiBody): string {
  const r = body.request;
  const lang = body.locale === 'en' ? 'English' : 'German';
  const budget =
    [
      r.maxBudget ? `at most ${r.maxBudget} € for all suggested pieces together` : '',
      r.maxItemPrice ? `at most ${r.maxItemPrice} € per piece` : '',
    ]
      .filter(Boolean)
      .join(', ') || 'no fixed budget (mid-range prices)';
  const lines = [
    `You are a professional personal stylist. Build exactly 3 outfits ONLY from the user's own wardrobe listed below, then suggest what to buy to complete each one.`,
    ``,
    `USER: ${r.gender === 'men' ? 'man' : 'woman'}${r.age ? `, ${r.age} years` : ''}. Occasion: ${r.occasion ?? 'everyday'}. Style: ${r.styles.join(', ') || 'open'}. Weather: ${r.temperature === null ? 'unknown' : `${r.temperature} °C`}${r.rain ? ', rain' : ''}.${r.colors?.length ? ` Likes colours: ${r.colors.join(', ')}.` : ''}${r.note ? ` Wish: ${r.note.slice(0, 200)}` : ''}`,
    ``,
    `WARDROBE (id: name | type | colour | fabrics | warmth 1-5 | formality 1-5 | fit | occasions | note):`,
    ...body.items.map(
      (i) =>
        `${i.id}: ${i.name} | ${i.type} | ${i.color} | ${i.fabrics.join('/') || '-'} | w${i.warmth} | f${i.formality} | ${i.fit ?? '-'} | ${i.occasions.join('/') || '-'}${i.note ? ` | ${i.note}` : ''}`,
    ),
    ``,
    `OUTFIT RULES:`,
    `- Each outfit: exactly one top and one bottom; shoes if the wardrobe has fitting ones; an outer layer if it is below 17 °C or raining (if the wardrobe has one); a hat or accessory only if it really fits. Never two items of the same kind (slot).`,
    `- Every outfit must make sense as a whole: same formality level, colours that work together, right for the weather (warmth) and the occasion. No random combinations.`,
    `- The 3 outfits must differ clearly (never the same top + bottom pair twice).${body.avoid.length ? ` Do NOT repeat these already shown combinations: ${body.avoid.map((ids) => `[${ids.join(', ')}]`).join(' ')}.` : ''}`,
    `- Use only ids from the list.`,
    ``,
    `BUY SUGGESTIONS (2-3 per outfit) – this is where the app earns money, so make them genuinely useful:`,
    `- First what this outfit is missing (e.g. no shoes in the wardrobe → shoes; cold or rain and no coat → outer layer), then a piece that clearly lifts the look (bag, scarf, hat or a better layer).`,
    `- Mainly for slots the outfit does not have yet. At most ONE suggestion may be an alternative for a slot it already has, and then of a different kind (e.g. loafers to the outfit's sneakers). ${r.gender === 'men' ? "Men's" : "Women's"} items, adults only.`,
    `- Budget: ${budget}.`,
    `- Only common pieces that are in stock right now in normal sizes (no limited drops, no pre-orders).`,
    `- Colour must match the outfit (prefer neutrals for shoes and bags; leather family consistent).`,
    ``,
    `Write title, why and the buy reasons in ${lang}, short and friendly. The search text is always English (most shops describe their items in English).`,
    ``,
    STYLIST_RULES,
  ];
  return lines.join('\n');
}

export async function closetPlanGemini(body: ClosetAiBody): Promise<ClosetAiOutfit[]> {
  const prompt = closetPrompt(body);
  let lastError: unknown;
  for (const model of [MODEL, FALLBACK_MODEL]) {
    try {
      const text = await generate(
        model,
        {
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            responseJsonSchema: schema(),
            thinkingConfig: thinking(model, 0),
          },
        },
        TIMEOUT_MS,
      );
      const parsed = ClosetPlan.safeParse(JSON.parse(text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '')));
      if (parsed.success) return parsed.data.outfits;
      lastError = new Error('bad format');
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}
