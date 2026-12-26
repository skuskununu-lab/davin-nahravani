/**
 * Kleidungs-Scan (Davin 26.12., Phase 4): die KI schaut sich das Foto eines eigenen Teils genau einmal an. Sie sagt, ob das
 * Foto taugt, und erkennt Art, Farben, Muster, Stoff, Einzelheiten, Stil und wie schick das Teil ist.
 * Läuft nur auf dem Server: Claude, wenn ein Claude-Schlüssel da ist, sonst Gemini (günstiges Modell, gemessen 0,09 ct je Teil).
 */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';

import { COLORS } from '@/data/catalog';
import type { FabricId } from '@/data/fabrics';
import { GARMENT_TYPES } from '@/data/garments';
import { STYLES } from '@/data/options';
import { PHOTO_PROBLEMS, SCAN_DETAILS, SCAN_PATTERNS, type GarmentScan } from '@/services/scan';
import type { GarmentType, StyleId } from '@/services/types';

import { generate } from './gemini-stylist.server';

/** nur Stoffe, die man an der Oberfläche sehen kann */
const FABRICS = [
  ...(['denim', 'leather', 'fauxleather', 'suede', 'patent', 'knit', 'cotton', 'wool', 'linen', 'silk', 'satin'] as const),
  ...(['velvet', 'corduroy', 'lace', 'mesh', 'nylon', 'fleece', 'teddy', 'fauxfur', 'tweed', 'jersey', 'sweat'] as const),
  ...(['canvas'] as const),
] satisfies FabricId[];

const Color = z.enum(Object.keys(COLORS) as [string, ...string[]]);
const Detection = z.object({
  whole: z.enum(['all', 'almost', 'part']),
  photo: z.enum(['ok', ...PHOTO_PROBLEMS]),
  type: z.enum(GARMENT_TYPES as [GarmentType, ...GarmentType[]]),
  color: Color,
  moreColors: z.array(Color).describe('at most 3, usually empty'),
  metallic: z.boolean(),
  pattern: z.enum(['plain', ...SCAN_PATTERNS]),
  logo: z.enum(['none', 'small', 'large']),
  fabrics: z.array(z.enum(FABRICS)),
  maybeFabrics: z.array(z.enum(FABRICS)),
  details: z.array(z.enum(SCAN_DETAILS)),
  length: z.enum(['cropped', 'regular', 'long']),
  styles: z.array(z.enum(STYLES as [StyleId, ...StyleId[]])).describe('at most 3'),
  look: z.string(),
  formality: z.number().int().min(1).max(5),
  occasions: z.array(z.enum(['everyday', 'office', 'date', 'party', 'wedding', 'sport', 'travel', 'interview'])),
  seasons: z.array(z.enum(['spring', 'summer', 'autumn', 'winter'])),
  nameDe: z.string(),
  nameEn: z.string(),
});

const PROMPT = `Someone scans one piece they own (a pair of shoes counts as one) for their digital wardrobe. A stylist will build outfits from your notes, so note only what you can really see. Never guess.
whole: look at the edges of the picture first. all = the whole piece is in it. almost = only a hem, a sleeve end or a strap is missing. part = the picture shows only a part, such as one trouser leg or the front of a jacket.
photo: can the piece be judged? "ok" if it is fully or almost fully in the picture and its shape and colour are clear. A hanger, a hand at the edge, creases, a busy floor or a slightly cut hem are fine. Otherwise the main problem: dark; blurry; cut_off (a large part is outside the picture); shadow (hard shadows hide its colour); covered (something hides a large part of it); several (two or more pieces and none is clearly the one meant); one_piece (a dress, jumpsuit or overall); none (no piece of clothing, shoes or accessory).
color: the real colour of the fabric, not of the light on it. Lamp light turns white yellowish, shade turns it grey. Black, navy or dark brown: look at the brightest folds. White, cream or beige: compare with other things in the picture. moreColors: other colours that clearly show (stripes, sleeves, a big print), never seams, buttons, soles or labels. metallic: shines like silver, gold or bronze.
fabrics: only what the surface clearly shows (denim, leather, suede, knit, corduroy, lace) or a readable label says. What is only likely, such as cotton for a T-shirt, goes into maybeFabrics (at most 2).
details: only what is clearly there. length: cropped = a top or jacket that ends above the waist, or trousers that end above the ankle.
look: the name of the fashion style it clearly stands for, any style there is, e.g. "Gorpcore" or "Dark Academia". Empty for an ordinary piece, never the kind of piece. formality: 1 sporty, 2 casual, 3 smart casual, 4 elegant, 5 formal. occasions and seasons: when it is worn.
nameDe, nameEn: what it is in at most 3 words, with its most telling feature if that is unmistakable, without the colour, e.g. "Grobstrickpullover" / "Chunky knit sweater".`;

/** Kleid oder Overall, am Namen zu erkennen („Blumenmuster Kleid“); „Kleidersack“ oder „Overall-Print“ sind keine */
const ONE_PIECE = /kleid\b|\bjumpsuit\b|\boverall\b(?!-)/i;

/**
 * Zeigt das Foto nur einen Ausschnitt oder nennt die KI das Teil selbst ein Kleid, zählt das auch, wenn sie das Foto sonst
 * in Ordnung findet (zwei Tests mit 15 Fotos, 26.12.: ein Kleid kam einmal als T-Shirt durch).
 */
const judged = ({ whole, ...scan }: z.infer<typeof Detection>): GarmentScan => {
  if (scan.photo !== 'ok') return scan;
  return { ...scan, photo: whole === 'part' ? 'cut_off' : ONE_PIECE.test(scan.nameDe) ? 'one_piece' : 'ok' };
};

let client: Anthropic | null = null;

export async function detectGarment(imageBase64: string): Promise<GarmentScan> {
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
  return judged(response.parsed_output);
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

export async function detectGarmentGemini(imageBase64: string): Promise<GarmentScan> {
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
        mediaResolution: 'MEDIA_RESOLUTION_MEDIUM',
      },
    },
    15_000,
  );
  const parsed = Detection.safeParse(JSON.parse(text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '')));
  if (!parsed.success) throw new Error('no detection (bad format)');
  return judged(parsed.data);
}
