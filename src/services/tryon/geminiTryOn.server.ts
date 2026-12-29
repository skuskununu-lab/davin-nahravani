/**
 * "Am Model" mit Googles Bild-KI (Nano Banana 3) – läuft mit demselben GEMINI_API_KEY wie der Stylist.
 * Die KI bekommt die geprüften Produktfotos (als Adressen, der Server lädt keine Bilder) und
 * macht daraus ein realistisches Ganzkörper-Foto, auf dem ein Model genau diese Teile trägt.
 * Kosten laut Google-Preisliste (Dez. 2026): 3,36 ct pro 1K-Bild, dazu die Eingabefotos und das Nachdenken der KI.
 * Wie viel es wirklich war, steht in Googles Antwort und wird mitgeschrieben (usageOf).
 */
import { recordAiCall } from '@/services/requestScope.server';
import { takeSubrequest } from '@/services/subrequests.server';

import { accessoryName, accessoryRules } from './accessories';

const BASE = 'https://generativelanguage.googleapis.com/v1beta';
const MODEL = process.env.GEMINI_IMAGE_MODEL || 'gemini-nano-banana-3';
const TIMEOUT_MS = 60_000;
/** ein Bild in 1K */
const IMAGE_TOKENS = 1_120;

export interface GeminiTryOnPart {
  src: string;
  slot: string;
  /** Art aus der App, z. B. „scarf“ – wichtig für Accessoires (accessories.ts) */
  type?: string;
  /** z. B. "Herren Loafer Wildleder braun" – hilft der KI, das Teil richtig zuzuordnen */
  label?: string;
}

const SLOT_WORDS: Record<string, string> = {
  head: 'headwear',
  outer: 'jacket/coat (worn open over the top)',
  top: 'top',
  bottom: 'trousers/skirt',
  shoes: 'shoes',
  accessory: 'accessory',
};

export function tryOnPrompt(parts: GeminiTryOnPart[], gender: 'women' | 'men', age?: number | null): string {
  const who = gender === 'men' ? 'man' : 'woman';
  const ageText = age && age >= 16 && age <= 90 ? `${age}-year-old ` : '';
  const list = parts.map((p, i) => `${i + 1}. ${accessoryName(p) ?? SLOT_WORDS[p.slot] ?? p.slot}${p.label ? `: ${p.label}` : ''}`).join('\n');
  return `Photorealistic full-body fashion photo of a ${ageText}${who}, standing naturally, facing the camera, head to toe in frame, plain light-grey studio background, soft even light.
The person wears EXACTLY these ${parts.length} products, one per reference image (in this order):
${list}
${accessoryRules(parts)}Keep every product exactly as in its photo: same colour, pattern, material, logos, length and fit. Do not add any other clothing, bags or accessories. Shoes must be fully visible. Natural face and body proportions, neutral friendly expression. No text, no watermark, no collage – one single photo.`;
}

const DATA_URI = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/;

/** Shop-Foto als Adresse (Server lädt nichts), eigenes Kleiderschrank-Foto direkt als Daten */
function imagePart(p: GeminiTryOnPart) {
  const data = DATA_URI.exec(p.src);
  if (data) return { inline_data: { mime_type: data[1], data: data[2] } };
  return { file_data: { mime_type: mimeOf(p.src), file_uri: p.src } };
}

function interactionImage(p: GeminiTryOnPart) {
  const data = DATA_URI.exec(p.src);
  if (data) return { type: 'image', data: data[2], mime_type: data[1] };
  return { type: 'image', uri: p.src, mime_type: mimeOf(p.src) };
}

function mimeOf(url: string): string {
  if (/\.jpe?g(\?|$)/i.test(url)) return 'image/jpeg';
  if (/\.png(\?|$)/i.test(url)) return 'image/png';
  return 'image/webp';
}

/** erstes Bild in einer Antwort finden (generateContent: inlineData, Interactions: {type:'image', data}) */
export function findImage(value: unknown): { data: string; mime: string } | null {
  if (!value || typeof value !== 'object') return null;
  const o = value as Record<string, unknown>;
  const inline = (o.inlineData ?? o.inline_data) as { data?: string; mimeType?: string; mime_type?: string } | undefined;
  if (inline?.data) return { data: inline.data, mime: inline.mimeType ?? inline.mime_type ?? 'image/png' };
  if (o.type === 'image' && typeof o.data === 'string') return { data: o.data, mime: String(o.mime_type ?? 'image/png') };
  for (const v of Object.values(o)) {
    const found = Array.isArray(v) ? v.map(findImage).find(Boolean) : findImage(v);
    if (found) return found;
  }
  return null;
}

/** Verbrauch laut Google; fehlt die Angabe (Interactions-API), zählt nur das Bild selbst */
export function usageOf(data: unknown, image: boolean): { in: number; out: number; img: number } {
  const u = (
    data as {
      usageMetadata?: {
        promptTokenCount?: number;
        candidatesTokenCount?: number;
        thoughtsTokenCount?: number;
        candidatesTokensDetails?: { modality?: string; tokenCount?: number }[];
      };
    }
  ).usageMetadata;
  if (!u) return { in: 0, out: 0, img: image ? IMAGE_TOKENS : 0 };
  const all = u.candidatesTokenCount ?? 0;
  // ohne Aufteilung gilt alles als Bild (der teurere Preis)
  const img = u.candidatesTokensDetails
    ? u.candidatesTokensDetails.reduce((n, d) => n + (d.modality === 'IMAGE' ? (d.tokenCount ?? 0) : 0), 0)
    : all;
  return { in: u.promptTokenCount ?? 0, out: all - img + (u.thoughtsTokenCount ?? 0), img };
}

async function post(url: string, body: unknown): Promise<Response> {
  if (!takeSubrequest('ai')) throw new Error('tryon: subrequest budget used up');
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY ?? '' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

/** Gibt das Model-Foto als data:-Adresse zurück oder wirft einen Fehler. */
export async function geminiTryOn(parts: GeminiTryOnPart[], gender: 'women' | 'men', age?: number | null): Promise<string> {
  const prompt = tryOnPrompt(parts, gender, age);
  const started = Date.now();
  let status = 0;
  let data: unknown;
  try {
    const res = await askForImage(prompt, parts);
    status = res.status;
    if (!res.ok) throw new Error(`tryon gemini ${status}: ${(await res.text()).slice(0, 300)}`);
    data = await res.json();
  } catch (error) {
    // auch abgebrochene Aufrufe mitschreiben: Google kann sie trotzdem berechnen
    recordAiCall({ model: MODEL, in: 0, out: 0, ms: Date.now() - started, ok: false, status });
    throw error;
  }
  const image = findImage(data);
  recordAiCall({ model: MODEL, ...usageOf(data, !!image), ms: Date.now() - started, ok: !!image });
  if (!image) throw new Error('tryon gemini: no image in answer');
  return `data:${image.mime};base64,${image.data}`;
}

async function askForImage(prompt: string, parts: GeminiTryOnPart[]): Promise<Response> {
  // 1. klassischer Weg (generateContent) – so laufen auch die Foto-Prüfungen
  const res = await post(`${BASE}/models/${MODEL}:generateContent`, {
    contents: [
      {
        role: 'user',
        parts: [{ text: prompt }, ...parts.map(imagePart)],
      },
    ],
    generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '3:4', imageSize: '1K' } },
  });
  // 2. Modell über generateContent nicht gefunden? Dann über die Interactions-API.
  //    Nur bei 404 – bei anderen Fehlern kein zweiter (evtl. bezahlter) Versuch.
  if (res.status !== 404) return res;
  console.warn('[tryon] generateContent', res.status, (await res.text()).slice(0, 300));
  return post(`${BASE}/interactions`, {
    model: MODEL,
    input: [{ type: 'text', text: prompt }, ...parts.map(interactionImage)],
    response_format: { type: 'image', mime_type: 'image/jpeg', aspect_ratio: '3:4', image_size: '1K' },
  });
}
