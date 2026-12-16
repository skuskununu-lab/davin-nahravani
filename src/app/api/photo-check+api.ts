/**
 * POST /api/photo-check – prüft beim Tauschen die Shop-Fotos eines Teils:
 * gibt das Foto zurück, das nur das Teil zeigt (ausgelegt, kein Model, Schuhe als Paar), oder null.
 * Ohne Gemini-Schlüssel: { results: null } (dann wird ungeprüft getauscht).
 */
import { photoCheckDiag, pickPhotos } from '@/services/ai/photoCheck.server';
import { resetSubrequests } from '@/services/subrequests.server';
import type { Product } from '@/services/types';

export async function POST(request: Request): Promise<Response> {
  let body: { products?: Product[] };
  try {
    body = (await request.json()) as { products?: Product[] };
  } catch {
    return Response.json({ error: 'invalid json' }, { status: 400 });
  }
  const products = (body.products ?? [])
    .filter((p) => p?.id && (p.gallery?.length || p.imageUrl))
    .slice(0, 10)
    .map((p) => ({ ...p, gallery: (p.gallery ?? []).filter((u) => /^https:\/\/cdn\.trychannel3\.com\//.test(u)) }));
  resetSubrequests();
  photoCheckDiag.error = null;
  photoCheckDiag.model = undefined;
  const found = await pickPhotos(products);
  const diag = photoCheckDiag as { error: string | null; model?: string };
  // model/error nur zur Fehlersuche (welches Gemini-Modell geprüft hat, ohne Schlüssel)
  return Response.json({
    results: found ? Object.fromEntries(found) : null,
    model: diag.model ?? null,
    error: diag.error?.replace(/key=[^&\s]+/g, 'key=***').slice(0, 400) ?? null,
  });
}
