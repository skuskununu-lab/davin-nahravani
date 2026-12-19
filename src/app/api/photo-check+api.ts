/**
 * POST /api/photo-check – prüft beim Tauschen die Shop-Fotos eines Teils:
 * gibt das Foto zurück, das nur das Teil zeigt (ausgelegt, kein Model, Schuhe als Paar), oder null.
 * Ohne Gemini-Schlüssel: { results: null } (dann wird ungeprüft getauscht).
 */
import { aiUsage, resetAiUsage } from '@/services/ai/gemini-stylist.server';
import { photoCheckDiag, pickPhotos } from '@/services/ai/photoCheck.server';
import { guard } from '@/services/guard.server';
import { resetSubrequests } from '@/services/subrequests.server';
import type { Product } from '@/services/types';

export async function POST(request: Request): Promise<Response> {
  let body: { products?: Product[]; debug?: boolean };
  try {
    body = (await request.json()) as { products?: Product[]; debug?: boolean };
  } catch {
    return Response.json({ error: 'invalid json' }, { status: 400 });
  }
  const products = (body.products ?? [])
    .filter((p) => p?.id && (p.gallery?.length || p.imageUrl))
    .slice(0, 10)
    .map((p) => ({ ...p, gallery: (p.gallery ?? []).filter((u) => /^https:\/\/cdn\.trychannel3\.com\//.test(u)) }));
  resetSubrequests();
  const blocked = await guard(request, 'photo-check');
  if (blocked) return blocked;
  resetAiUsage();
  photoCheckDiag.error = null;
  photoCheckDiag.model = undefined;
  photoCheckDiag.raw = undefined;
  const found = await pickPhotos(products);
  const diag = photoCheckDiag as { error: string | null; model?: string; raw?: unknown };
  // model/error nur zur Fehlersuche (welches Gemini-Modell geprüft hat, ohne Schlüssel)
  return Response.json({
    results: found ? Object.fromEntries(found) : null,
    model: diag.model ?? null,
    usage: { tokens: aiUsage.tokens, searches: aiUsage.searches },
    // debug: was die KI pro Teil gesagt hat (Blickwinkel, Schuh-Kästen) – zur Fehlersuche
    ...(body.debug ? { raw: diag.raw ?? null } : {}),
    error: diag.error?.replace(/key=[^&\s]+/g, 'key=***').slice(0, 400) ?? null,
  });
}
