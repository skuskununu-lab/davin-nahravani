/**
 * Echte KI (Claude) – läuft NUR auf dem Server (API-Route), nie in der App.
 * Der API-Schlüssel steht in der Datei `.env` (siehe README) und gelangt
 * so nie aufs Handy.
 *
 * Ablauf:
 *  1. Wir schicken Claude die Wünsche, den Chat, Fotos, den gelernten
 *     Geschmack und eine Liste echter (heute: Demo-)Produkte.
 *  2. Claude antwortet in einem festen JSON-Format mit 3 Outfits, die nur
 *     aus Produkt-IDs dieser Liste bestehen → jedes Teil ist kaufbar.
 */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';

import { CATALOG, COLORS } from '@/data/catalog';
import { matchesGender } from '@/services/products';
import { topPreferences } from '@/services/taste';
import type { Locale, Outfit, OutfitRequest, Product } from '@/services/types';

import { describeOutfit, newId, sortItems } from './engine';
import type { StylistRequestBody, StylistResponseBody } from './protocol';

const MODEL = 'claude-opus-5-5';

const StyleEnum = z.enum(['oldmoney', 'minimal', 'streetwear', 'smartcasual', 'sporty', 'classic', 'boho', 'avantgarde']);
const OccasionEnum = z.enum(['everyday', 'office', 'date', 'party', 'wedding', 'sport', 'travel', 'interview']);
const TierEnum = z.enum(['budget', 'mid', 'premium', 'luxury']);
const FabricEnum = z.enum(['cotton', 'linen', 'wool', 'cashmere', 'silk', 'denim', 'leather', 'technical', 'suede']);

const StylistOutput = z.object({
  reply: z.string().describe('Short, friendly answer to the user (1-3 sentences), in the requested language.'),
  updatedRequest: z.object({
    gender: z.enum(['women', 'men', 'unisex']),
    occasion: OccasionEnum.nullable(),
    styles: z.array(StyleEnum),
    budget: TierEnum.nullable(),
    temperature: z.number().nullable(),
    rain: z.boolean(),
    fabrics: z.array(FabricEnum),
  }),
  outfits: z
    .array(
      z.object({
        title: z.string().describe('Catchy outfit name, max 4 words'),
        description: z.string().describe('One or two sentences why it works'),
        productIds: z.array(z.string()).describe('IDs from the product list, one per body slot'),
      }),
    )
    .describe('Exactly 3 different outfits'),
});

export function hasClaudeCredentials(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
}

function productLine(p: Product): string {
  return [
    p.id,
    p.name.en,
    p.brand,
    p.colorName.en,
    p.fabrics.join('+'),
    `warmth${p.warmth}`,
    `formality${p.formality}`,
    p.styles.join('+'),
    `${p.tier} €${Math.round(p.price)}`,
  ].join(' | ');
}

function buildSystemPrompt(locale: Locale): string {
  const lang = locale === 'de' ? 'German (simple, warm, casual "du")' : 'English';
  return `You are the personal stylist inside the app "Outfitbuilder".
You build complete outfits ONLY from the product list you are given. Every product ID you return must appear in that list exactly as written.

Rules for each outfit:
- One product per slot. Always top, bottom and shoes. Add outerwear when it is cool (below ~17 °C), raining, or the occasion is formal. Add headwear or one accessory only when it adds something.
- Match the weather: the warmth value (1 light – 5 very warm) should fit the temperature.
- Keep formality consistent within an outfit and suited to the occasion.
- Respect the budget tier when one is set. Prefer the user's fabrics, colours and styles, and their learned taste.
- Colour harmony: build on neutrals, at most one strong accent colour.
- The 3 outfits must be clearly different from each other (different main pieces or colour story).
- If the user sends reference photos, describe in one short sentence what you take from them (colours, silhouette, vibe) and use that.
- If the user's message changes their wishes (warmer, cheaper, for a wedding, for men...), reflect it in updatedRequest.

Write "reply", "title" and "description" in ${lang}. Never invent prices, brands or links.`;
}

function buildUserText(body: StylistRequestBody, products: Product[]): string {
  const prefs = body.taste ? topPreferences(body.taste) : null;
  const tasteText =
    prefs && body.taste!.events > 0
      ? `Learned taste – likes styles: ${prefs.styles.join(', ') || '–'}; colours: ${
          prefs.colors.map((c) => COLORS[c]?.name.en ?? c).join(', ') || '–'
        }; garment types: ${prefs.types.join(', ') || '–'}; price tiers: ${prefs.tiers.join(', ') || '–'}; dislikes colours: ${
          prefs.avoidColors.map((c) => COLORS[c]?.name.en ?? c).join(', ') || '–'
        }`
      : 'Learned taste: nothing yet.';
  const history = (body.history ?? [])
    .slice(-8)
    .map((m) => `${m.role === 'user' ? 'User' : 'Stylist'}: ${m.text}`)
    .join('\n');
  return [
    `Current wishes (JSON): ${JSON.stringify(body.request)}`,
    tasteText,
    history ? `Conversation so far:\n${history}` : '',
    body.message?.trim() ? `New message from the user: ${body.message.trim()}` : 'The user tapped "create outfits".',
    `Product list (id | name | brand | colour | fabrics | warmth | formality | styles | tier price):\n${products
      .map(productLine)
      .join('\n')}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

let client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!client) client = new Anthropic();
  return client;
}

export async function claudeStylist(body: StylistRequestBody): Promise<StylistResponseBody> {
  const locale = body.locale ?? 'de';
  // Für das Geschlecht aus dem Chat ("für Herren") nehmen wir alle passenden Produkte mit.
  const products = CATALOG.filter((p) =>
    body.message && /herren|damen|männer|frauen|\bmen\b|\bwomen\b/i.test(body.message)
      ? true
      : matchesGender(p, body.request.gender),
  );
  const byId = new Map(products.map((p) => [p.id, p]));

  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  (body.images ?? []).slice(0, 3).forEach((img) => {
    const mediaType = (['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(img.mimeType)
      ? img.mimeType
      : 'image/jpeg') as 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';
    content.push({ type: 'image', source: { type: 'base64', media_type: mediaType, data: img.base64 } });
  });
  content.push({ type: 'text', text: buildUserText(body, products) });

  const response = await getClient().beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: buildSystemPrompt(locale),
    output_config: { effort: 'medium', format: betaZodOutputFormat(StylistOutput) },
    messages: [{ role: 'user', content }],
  });

  if (response.stop_reason === 'refusal' || !response.parsed_output) {
    throw new Error(`Claude returned no usable answer (stop_reason: ${response.stop_reason})`);
  }
  const out = response.parsed_output;
  const request: OutfitRequest = { ...body.request, ...out.updatedRequest, note: body.message ?? body.request.note };

  const outfits: Outfit[] = out.outfits
    .map((o) => {
      const seenSlots = new Set<string>();
      const items = o.productIds
        .map((id) => byId.get(id))
        .filter((p): p is Product => {
          if (!p || seenSlots.has(p.slot)) return false;
          seenSlots.add(p.slot);
          return true;
        });
      return { o, items: sortItems(items) };
    })
    .filter(({ items }) => items.length >= 3)
    .slice(0, 3)
    .map(({ o, items }) => {
      const fallback = describeOutfit(items, request, locale);
      return {
        id: newId('outfit'),
        title: o.title?.trim() || fallback.title,
        description: o.description?.trim() || fallback.description,
        items,
        createdAt: Date.now(),
        request,
        generatedBy: 'claude' as const,
      };
    });

  if (!outfits.length) throw new Error('Claude returned no valid outfits');
  return { mode: 'claude', reply: out.reply, request, outfits };
}
