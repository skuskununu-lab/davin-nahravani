/**
 * Foto-Prüfung für die Ansicht „Ausgelegt“ (läuft NUR auf dem Server, mit dem kostenlosen Gemini-Schlüssel).
 * Gemini schaut sich die Shop-Fotos jedes Teils an und sucht das eine aus, das nur das Teil zeigt:
 * flach ausgelegt bzw. als sauberes Produktfoto, von vorne, ganz zu sehen – kein Model, nichts gefaltet.
 * Schuhe: immer beide Schuhe auf dem Foto. Passt kein Foto, fliegt das Teil raus (das nächste kommt dran).
 */
import type { Product } from '@/services/types';

import { generate, thinking } from './gemini-stylist.server';

// Das stärkere Modell erkennt Blickwinkel (Schuhe von vorne / von oben) zuverlässiger; das kleine ist die Reserve
const MODEL = process.env.GEMINI_PHOTO_MODEL || 'gemini-3.8-flash';
const BACKUP_MODEL = 'gemini-3.5-flash-lite';

/** Letzter Fehler der Foto-Prüfung (nur zur Fehlersuche, kommt in die Server-Antwort) */
export const photoCheckDiag: { error: string | null } = { error: null };
const TIMEOUT_MS = 30_000;
const PHOTOS_PER_PRODUCT = 3;

export const PHOTO_PROMPT = `You check shop photos for an outfit board where every piece is shown on its own, laid out like a flat lay.
For each product you get a few photos. Pick the ONE photo that best shows only the product itself:
- the whole item, seen from the front, laid flat or as a clean product shot on a plain background;
- NO person, no body parts, no mannequin, no model wearing it;
- not folded (folded trousers or sweaters do not count), no back view, no close-up detail, no packaging, no second product;
- shoes: the photo must show BOTH shoes of the pair (two shoes), never a single shoe;
- shoes: ONLY seen from the front (toes pointing towards the camera, both shoes side by side) – NEVER from directly above (top-down view looking into the shoe), never from the side, never from behind, never only the soles;
- the photo must really show the kind of product in brackets: a (shoes) product must be shoes – gloves, socks or anything else is -1.
If none of the photos fits, answer -1 for that product.
For every product also say from which side the chosen photo shows it ("view"): front, top, side, back, angled or other.
Shoes – how to tell the view:
- front = the camera is low, straight in front of the toes; the toe caps point at you and the shoes look SHORT; you can NOT see the whole length from toe to heel.
- top = the camera looks down from above; you see the whole length of each shoe from toe to heel (long, like a footprint) and often the insole or the opening.
- side = you see one long side of the shoe from toe to heel. angled = between front and side (three-quarter), you see the toe and one side.
Also answer "toeToHeel": true if the whole length of a shoe from toe to heel is visible in the chosen photo (top, side and angled views), else false.
Answer only with JSON.`;

export function hasPhotoCheck(): boolean {
  return Boolean(process.env.GEMINI_API_KEY);
}

/**
 * Ergebnis pro Produkt-ID: das passende Foto (URL) oder null (kein Foto passt).
 * Fehlt ein Produkt im Ergebnis, wurde es nicht geprüft. Klappt die Prüfung gar nicht → null.
 */
export async function pickPhotos(products: Product[]): Promise<Map<string, string | null> | null> {
  if (!hasPhotoCheck() || !products.length) return null;
  // Die Fotos lädt Gemini selbst über ihre Adresse: der Server darf pro Anfrage nur wenige Abrufe machen
  // (EAS Hosting / Cloudflare: „Too many subrequests“), die braucht er für die Produktsuche.
  const loaded = products.map((p) => ({
    product: p,
    // Schuhe: alle Fotos ansehen – das Paar-Foto ist oft nicht das erste
    photos: (p.gallery?.length ? p.gallery : p.imageUrl ? [p.imageUrl] : []).slice(
      0,
      p.slot === 'shoes' ? 4 : PHOTOS_PER_PRODUCT,
    ),
  }));
  type Part = { text: string } | { file_data: { mime_type: string; file_uri: string } };
  const parts: Part[] = [];
  loaded.forEach(({ product, photos }, i) => {
    if (!photos.length) return;
    parts.push({ text: `Product ${i} – ${product.type} (${product.slot}): ${product.name.de}` });
    photos.forEach((url, j) => {
      parts.push({ text: `Product ${i}, photo ${j}:` });
      parts.push({ file_data: { mime_type: 'image/webp', file_uri: url } });
    });
  });
  if (!parts.length) {
    photoCheckDiag.error = `no photos (${loaded.length} products)`;
    return null;
  }
  photoCheckDiag.error = null;

  const request = (model: string) =>
    generate(
      model,
      {
        systemInstruction: { parts: [{ text: PHOTO_PROMPT }] },
        contents: [{ role: 'user', parts }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseJsonSchema: {
            type: 'object',
            properties: {
              results: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    product: { type: 'integer' },
                    photo: { type: 'integer' },
                    view: { type: 'string', enum: ['front', 'top', 'side', 'back', 'angled', 'other'] },
                    toeToHeel: { type: 'boolean' },
                  },
                  required: ['product', 'photo', 'view', 'toeToHeel'],
                },
              },
            },
            required: ['results'],
          },
          thinkingConfig: thinking(model, 0),
        },
      },
      TIMEOUT_MS,
    );
  try {
    // überlastet o. Ä.? einmal mit dem anderen Modell
    const text = await request(MODEL).catch((error) => {
      photoCheckDiag.error = `${photoCheckDiag.error ?? ''} | ${error instanceof Error ? error.message : String(error)}`;
      return request(BACKUP_MODEL);
    });
    const raw = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
    const parsed = JSON.parse(raw) as { results?: { product?: number; photo?: number; view?: string; toeToHeel?: boolean }[] };
    const out = new Map<string, string | null>();
    (parsed.results ?? []).forEach((r) => {
      const entry = typeof r.product === 'number' ? loaded[r.product] : undefined;
      if (!entry || !entry.photos.length) return;
      const photo = typeof r.photo === 'number' && r.photo >= 0 ? entry.photos[r.photo] : undefined;
      // Schuhe nur von vorne (Regeln 6j/6k): sagt die KI selbst „von oben“ oder „von der Seite“, passt das Foto nicht
      const wrongView = entry.product.slot === 'shoes' && (r.view !== 'front' || r.toeToHeel !== false);
      out.set(entry.product.id, wrongView ? null : (photo ?? null));
    });
    // Teile ganz ohne Foto → „passt nicht“
    loaded.forEach(({ product, photos }) => {
      if (!photos.length) out.set(product.id, null);
    });
    return out;
  } catch (error) {
    console.warn('[photo-check] failed, showing photos unchecked', error);
    photoCheckDiag.error = `${photoCheckDiag.error ?? ''} | ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}`;
    return null;
  }
}
