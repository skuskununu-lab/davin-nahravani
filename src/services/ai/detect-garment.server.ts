/**
 * "KI erkennt dein Teil": Claude schaut sich das Foto eines eigenen
 * Kleidungsstücks an und schlägt Art, Farbe, Stoff und Passform vor.
 * Läuft nur auf dem Server und nur mit Claude-Schlüssel.
 */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';

import { COLORS } from '@/data/catalog';
import { GARMENT_TYPES } from '@/data/garments';
import type { GarmentType } from '@/services/types';

const Detection = z.object({
  type: z.enum(GARMENT_TYPES as [GarmentType, ...GarmentType[]]),
  color: z.enum(Object.keys(COLORS) as [string, ...string[]]),
  fabrics: z.array(z.enum(['cotton', 'linen', 'wool', 'cashmere', 'silk', 'denim', 'leather', 'technical', 'suede'])),
  fit: z.enum(['slim', 'regular', 'relaxed', 'oversized']),
  occasions: z.array(z.enum(['everyday', 'office', 'date', 'party', 'wedding', 'sport', 'travel', 'interview'])),
  nameDe: z.string().describe('Short German name, max 4 words, e.g. "Beige Trenchcoat"'),
  nameEn: z.string().describe('Short English name, max 4 words'),
});

export type GarmentDetection = z.infer<typeof Detection>;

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
            text: 'This is a photo of one clothing item the user owns. Identify the main item: garment type, closest colour from the list, likely fabrics, fit and the occasions it suits. If unsure, pick the closest option.',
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
