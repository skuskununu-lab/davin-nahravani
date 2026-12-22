/**
 * POST /api/photo-check – prüft beim Tauschen die Shop-Fotos eines Teils:
 * gibt das Foto zurück, das nur das Teil zeigt (ausgelegt, kein Model, Schuhe als Paar), oder null.
 * photos = die Fotos als Daten, vom Gerät geladen (services/products/photoData.ts).
 * Ohne Gemini-Schlüssel: { results: null } (die App zeigt dann keine ungeprüften Teile, sondern eine Meldung).
 */
import { checkableGallery, pickPhotos } from '@/services/ai/photoCheck.server';
import { guard } from '@/services/guard.server';
import { scope, scoped, timed, usageReport } from '@/services/requestScope.server';
import type { PhotoData } from '@/services/products/types';
import type { Product } from '@/services/types';

/** jede Anfrage mit eigenen Zählern (die App schickt mehrere Foto-Pakete gleichzeitig) */
export const POST = scoped(handlePost);

async function handlePost(request: Request): Promise<Response> {
  let body: { products?: Product[]; photos?: PhotoData; debug?: boolean };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: 'invalid json' }, { status: 400 });
  }
  const products = (body.products ?? [])
    .filter((p) => p?.id && (p.gallery?.length || p.imageUrl))
    .slice(0, 10)
    .map(checkableGallery);
  const blocked = await guard(request, 'photo-check');
  if (blocked) return blocked;
  const found = await timed('photo-check', () => pickPhotos(products, body.photos));
  const diag = scope().photo;
  // model/error nur zur Fehlersuche (welches Gemini-Modell geprüft hat, ohne Schlüssel)
  return Response.json({
    results: found ? Object.fromEntries(found) : null,
    model: diag.model ?? null,
    // Verbrauch NUR dieser Anfrage: Tokens je Modell, jeder Gemini-Aufruf (auch abgebrochene), Abrufe, Dauer
    usage: usageReport(),
    // debug: was die KI pro Teil gesagt hat (Blickwinkel, Schuh-Kästen) – zur Fehlersuche
    ...(body.debug ? { raw: diag.raw ?? null } : {}),
    error: diag.error?.replace(/key=[^&\s]+/g, 'key=***').slice(0, 1500) ?? null,
  });
}
