/**
 * POST /api/photo-check – prüft beim Tauschen die Shop-Fotos eines Teils:
 * gibt das Foto zurück, das nur das Teil zeigt (ausgelegt, kein Model, Schuhe als Paar), oder null.
 * photos = die Fotos als Daten, vom Gerät geladen (services/products/photoData.ts).
 * look = Schuhe in zwei Anfragen: 'first' sieht nur das erste Foto an und nennt unklare Schuhe in `unclear`,
 * 'rest' sieht deren weitere Fotos an (unclear geht wieder mit). Ohne look: beides in einer Anfrage (ältere App).
 * turned = die App kennt stark gedrehte Paare als Notlösung (isTurned); ohne sie heißt es dort „kein Foto passt“ (ältere App).
 * Ohne Gemini-Schlüssel: { results: null } (die App zeigt dann keine ungeprüften Teile, sondern eine Meldung).
 */
import { checkableGallery, pickPhotos, type ShoeStep } from '@/services/ai/photoCheck.server';
import { guard } from '@/services/guard.server';
import { scope, scoped, timed, usageReport } from '@/services/requestScope.server';
import { strictPhoto, type PhotoData } from '@/services/products/types';
import type { Product } from '@/services/types';

/** jede Anfrage mit eigenen Zählern (die App schickt mehrere Foto-Pakete gleichzeitig) */
export const POST = scoped(handlePost);

async function handlePost(request: Request): Promise<Response> {
  let body: { products?: Product[]; photos?: PhotoData; look?: unknown; unclear?: ShoeStep['unclear']; turned?: boolean; debug?: boolean };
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
  const step: ShoeStep | undefined =
    body.look === 'first'
      ? { look: 'first', unclear: {} }
      : body.look === 'rest'
        ? { look: 'rest', unclear: body.unclear ?? {} }
        : undefined;
  const found = await timed('photo-check', () => pickPhotos(products, body.photos, step));
  const diag = scope().photo;
  // model/error nur zur Fehlersuche (welches Gemini-Modell geprüft hat, ohne Schlüssel)
  return Response.json({
    results: found && Object.fromEntries([...found].map(([id, url]) => [id, body.turned ? url : strictPhoto(url)])),
    ...(step?.look === 'first' ? { unclear: step.unclear } : {}),
    model: diag.model ?? null,
    // Verbrauch NUR dieser Anfrage: Tokens je Modell, jeder Gemini-Aufruf (auch abgebrochene), Abrufe, Dauer
    usage: usageReport(),
    // debug: was die KI pro Teil gesagt hat (Blickwinkel, Schuh-Kästen) – zur Fehlersuche
    ...(body.debug ? { raw: diag.raw ?? null } : {}),
    error: diag.error?.replace(/key=[^&\s]+/g, 'key=***').slice(0, 1500) ?? null,
  });
}
