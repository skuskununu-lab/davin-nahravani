/**
 * „Outfits aus meinem Schrank“: Gemini stellt aus den eigenen Teilen 3 sinnvolle Outfits zusammen, ohne neue Teile
 * (Davin 25.12., Phase 7). Nur Text (Art, Farbe, Stoff, Wärme, Formalität), keine Fotos → ca. 0,1–0,3 ct.
 * Die App prüft die Antwort (nur echte Teile, jeder Bereich einmal) und ersetzt Unbrauchbares durch ihre eigene Logik.
 */
import { z } from 'zod';

import { COLORS } from '@/data/catalog';
import { STYLE_GUIDE } from '@/data/styleGuide';
import { styleGuideFor } from '@/data/styleLibrary';
import type { ClosetAiBody, ClosetAiOutfit } from '@/services/closet';

import { generate, thinking } from './gemini-stylist.server';

const MODEL = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
const FALLBACK_MODEL = process.env.GEMINI_FALLBACK_MODEL || 'gemini-3.5-flash-lite';
const TIMEOUT_MS = 20_000;

const ClosetPlan = z.object({
  outfits: z
    .array(
      z.object({
        itemIds: z.array(z.string()).describe('ids of the wardrobe items in this outfit'),
        title: z.string().describe('short outfit name, max 5 words, in the user language'),
        why: z.string().describe('one short sentence why it works, in the user language'),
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
  const names = (ids: unknown) =>
    Array.isArray(ids) ? ids.slice(0, 5).map((c) => COLORS[c]?.name.en ?? String(c).slice(0, 40)) : [];
  // gelernter Geschmack: nur ein Hinweis, die Wünsche dieser Anfrage gehen vor
  const learned = [
    [' styles', names(body.taste?.looks)],
    [' cuts, materials and patterns', names(body.taste?.traits)],
    [' colours', names(body.taste?.colors)],
  ].flatMap(([what, list]) => (list.length ? [`${what}: ${(list as string[]).join(', ')}`] : []));
  const disliked = names(body.taste?.avoidColors);
  const lines = [
    `You are a professional personal stylist. Build exactly 3 outfits ONLY from the user's own wardrobe listed below. Never suggest anything to buy.`,
    ``,
    `USER: ${r.gender === 'men' ? 'man' : 'woman'}${r.age ? `, ${r.age} years` : ''}. Occasion: ${r.occasion ?? 'everyday'}. Style: ${r.styles.join(', ') || 'open'}. Weather: ${r.temperature === null ? 'unknown' : `${r.temperature} °C`}${r.rain ? ', rain' : ''}.${r.colors?.length ? ` Likes colours: ${r.colors.join(', ')}.` : ''}${r.note ? ` Wish: ${r.note.slice(0, 400)}` : ''}`,
    ...(r.styleText
      ? [
          `STYLE in the user's own words: ${JSON.stringify(r.styleText.slice(0, 200))}. It decides everything: get as close to it as this wardrobe allows.`,
        ]
      : []),
    ...(learned.length || disliked.length
      ? [
          `LEARNED TASTE (soft hint, the wishes above win):${learned.join(';')}${disliked.length ? `${learned.length ? ';' : ''} dislikes colours: ${disliked.join(', ')}` : ''}.`,
        ]
      : []),
    ``,
    `WARDROBE (id: name | type | colour | fabrics | warmth 1-5 | formality 1-5 | fit | occasions | style and details | note):`,
    ...body.items.map(
      (i) =>
        `${i.id}: ${i.name} | ${i.type} | ${i.color} | ${i.fabrics.join('/') || '-'} | w${i.warmth} | f${i.formality} | ${i.fit ?? '-'} | ${i.occasions.join('/') || '-'} | ${i.look?.slice(0, 80) ?? '-'}${i.note ? ` | ${i.note}` : ''}`,
    ),
    ``,
    `OUTFIT RULES:`,
    `- Each outfit: exactly one top and one bottom; shoes if the wardrobe has fitting ones; an outer layer if it is below 17 °C or raining (if the wardrobe has one); a hat or accessory only if it really fits. Never two items of the same kind (slot).`,
    `- Every outfit must make sense as a whole: same formality level, colours that work together, balanced volume (wide with straight or slim), one loud or patterned piece at most, one leather colour, right for the weather (warmth) and the occasion. No random combinations.`,
    `- The 3 outfits must differ clearly: another mood, silhouette or key piece each, never the same top + bottom pair twice, different shoes if the wardrobe has fitting ones.${body.avoid.length ? ` Do NOT repeat these already shown combinations: ${body.avoid.map((ids) => `[${ids.join(', ')}]`).join(' ')}.` : ''}`,
    `- Use only ids from the list.`,
    ``,
    `Write title and why in ${lang}, short and friendly.`,
    ``,
    // ein genannter Stil bekommt sein Wissen aus der Stil-Sammlung (auch seltene und Mischstile)
    (r.styleText && styleGuideFor(r.styleText, false, false, r.styleText)) || STYLIST_RULES,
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
