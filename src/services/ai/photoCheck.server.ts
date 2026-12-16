/**
 * Foto-Prüfung für die Ansicht „Ausgelegt“ (läuft NUR auf dem Server, mit dem kostenlosen Gemini-Schlüssel).
 * Gemini schaut sich die Shop-Fotos jedes Teils an und sucht das eine aus, das nur das Teil zeigt:
 * flach ausgelegt bzw. als sauberes Produktfoto, von vorne, ganz zu sehen – kein Model, nichts gefaltet.
 * Schuhe: immer beide Schuhe auf dem Foto. Passt kein Foto, fliegt das Teil raus (das nächste kommt dran).
 */
import type { Product } from '@/services/types';

import { generate, thinking } from './gemini-stylist.server';

const MODEL = process.env.GEMINI_PHOTO_MODEL || 'gemini-3.5-flash-lite';
const TIMEOUT_MS = 30_000;
const IMAGE_TIMEOUT_MS = 8_000;
const MAX_IMAGE_BYTES = 1_500_000;
const PHOTOS_PER_PRODUCT = 3;

export const PHOTO_PROMPT = `You check shop photos for an outfit board where every piece is shown on its own, laid out like a flat lay.
For each product you get up to ${PHOTOS_PER_PRODUCT} photos. Pick the ONE photo that best shows only the product itself:
- the whole item, seen from the front, laid flat or as a clean product shot on a plain background;
- NO person, no body parts, no mannequin, no model wearing it;
- not folded (folded trousers or sweaters do not count), no back view, no close-up detail, no packaging, no second product;
- shoes: the photo must show BOTH shoes of the pair (two shoes), never a single shoe.
If none of the photos fits, answer -1 for that product. Answer only with JSON.`;

function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

async function loadImage(url: string): Promise<{ mime: string; data: string } | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS) });
    if (!res.ok) return null;
    const mime = (res.headers.get('content-type') ?? 'image/jpeg').split(';')[0].trim();
    if (!/^image\/(jpeg|png|webp)$/.test(mime)) return null;
    const buffer = await res.arrayBuffer();
    if (buffer.byteLength > MAX_IMAGE_BYTES) return null;
    return { mime, data: toBase64(buffer) };
  } catch {
    return null;
  }
}

export function hasPhotoCheck(): boolean {
  return Boolean(process.env.GEMINI_API_KEY);
}

/**
 * Ergebnis pro Produkt-ID: das passende Foto (URL) oder null (kein Foto passt).
 * Fehlt ein Produkt im Ergebnis, wurde es nicht geprüft. Klappt die Prüfung gar nicht → null.
 */
export async function pickPhotos(products: Product[]): Promise<Map<string, string | null> | null> {
  if (!hasPhotoCheck() || !products.length) return null;
  const loaded = await Promise.all(
    products.map(async (p) => {
      const urls = (p.gallery?.length ? p.gallery : p.imageUrl ? [p.imageUrl] : []).slice(0, PHOTOS_PER_PRODUCT);
      const images = await Promise.all(urls.map(async (url) => ({ url, image: await loadImage(url) })));
      return { product: p, photos: images.filter((x) => x.image) };
    }),
  );
  const parts: ({ text: string } | { inline_data: { mime_type: string; data: string } })[] = [];
  loaded.forEach(({ product, photos }, i) => {
    if (!photos.length) return;
    parts.push({ text: `Product ${i} – ${product.type} (${product.slot}): ${product.name.de}` });
    photos.forEach((ph, j) => {
      parts.push({ text: `Product ${i}, photo ${j}:` });
      parts.push({ inline_data: { mime_type: ph.image!.mime, data: ph.image!.data } });
    });
  });
  if (!parts.length) return null;

  try {
    const text = await generate(
      MODEL,
      {
        systemInstruction: { parts: [{ text: PHOTO_PROMPT }] },
        contents: [{ role: 'user', parts }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              results: {
                type: 'ARRAY',
                items: {
                  type: 'OBJECT',
                  properties: { product: { type: 'INTEGER' }, photo: { type: 'INTEGER' } },
                  required: ['product', 'photo'],
                },
              },
            },
            required: ['results'],
          },
          mediaResolution: 'MEDIA_RESOLUTION_MEDIUM',
          thinkingConfig: thinking(MODEL, 0),
        },
      },
      TIMEOUT_MS,
    );
    const raw = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
    const parsed = JSON.parse(raw) as { results?: { product?: number; photo?: number }[] };
    const out = new Map<string, string | null>();
    (parsed.results ?? []).forEach((r) => {
      const entry = typeof r.product === 'number' ? loaded[r.product] : undefined;
      if (!entry || !entry.photos.length) return;
      const photo = typeof r.photo === 'number' && r.photo >= 0 ? entry.photos[r.photo] : undefined;
      out.set(entry.product.id, photo ? photo.url : null);
    });
    // Teile, deren Fotos sich gar nicht laden ließen, kann niemand prüfen → als „passt nicht“ zählen
    loaded.forEach(({ product, photos }) => {
      if (!photos.length) out.set(product.id, null);
    });
    return out;
  } catch (error) {
    console.warn('[photo-check] failed, showing photos unchecked', error);
    return null;
  }
}
