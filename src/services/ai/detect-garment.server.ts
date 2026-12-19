/**
 * "KI erkennt dein Teil": die KI schaut sich das Foto eines eigenen
 * Kleidungsstücks an und schlägt Art, Farbe, Stoff, Passform, Anlässe und Jahreszeiten vor.
 * Läuft nur auf dem Server: Claude, wenn ein Claude-Schlüssel da ist, sonst Gemini (günstiges Modell, Foto in
 * niedriger Auflösung – ca. 0,03 ct pro Foto, nur wenn man selbst ein Teil hinzufügt).
 */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';

import { COLORS } from '@/data/catalog';
import { GARMENT_TYPES } from '@/data/garments';
import type { GarmentType } from '@/services/types';

import { generate } from './gemini-stylist.server';

const Detection = z.object({
  type: z.enum(GARMENT_TYPES as [GarmentType, ...GarmentType[]]),
  color: z.enum(Object.keys(COLORS) as [string, ...string[]]),
  fabrics: z.array(z.enum(['cotton', 'linen', 'wool', 'cashmere', 'silk', 'denim', 'leather', 'technical', 'suede'])),
  fit: z.enum(['slim', 'regular', 'relaxed', 'oversized']),
  occasions: z.array(z.enum(['everyday', 'office', 'date', 'party', 'wedding', 'sport', 'travel', 'interview'])),
  seasons: z
    .array(z.enum(['spring', 'summer', 'autumn', 'winter']))
    .describe('Seasons this item is worn in (by fabric weight and type)'),
  nameDe: z.string().describe('Short German name, max 4 words, e.g. "Beige Trenchcoat"'),
  nameEn: z.string().describe('Short English name, max 4 words'),
});

export type GarmentDetection = z.infer<typeof Detection>;

const PROMPT =
  'This is a photo of one clothing item the user owns. Identify the main item: garment type, closest colour from the list, likely fabrics, fit, the occasions it suits and the seasons it is worn in. If unsure, pick the closest option.';

let client: Anthropic | null = null;

export async function detectGarment(imageBase64: string): Promise<GarmentDetection> {
  client ??= new Anthropic();
  const response = await client.beta.messages.parse({
    model: 'claude-opus-5-5',
    max_tokens: 4000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: betaZodOutputFormat(Detection) },
    messages: [
      {
        role: 'user',
        content: [
          {
            type: 'image',
            source: {
              type: 'base64',
              media_type: 'image/jpeg',
              data: imageBase64,
            },
          },
          {
            type: 'text',
            text: PROMPT,
          },
        ],
      },
    ],
  });
  if (response.stop_reason === 'refusal' || !response.parsed_output) {
    throw new Error(`no detection (stop_reason: ${response.stop_reason})`);
  }
  return response.parsed_output;
}

/** dasselbe mit Gemini (Davin nutzt Gemini statt Claude) */
const GEMINI_DETECT_MODEL = process.env.GEMINI_RESEARCH_MODEL || 'gemini-3.5-flash-lite';

function detectionSchema(): unknown {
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
  return strip(z.toJSONSchema(Detection));
}

export async function detectGarmentGemini(imageBase64: string): Promise<GarmentDetection> {
  const text = await generate(
    GEMINI_DETECT_MODEL,
    {
      contents: [
        {
          role: 'user',
          parts: [{ inline_data: { mime_type: 'image/jpeg', data: imageBase64 } }, { text: PROMPT }],
        },
      ],
      generationConfig: {
        responseMimeType: 'application/json',
        responseJsonSchema: detectionSchema(),
        thinkingConfig: { thinkingLevel: 'minimal' },
        mediaResolution: 'MEDIA_RESOLUTION_LOW',
      },
    },
    15_000,
  );
  const parsed = Detection.safeParse(JSON.parse(text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '')));
  if (!parsed.success) throw new Error('no detection (bad format)');
  return parsed.data;
}
